import "server-only";

import { expireOverdueRequests } from "@/lib/requests/order-service";
import { topUpWestWalletPool, type TopUpResult } from "./pool";
import { syncRecentWestWalletTransactions, type SyncSummary } from "./sync";

export type WestWalletSyncRunSummary = {
  startedAt: string;
  durationMs: number;
  sync: SyncSummary;
  expired: number;
};

/**
 * Сверка по расписанию (/api/cron/westwallet-sync). Вызывает внешний планировщик (cron-job.org, раз в 2–5 минут)
 * и запасной Vercel Cron раз в сутки (тариф Hobby чаще не разрешает). Порядок важен:
 * сначала сверяем входящие, потом просрочиваем — оплата, пришедшая в последние секунды, не превратится в EXPIRED.
 * Каждый шаг независим: ошибка процессинга не мешает просрочке.
 */
export async function runWestWalletSync(): Promise<WestWalletSyncRunSummary> {
  const started = Date.now();
  const sync = await syncRecentWestWalletTransactions();
  let expired = 0;
  try {
    expired = await expireOverdueRequests();
  } catch (error) {
    console.warn("[WestWallet cron] expire failed", error instanceof Error ? error.message : error);
  }
  return { startedAt: new Date(started).toISOString(), durationMs: Date.now() - started, sync, expired };
}

/**
 * Пополнение пула адресов. Может длиться десятки секунд (до 30 генераций через прокси), поэтому маршрут
 * запускает его после ответа: у внешних планировщиков короткий таймаут запроса.
 */
export async function runWestWalletPoolTopUp(): Promise<TopUpResult | { error: string }> {
  try {
    return await topUpWestWalletPool();
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    console.warn("[WestWallet cron] pool top-up failed", message);
    return { error: message };
  }
}
