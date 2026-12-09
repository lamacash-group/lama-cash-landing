/**
 * Минимальный депозит WestWallet (min_receive): платёж меньше этой суммы процессинг не зачисляет,
 * деньги зависают и вытаскиваются только через поддержку. Поэтому минимум валюты в калькуляторе
 * не может быть ниже него: ни в админке (updateCurrencySettings), ни на сервере (лимиты заявки),
 * ни в калькуляторе и XML-фиде.
 *
 * Чистый модуль без env: overrides тикеров (WESTWALLET_CURRENCY_MAP) передаёт сервер.
 */

import { rateKeyOf } from "@/lib/rates/currency-codes";
import { chainOf } from "@/lib/requests/order-flow";
import { westWalletTickerFor } from "./currencies";

/**
 * min_receive из GET /wallet/currencies_data, сверено 08.12.2026 (`npm run westwallet:check`
 * сравнивает с живым API и печатает расхождения). Ключи — все тикеры-синонимы WestWallet.
 */
export const WESTWALLET_MIN_RECEIVE: Readonly<Record<string, string>> = {
  BTC: "0.00008",
  ETH: "0.003",
  USDT: "5",
  USDTERC: "5",
  USDTERC20: "5",
  USDC: "5",
  USDCERC20: "5",
  USDCERC: "5",
  XRP: "0.5",
  TRX: "1",
  USDTTRC: "10",
  USDTTRC20: "10",
  SOL: "0.01",
  USDTSOL: "1",
  GRAM: "0.3",
  TON: "0.3",
  USDTTON: "1",
  USDTTONCOIN: "1",
  NOT: "50",
  BNB: "0.005",
  BNBBEP20: "0.005",
  BNB20: "0.005",
  BTCBEP: "0.00001",
  "BTCBEP-20": "0.00001",
  BTCBEP20: "0.00001",
  ETHBEP: "0.002",
  ETHBEP20: "0.002",
  "ETHBEP-20": "0.002",
  USDTBEP: "1",
  USDTBEP20: "1",
  USDCBEP: "1",
  USDCBEP20: "1",
  DOGE: "5",
  ZEC: "0.01",
  ZCASH: "0.01",
  LTC: "0.01",
  XMR: "0.01",
  ADA: "2",
  DASH: "0.05",
  DSH: "0.05",
  BCH: "0.01",
  ETC: "0.2",
  XLM: "10",
  SHIB: "100000000",
  SHIBBEP20: "100000000",
};

export type MinDepositCurrency = {
  ticker: string;
  rateTicker?: string | null;
  network?: string | null;
  assetCategory?: string | null;
};

/** Минимальный депозит WestWallet для валюты калькулятора; null — не крипта или WestWallet её не принимает. */
export function westWalletMinDeposit(
  currency: MinDepositCurrency,
  overrides: Record<string, string> = {},
): number | null {
  if (currency.assetCategory && currency.assetCategory !== "CRYPTO") return null;
  const ticker = westWalletTickerFor(rateKeyOf(currency), chainOf(currency), overrides);
  if (!ticker) return null;
  const value = WESTWALLET_MIN_RECEIVE[ticker.toUpperCase()];
  if (value === undefined) return null;
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/** Минимум валюты с учётом депозита WestWallet: не ниже floor; «без ограничения» тоже поднимается до floor. */
export function applyMinDepositFloor(minAmount: number | null, floor: number | null): number | null {
  if (floor === null) return minAmount;
  if (minAmount === null || minAmount < floor) return floor;
  return minAmount;
}

/** Текст ошибки для админки или null, если лимиты валюты не противоречат минимуму WestWallet. */
export function minDepositViolation(
  limits: { minAmount: number | null; maxAmount: number | null },
  floor: number | null,
  label: string,
): string | null {
  if (floor === null) return null;
  if (limits.minAmount === null || limits.minAmount < floor) {
    return `${label}: минимум не может быть меньше минимального депозита WestWallet (${floor}). Меньшую сумму процессинг не зачислит.`;
  }
  if (limits.maxAmount !== null && limits.maxAmount < floor) {
    return `${label}: максимум меньше минимального депозита WestWallet (${floor}).`;
  }
  return null;
}
