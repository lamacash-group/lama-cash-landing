import "server-only";

import { randomBytes } from "node:crypto";
import { Prisma, type DepositAddressSource } from "@prisma/client";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit/audit-service";
import { chainOf } from "@/lib/requests/order-flow";
import { rateKeyOf } from "@/lib/rates/currency-codes";
import { buildIpnUrl } from "./config";
import { activeDepositSource, getWestWalletClient, getWestWalletConfig, tickerFor } from "./client";
import { describeWestWalletError, WestWalletApiError } from "./types";

/**
 * Пул адресов WestWallet. Адреса генерируются заранее (расписание, кнопка в /admin/deposit-addresses,
 * after() после создания заявки), а не внутри транзакции создания заявки: там нельзя ходить по HTTP,
 * а спам заявками не должен выжигать дневной лимит too_much_addresses_per_day.
 *
 * label адреса в WestWallet = id строки DepositAddress (≤ 30 символов): по нему IPN и сверка
 * находят адрес, а через lockedByRequestId — заявку.
 */

export type PoolNeed = { ticker: string; chain: string; currencies: string[] };

export type PoolStat = PoolNeed & { free: number; assigned: number };

export type TopUpResult = {
  enabled: boolean;
  generated: Array<{ ticker: string; count: number }>;
  errors: Array<{ ticker: string; error: string }>;
  /** Остановились из-за дневного лимита или ограничения на один запуск. */
  stopped: string | null;
};

/** Сколько адресов максимум генерируем за один запуск (расписание раз в 1–2 минуты). */
const MAX_PER_RUN = 30;

/** Ошибки, после которых дальше генерировать бессмысленно: ключ, IP, лимиты. */
const STOP_CODES = ["too_much_addresses_per_day", "account_blocked", "ip_not_allowed", "wrong_hmac", "wrong_credentials", "not_allowed_by_api_key", "rate_limited"];

function newAddressId(): string {
  // 24 символа: укладывается в лимит label WestWallet (30)
  return `ww${randomBytes(11).toString("hex")}`;
}

/** Какие тикеры WestWallet нужны активным крипто-валютам калькулятора. */
export async function getPoolNeeds(): Promise<PoolNeed[]> {
  const currencies = await db.calculatorCurrency.findMany({
    where: { isActive: true, assetCategory: "CRYPTO" },
    select: { ticker: true, rateTicker: true, network: true },
    orderBy: { ticker: "asc" },
  });
  const needs = new Map<string, PoolNeed>();
  for (const currency of currencies) {
    const chain = chainOf(currency);
    const ticker = tickerFor(rateKeyOf(currency), chain);
    if (!ticker) continue;
    const need = needs.get(ticker) ?? { ticker, chain, currencies: [] };
    need.currencies.push(currency.ticker);
    needs.set(ticker, need);
  }
  return [...needs.values()];
}

function freeWhere(source: DepositAddressSource, ticker: string): Prisma.DepositAddressWhereInput {
  return { source, externalCurrency: ticker, isActive: true, isReusable: false, lockedByRequestId: null, timesAssigned: 0 };
}

export async function getPoolStats(): Promise<{ source: DepositAddressSource | null; stats: PoolStat[] }> {
  const source = activeDepositSource();
  const needs = await getPoolNeeds();
  if (!source) return { source, stats: needs.map((need) => ({ ...need, free: 0, assigned: 0 })) };
  const stats = await Promise.all(
    needs.map(async (need) => {
      const [free, assigned] = await Promise.all([
        db.depositAddress.count({ where: freeWhere(source, need.ticker) }),
        db.depositAddress.count({ where: { source, externalCurrency: need.ticker, lockedByRequestId: { not: null } } }),
      ]);
      return { ...need, free, assigned };
    }),
  );
  return { source, stats };
}

async function generateOne(ticker: string, chain: string, source: DepositAddressSource): Promise<void> {
  const client = getWestWalletClient();
  if (!client) throw new Error("WestWallet выключен");
  const id = newAddressId();
  const generated = await client.generateAddress({ currency: ticker, ipnUrl: buildIpnUrl(getWestWalletConfig()), label: id });
  try {
    await db.depositAddress.create({
      data: {
        id,
        network: chain,
        address: generated.address,
        memo: generated.destTag,
        label: `${source === "WESTWALLET_MOCK" ? "Mock " : ""}WestWallet ${ticker}`,
        isReusable: false,
        source,
        externalCurrency: ticker,
        externalLabel: id,
      },
    });
  } catch (error) {
    // Тот же адрес уже в пуле (WestWallet может вернуть адрес повторно для общих сетей с memo)
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") return;
    throw error;
  }
}

/**
 * Догенерировать адреса до WESTWALLET_POOL_TARGET там, где свободных меньше WESTWALLET_POOL_MIN_FREE.
 * force — пополнить до target, даже если порог не пробит (кнопка в CRM).
 */
export async function topUpWestWalletPool(options: { onlyTickers?: string[]; force?: boolean; actorUserId?: string } = {}): Promise<TopUpResult> {
  const config = getWestWalletConfig();
  const source = activeDepositSource();
  const result: TopUpResult = { enabled: Boolean(source), generated: [], errors: [], stopped: null };
  if (!source) return result;

  let budget = MAX_PER_RUN;
  const needs = (await getPoolNeeds()).filter((need) => !options.onlyTickers || options.onlyTickers.includes(need.ticker));
  const free = new Map<string, number>();
  for (const need of needs) free.set(need.ticker, await db.depositAddress.count({ where: freeWhere(source, need.ticker) }));
  const generated = new Map<string, number>();
  const failed = new Set<string>();

  // Два прохода: сначала каждый тикер добираем до минимума (самые пустые первыми), потом до цели.
  // Иначе лимит за запуск съедят первые по алфавиту тикеры, а USDT подождёт.
  const passes = [config.poolMinFree, config.poolTarget];
  for (const [index, level] of passes.entries()) {
    const ordered = [...needs].sort((a, b) => (free.get(a.ticker) ?? 0) - (free.get(b.ticker) ?? 0));
    for (const need of ordered) {
      if (failed.has(need.ticker) || result.stopped) continue;
      const current = free.get(need.ticker) ?? 0;
      // Без force второй проход только для тикеров, где порог пробит
      if (!options.force && index === 1 && (generated.get(need.ticker) ?? 0) === 0) continue;
      const wanted = Math.min(Math.max(0, level - current), budget);
      for (let i = 0; i < wanted; i += 1) {
        try {
          await generateOne(need.ticker, need.chain, source);
          free.set(need.ticker, (free.get(need.ticker) ?? 0) + 1);
          generated.set(need.ticker, (generated.get(need.ticker) ?? 0) + 1);
          budget -= 1;
        } catch (error) {
          failed.add(need.ticker);
          result.errors.push({ ticker: need.ticker, error: describeWestWalletError(error) });
          if (error instanceof WestWalletApiError && STOP_CODES.includes(error.code)) result.stopped = describeWestWalletError(error);
          break;
        }
      }
      if (budget <= 0 && !result.stopped) {
        const short = needs.some((n) => (free.get(n.ticker) ?? 0) < (index === 0 ? config.poolMinFree : config.poolTarget));
        if (short) result.stopped = `Лимит ${MAX_PER_RUN} адресов за запуск, остальные догенерируются в следующий раз`;
      }
    }
  }
  result.generated = [...generated.entries()].map(([ticker, count]) => ({ ticker, count }));

  if (result.generated.length > 0 || result.errors.length > 0) {
    await writeAudit({
      actorUserId: options.actorUserId,
      action: "DEPOSIT_POOL_TOPPED_UP",
      entityType: "DepositAddress",
      metadata: { actor: options.actorUserId ? undefined : "system/westwallet", source, ...result },
    });
  }
  return result;
}

/**
 * Перед созданием заявки: если свободных адресов для тикера нет совсем, сгенерировать один сейчас,
 * чтобы клиент не остался без адреса из-за пустого пула. Ошибки не мешают создать заявку:
 * она получит адрес из ручного пула или статус NEW.
 */
export async function ensureFreeWestWalletAddress(asset: string, chain: string): Promise<void> {
  const source = activeDepositSource();
  const ticker = source ? tickerFor(asset, chain) : null;
  if (!source || !ticker) return;
  const free = await db.depositAddress.count({ where: freeWhere(source, ticker) });
  if (free > 0) return;
  try {
    await generateOne(ticker, chain, source);
  } catch (error) {
    console.warn(`[WestWallet] on-demand address for ${ticker} failed: ${describeWestWalletError(error)}`);
  }
}
