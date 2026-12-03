import "server-only";

import type { Prisma } from "@prisma/client";
import { activeDepositSource, tickerFor } from "@/lib/payments/westwallet/client";

/**
 * Выдача адреса, на который клиент отправляет крипту.
 *
 * Адреса берутся из пула в БД (таблица deposit_addresses, раздел /admin/deposit-addresses), по порядку:
 * 1. адрес WestWallet для тикера монеты (USDTTRC…): сгенерирован заранее (lib/payments/westwallet/pool.ts),
 *    платёж по нему приходит IPN и сверкой автоматически;
 * 2. ручной одноразовый адрес сети: выдаётся одной заявке навсегда (lockedByRequestId), в пул сам не возвращается;
 * 3. если одноразовых нет, ручной общий адрес (isReusable) — тестовый или временный, платёж сверяет оператор.
 *
 * Новый способ получения адресов (HD-кошелёк по xpub и т.п.) — ещё один DepositAddressProvider
 * в getDepositAddressProviders(). Код заявки не меняется.
 */

export type AllocatedDepositAddress = {
  /** Строка пула; null, если адрес выдал внешний провайдер. */
  id: string | null;
  address: string;
  memo: string | null;
  network: string;
  provider: string;
  /** Общий адрес: платёж нельзя опознать по адресу, оператору нужен TXID и точная сумма. */
  shared: boolean;
};

export interface DepositAddressProvider {
  readonly name: string;
  /** Вызывается внутри транзакции создания заявки. null — у провайдера нет адреса для этой сети. */
  allocate(tx: Prisma.TransactionClient, input: AllocateInput): Promise<AllocatedDepositAddress | null>;
}

export type AllocateInput = {
  requestId: string;
  /** Ключ сети: chainOf() валюты (TRC20, BTC…). */
  network: string;
  /** Монета: rateKeyOf() валюты (USDT для USDTTRC20). Адрес процессинга принимает одну монету. */
  asset: string;
};

/** Адреса WestWallet: строки пула source = WESTWALLET (live) или WESTWALLET_MOCK (mock). */
const westWalletProvider: DepositAddressProvider = {
  name: "westwallet",
  async allocate(tx, { requestId, network, asset }) {
    const source = activeDepositSource();
    const ticker = source ? tickerFor(asset, network) : null;
    if (!source || !ticker) return null;
    const free = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "deposit_addresses"
      WHERE "source" = ${source}::"DepositAddressSource"
        AND "external_currency" = ${ticker}
        AND "is_active" = true
        AND "is_reusable" = false
        AND "locked_by_request_id" IS NULL
        AND "times_assigned" = 0
      ORDER BY "created_at" ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    `;
    if (!free[0]) return null;
    const row = await tx.depositAddress.update({
      where: { id: free[0].id },
      data: { lockedByRequestId: requestId, timesAssigned: { increment: 1 }, lastAssignedAt: new Date() },
    });
    return { id: row.id, address: row.address, memo: row.memo, network: row.network, provider: source === "WESTWALLET" ? "westwallet" : "westwallet-mock", shared: false };
  },
};

const poolProvider: DepositAddressProvider = {
  name: "pool",
  async allocate(tx, { requestId, network }) {
    // SKIP LOCKED: две одновременные заявки не получат один и тот же одноразовый адрес
    const free = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "deposit_addresses"
      WHERE "network" = ${network}
        AND "source" = 'MANUAL'
        AND "is_active" = true
        AND "is_reusable" = false
        AND "locked_by_request_id" IS NULL
        AND "times_assigned" = 0
      ORDER BY "created_at" ASC
      LIMIT 1
      FOR UPDATE SKIP LOCKED
    `;
    if (free[0]) {
      const row = await tx.depositAddress.update({
        where: { id: free[0].id },
        data: { lockedByRequestId: requestId, timesAssigned: { increment: 1 }, lastAssignedAt: new Date() },
      });
      return { id: row.id, address: row.address, memo: row.memo, network: row.network, provider: "pool", shared: false };
    }

    const shared = await tx.depositAddress.findFirst({
      where: { network, source: "MANUAL", isActive: true, isReusable: true },
      orderBy: [{ lastAssignedAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }],
    });
    if (!shared) return null;
    await tx.depositAddress.update({
      where: { id: shared.id },
      data: { timesAssigned: { increment: 1 }, lastAssignedAt: new Date() },
    });
    return { id: shared.id, address: shared.address, memo: shared.memo, network: shared.network, provider: "pool-shared", shared: true };
  },
};

export function getDepositAddressProviders(): DepositAddressProvider[] {
  return [westWalletProvider, poolProvider];
}

export async function allocateDepositAddress(
  tx: Prisma.TransactionClient,
  input: AllocateInput,
): Promise<AllocatedDepositAddress | null> {
  for (const provider of getDepositAddressProviders()) {
    const allocated = await provider.allocate(tx, input);
    if (allocated) return allocated;
  }
  return null;
}
