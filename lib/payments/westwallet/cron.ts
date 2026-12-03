import "server-only";

import { expireOverdueRequests } from "@/lib/requests/order-service";
import { topUpWestWalletPool, type TopUpResult } from "./pool";
import { syncRecentWestWalletTransactions, type SyncSummary } from "./sync";

export type WestWalletCronSummary = {
  startedAt: string;
  durationMs: number;
  sync: SyncSummary;
  expired: number;
  pool: TopUpResult | { error: string };
};

/**
 * Задача по расписанию (/api/cron/westwallet-sync, раз в 1–2 минуты). Порядок важен:
 * сначала сверяем входящие, потом просрочиваем — оплата, пришедшая в последние секунды, не превратится в EXPIRED.
 * Каждый шаг независим: ошибка процессинга не мешает просрочке.
 */
export async function runWestWalletCron(): Promise<WestWalletCronSummary> {
  const started = Date.now();
  const sync = await syncRecentWestWalletTransactions();
  let expired = 0;
  try {
    expired = await expireOverdueRequests();
  } catch (error) {
    // Сбой просрочки не должен мешать пополнению пула
    console.warn("[WestWallet cron] expire failed", error instanceof Error ? error.message : error);
  }
  let pool: TopUpResult | { error: string };
  try {
    pool = await topUpWestWalletPool();
  } catch (error) {
    pool = { error: error instanceof Error ? error.message : "unknown" };
  }
  return { startedAt: new Date(started).toISOString(), durationMs: Date.now() - started, sync, expired, pool };
}
