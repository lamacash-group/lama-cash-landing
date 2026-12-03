import "server-only";

import { db } from "@/lib/db";
import { applyIncomingTransaction, type ApplyResult } from "@/lib/payments/deposit-transactions";
import { activeDepositSource, getWestWalletClient, providerOfSource } from "./client";
import type { WestWalletIpn } from "./ipn";
import { describeWestWalletError, type WestWalletTransaction } from "./types";

/**
 * Три пути, которыми мы узнаём о входящих: IPN (вебхук), сверка по расписанию и ленивая проверка
 * при просмотре заявки. Все сходятся в applyIncomingTransaction().
 */

export class IpnRejectedError extends Error {
  constructor(public readonly reason: string) {
    super(reason);
    this.name = "IpnRejectedError";
  }
}

/**
 * IPN: телу не доверяем (подписи нет), перечитываем транзакцию через API по id и берём её данные.
 * Ошибка API пробрасывается: вебхук ответит 500, а если WestWallet не повторит — подберёт сверка.
 */
export async function processWestWalletIpn(ipn: WestWalletIpn): Promise<ApplyResult> {
  const client = getWestWalletClient();
  if (!client) throw new IpnRejectedError("westwallet disabled");
  const tx = await client.getTransaction({ id: ipn.id });
  if (!tx) throw new IpnRejectedError("transaction not found");
  if ((ipn.address && ipn.address !== tx.address) || (ipn.currency && ipn.currency !== tx.currency)) {
    console.warn(`[WestWallet] IPN ${ipn.id} differs from API data; API data is used`, {
      ipnAddress: ipn.address,
      apiAddress: tx.address,
      ipnCurrency: ipn.currency,
      apiCurrency: tx.currency,
    });
  }
  return applyIncomingTransaction(tx, client.provider, "ipn");
}

export type SyncSummary = {
  enabled: boolean;
  fetched: number;
  processed: number;
  updated: number;
  confirmed: number;
  pages: number;
  error: string | null;
};

function isKnownFinal(known: { status: string; confirmations: number } | undefined, tx: WestWalletTransaction): boolean {
  return Boolean(known && known.status === tx.status && known.confirmations === tx.confirmations && tx.status === "completed");
}

/**
 * Сверка: последние входящие (order desc) страницами по 100, пока не дойдём до страницы,
 * где все транзакции уже известны и подтверждены. Повторный или пропущенный запуск безопасен.
 */
export async function syncRecentWestWalletTransactions(options: { maxPages?: number } = {}): Promise<SyncSummary> {
  const client = getWestWalletClient();
  const summary: SyncSummary = { enabled: Boolean(client), fetched: 0, processed: 0, updated: 0, confirmed: 0, pages: 0, error: null };
  if (!client) return summary;

  const limit = 100;
  const maxPages = options.maxPages ?? 5;
  try {
    for (let page = 0; page < maxPages; page += 1) {
      const batch = await client.listTransactions({ type: "receive", order: "desc", limit, offset: page * limit });
      summary.pages += 1;
      summary.fetched += batch.length;
      if (batch.length === 0) break;

      const known = await db.depositTransaction.findMany({
        where: { provider: client.provider, externalId: { in: batch.map((tx) => tx.id) } },
        select: { externalId: true, status: true, confirmations: true },
      });
      const knownById = new Map(known.map((row) => [row.externalId, row]));

      let allFinal = true;
      for (const tx of batch) {
        if (tx.type && tx.type !== "receive") continue;
        if (isKnownFinal(knownById.get(tx.id), tx)) continue;
        allFinal = false;
        const result = await applyIncomingTransaction(tx, client.provider, "sync");
        summary.processed += 1;
        if (result.status === "updated") summary.updated += 1;
        if (result.status === "updated" && result.paymentConfirmed) summary.confirmed += 1;
      }
      if (allFinal || batch.length < limit) break;
    }
  } catch (error) {
    summary.error = describeWestWalletError(error);
    console.warn(`[WestWallet] sync failed: ${summary.error}`);
  }
  return summary;
}

/** Ленивая проверка не чаще раза в 30 секунд на адрес: страница заявки опрашивается каждые 15 с. */
const LAZY_CHECK_INTERVAL_MS = 30_000;

/**
 * Проверить входящие по адресу депозита заявки. Троттлинг атомарный (updateMany по lastCheckedAt),
 * поэтому параллельные запросы страницы не устроят шторм запросов к WestWallet (HTTP 429).
 * Ошибки не пробрасываются: страница клиента должна открыться и без процессинга.
 */
export async function checkRequestDepositsLazily(requestId: string, options: { force?: boolean } = {}): Promise<boolean> {
  const client = getWestWalletClient();
  const source = activeDepositSource();
  if (!client || !source) return false;

  const request = await db.exchangeRequest.findUnique({
    where: { id: requestId },
    select: { depositAddressRef: { select: { id: true, source: true, externalLabel: true } } },
  });
  const address = request?.depositAddressRef;
  if (!address?.externalLabel || address.source !== source || providerOfSource(address.source) !== client.provider) return false;

  const now = new Date();
  if (!options.force) {
    const claimed = await db.depositAddress.updateMany({
      where: { id: address.id, OR: [{ lastCheckedAt: null }, { lastCheckedAt: { lt: new Date(now.getTime() - LAZY_CHECK_INTERVAL_MS) } }] },
      data: { lastCheckedAt: now },
    });
    if (claimed.count === 0) return false;
  } else {
    await db.depositAddress.update({ where: { id: address.id }, data: { lastCheckedAt: now } });
  }

  let changed = false;
  try {
    const seen = new Set<string>();
    const latest = await client.getTransaction({ label: address.externalLabel });
    if (latest) {
      seen.add(latest.id);
      const result = await applyIncomingTransaction(latest, client.provider, "lazy");
      changed ||= result.status === "updated";
    }
    // Ранее обнаруженные, но не подтверждённые транзакции адреса перечитываем по id
    const open = await db.depositTransaction.findMany({
      where: { depositAddressId: address.id, provider: client.provider, status: { not: "completed" } },
      select: { externalId: true },
      take: 10,
    });
    for (const row of open) {
      if (seen.has(row.externalId)) continue;
      const tx = await client.getTransaction({ id: row.externalId });
      if (!tx) continue;
      const result = await applyIncomingTransaction(tx, client.provider, "lazy");
      changed ||= result.status === "updated";
    }
  } catch (error) {
    console.warn(`[WestWallet] lazy check for ${requestId} failed: ${describeWestWalletError(error)}`);
  }
  return changed;
}
