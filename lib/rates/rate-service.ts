import "server-only";

import { getEnv } from "@/lib/config/env";
import { db } from "@/lib/db";
import { calculateExchangeWithFee } from "@/lib/rates/fee-calculator";
import { getCalculatorBaseCategories } from "@/lib/rates/calculator-config";
import { rateKeyOf } from "@/lib/rates/currency-codes";
import { minDepositFor } from "@/lib/payments/westwallet/client";
import { applyMinDepositFloor, type MinDepositCurrency } from "@/lib/payments/westwallet/min-deposit";
import {
  checkAmountLimits,
  effectiveRate,
  resolvePairLimits,
  type AmountLimitViolation,
  type CurrencyLimits,
  type PairLimits,
} from "@/lib/rates/limits";
import { WHITEBIT_TICKER_URL, parseCoinGeckoPrices, parseWhiteBitTicker } from "@/lib/rates/market-rates";
import type {
  CommissionRuleSnapshot,
  BaseCategoriesConfig,
  AssetCategory,
} from "@/lib/rates/fee-calculator";

/**
 * Только для отображения, пока не пришли живые курсы. Заявку по этим числам принять нельзя:
 * getRateSnapshot бросает RatesUnavailableError для рыночных тикеров без живого курса.
 */
export const DEFAULT_RATES: Record<string, number> = {
  USD: 1, EUR: 1.08, UAH: 1 / 47.5, USDT: 1, BTC: 95000, ETH: 2700,
  TRX: 0.25, WISE: 1, REVOLUT: 1, PAYPAL: 1, PAYONEER: 1,
};

/** Тикеры, курс которых берётся с рынка. Остальные (USD, USDT, платёжки в USD) привязаны к 1. */
const MARKET_TICKERS = ["BTC", "ETH", "TRX", "UAH", "EUR"] as const;

export class RatesUnavailableError extends Error {
  constructor(public readonly tickers: string[]) {
    super(`Live rates unavailable for ${tickers.join(", ")}`);
    this.name = "RatesUnavailableError";
  }
}

export type RateSnapshot = {
  pair: string;
  giveRateInUsd: number;
  getRateInUsd: number;
  feePercent: number;
  feeRuleIds: string[];
  feeSources: string[];
  categoryKey?: string;
  source: string;
  capturedAt: string;
  giveNetwork?: string | null;
  getNetwork?: string | null;
  giveExchangeCode?: string | null;
  getExchangeCode?: string | null;
  limits?: PairLimits;
};

function validRate(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/**
 * Последние успешно полученные живые курсы (per-ticker, в памяти инстанса).
 * Если провайдер временно недоступен, берём их, а не захардкоженные DEFAULT_RATES:
 * иначе /api/calculator-config видит живой курс, а POST заявки видит ETH=2700,
 * и проверка расхождения бесконечно отдаёт 409.
 */
const LAST_GOOD_TTL_MS = 6 * 60 * 60 * 1000;
const lastGoodRates = new Map<string, { value: number; at: number; source: string }>();

/** Как часто ходим к биржам. Калькулятор опрашивает сервер раз в 25 с, заявка сверяет курс с допуском 0,5%. */
const MARKET_REVALIDATE_SECONDS = 60;

async function fetchJson(url: string, revalidate: number): Promise<unknown> {
  const response = await fetch(url, {
    next: { revalidate },
    signal: AbortSignal.timeout(8000),
    headers: { accept: "application/json" },
  });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

async function tryProvider(name: string, load: () => Promise<Record<string, number>>): Promise<Record<string, number>> {
  try {
    return await load();
  } catch (error) {
    console.warn(`${name} unavailable; trying next source`, error instanceof Error ? error.message : "unknown");
    return {};
  }
}

export type ServerRates = {
  rates: Record<string, number>;
  /** Сводка для снапшота заявки, например "UAH:whitebit,BTC:whitebit,EUR:exchange-rate-api". */
  source: string;
  /** Откуда взят каждый рыночный тикер: имя провайдера, "<провайдер>(cached)" или "default". */
  tickerSources: Record<string, string>;
};

/**
 * Источники по приоритету:
 * - BTC/ETH/TRX: WhiteBIT (пары к USDT) → CoinGecko → последний живой курс;
 * - UAH: WhiteBIT, стакан USDT_UAH → последний живой курс. Официальный курс (НБУ, open.er-api)
 *   сознательно не используется: он на 4–5% ниже рынка, и покупка USDT за гривну уходила в минус;
 * - EUR: open.er-api → WhiteBIT USDT_EUR → последний живой курс.
 * USDT, USD и платёжки (Wise, Revolut, PayPal, Payoneer) = 1 USD.
 */
export async function getServerRates(): Promise<ServerRates> {
  const env = getEnv();

  const [whitebit, coingecko, erApi] = await Promise.all([
    tryProvider("WhiteBIT", async () => parseWhiteBitTicker(await fetchJson(WHITEBIT_TICKER_URL, MARKET_REVALIDATE_SECONDS))),
    tryProvider("CoinGecko", async () => {
      const keyQuery = env.COINGECKO_API_KEY ? `&x_cg_demo_api_key=${encodeURIComponent(env.COINGECKO_API_KEY)}` : "";
      return parseCoinGeckoPrices(await fetchJson(
        `https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,tether,tron&vs_currencies=usd${keyQuery}`,
        600,
      ));
    }),
    tryProvider("open.er-api", async (): Promise<Record<string, number>> => {
      const data = await fetchJson("https://open.er-api.com/v6/latest/USD", 3600) as { rates?: Record<string, number> };
      const eur = data.rates?.EUR;
      return validRate(eur) ? { EUR: 1 / eur } : {};
    }),
  ]);

  const chains: Record<(typeof MARKET_TICKERS)[number], Array<[string, Record<string, number>]>> = {
    BTC: [["whitebit", whitebit], ["coingecko", coingecko]],
    ETH: [["whitebit", whitebit], ["coingecko", coingecko]],
    TRX: [["whitebit", whitebit], ["coingecko", coingecko]],
    UAH: [["whitebit", whitebit]],
    EUR: [["exchange-rate-api", erApi], ["whitebit", whitebit]],
  };

  const rates = { ...DEFAULT_RATES };
  const tickerSources: Record<string, string> = {};
  const now = Date.now();

  for (const ticker of MARKET_TICKERS) {
    const live = chains[ticker].find(([, values]) => validRate(values[ticker]));
    if (live) {
      const [source, values] = live;
      rates[ticker] = values[ticker];
      tickerSources[ticker] = source;
      lastGoodRates.set(ticker, { value: values[ticker], at: now, source });
      continue;
    }
    const cached = lastGoodRates.get(ticker);
    if (cached && now - cached.at < LAST_GOOD_TTL_MS) {
      rates[ticker] = cached.value;
      tickerSources[ticker] = `${cached.source}(cached)`;
    } else {
      tickerSources[ticker] = "default";
    }
  }

  const source = MARKET_TICKERS.map((ticker) => `${ticker}:${tickerSources[ticker]}`).join(",");
  return { rates, source, tickerSources };
}

export async function getActiveCommissionRules(): Promise<CommissionRuleSnapshot[]> {
  try {
    const rules = await db.commissionRule.findMany({ where: { isActive: true } });
    return rules.map((rule) => ({
      id: rule.id,
      currencyId: rule.currencyId,
      countryId: rule.countryId,
      cityId: rule.cityId,
      side: rule.side,
      giveCurrencyId: rule.giveCurrencyId,
      getCurrencyId: rule.getCurrencyId,
      feePercent: rule.feePercent.toNumber(),
      isActive: rule.isActive,
    }));
  } catch (error) {
    console.warn("Commission rules unavailable; using 0%", error instanceof Error ? error.message : "unknown");
    return [];
  }
}

export function calculateExchange(
  amount: number,
  giveCurrency: string,
  getCurrency: string,
  rates: Record<string, number>,
  rules: CommissionRuleSnapshot[] = [],
  location?: {
    countryId?: string | null;
    cityId?: string | null;
    giveCurrencyId?: string;
    getCurrencyId?: string;
    baseCategories?: BaseCategoriesConfig;
    giveAssetCategory?: AssetCategory;
    getAssetCategory?: AssetCategory;
    /** Тикеры курса (USDT для USDTTRC20). По умолчанию совпадают с тикерами валют. */
    giveRateKey?: string;
    getRateKey?: string;
  }
) {
  const giveKey = location?.giveRateKey ?? giveCurrency;
  const getKey = location?.getRateKey ?? getCurrency;
  const giveRateInUsd = rates[giveKey] ?? DEFAULT_RATES[giveKey] ?? 1;
  const getRateInUsd = rates[getKey] ?? DEFAULT_RATES[getKey] ?? 1;
  const result = calculateExchangeWithFee({
    amount,
    giveCurrencyId: location?.giveCurrencyId ?? giveCurrency,
    getCurrencyId: location?.getCurrencyId ?? getCurrency,
    giveRateInUsd,
    getRateInUsd,
    countryId: location?.countryId,
    cityId: location?.cityId,
    rules,
    baseCategories: location?.baseCategories,
    giveAssetCategory: location?.giveAssetCategory,
    getAssetCategory: location?.getAssetCategory,
  });
  return { ...result, giveRateInUsd, getRateInUsd };
}

/** Валюты нет в справочнике, она выключена в CRM или «отдаю» и «получаю» совпадают: заявку не принимаем. */
export class CurrencyUnavailableError extends Error {
  constructor(public readonly tickers: string[]) {
    super(`Currency unavailable: ${tickers.join(", ")}`);
    this.name = "CurrencyUnavailableError";
  }
}

export class AmountOutOfLimitsError extends Error {
  constructor(
    public readonly violation: AmountLimitViolation,
    public readonly limits: PairLimits,
    public readonly giveTicker: string,
  ) {
    super(`Amount out of limits: ${violation.code}`);
    this.name = "AmountOutOfLimitsError";
  }
}

export async function getRateSnapshot(
  giveCurrency: string,
  getCurrency: string,
  amount: number,
  location?: { countryId?: string | null; cityId?: string | null }
) {
  const [{ rates, source, tickerSources }, rules, currencyRecords, baseCategories] = await Promise.all([
    getServerRates(),
    getActiveCommissionRules(),
    db.calculatorCurrency.findMany({
      where: { ticker: { in: [giveCurrency, getCurrency] } },
      select: {
        id: true,
        ticker: true,
        assetCategory: true,
        rateTicker: true,
        network: true,
        exchangeCode: true,
        minAmount: true,
        maxAmount: true,
        reserve: true,
        isActive: true,
      },
    }),
    getCalculatorBaseCategories(),
  ]);

  const giveRec = currencyRecords.find((currency) => currency.ticker === giveCurrency);
  const getRec = currencyRecords.find((currency) => currency.ticker === getCurrency);
  // Курс по умолчанию (1 USD) для неизвестного тикера или выключенная валюта не должны превращаться в заявку
  const unavailable = [giveRec, getRec].map((rec, i) => (rec?.isActive ? null : i === 0 ? giveCurrency : getCurrency)).filter((t): t is string => t !== null);
  if (unavailable.length || giveCurrency === getCurrency) throw new CurrencyUnavailableError(unavailable.length ? unavailable : [giveCurrency]);
  const giveRateKey = giveRec ? rateKeyOf(giveRec) : giveCurrency;
  const getRateKey = getRec ? rateKeyOf(getRec) : getCurrency;

  // Захардкоженный курс годится для витрины, но не для заявки: по нему можно продать дешевле рынка.
  const missing = [giveRateKey, getRateKey].filter((ticker) => tickerSources[ticker] === "default");
  if (missing.length) throw new RatesUnavailableError(missing);

  const giveCurrencyId = giveRec?.id ?? giveCurrency;
  const getCurrencyId = getRec?.id ?? getCurrency;

  const calculation = calculateExchange(amount, giveCurrency, getCurrency, rates, rules, {
    ...location,
    giveCurrencyId,
    getCurrencyId,
    baseCategories,
    giveAssetCategory: giveRec?.assetCategory,
    getAssetCategory: getRec?.assetCategory,
    giveRateKey,
    getRateKey,
  });

  const limits = resolvePairLimits(
    decimalLimits(giveRec),
    decimalLimits(getRec),
    effectiveRate(calculation.rateValue, calculation.feePercent),
  );
  const violation = checkAmountLimits(amount, limits);
  if (violation) throw new AmountOutOfLimitsError(violation, limits, giveCurrency);

  const capturedAt = new Date().toISOString();
  const currencyInfo = (rec: typeof giveRec) =>
    rec ? { ticker: rec.ticker, assetCategory: rec.assetCategory, network: rec.network, rateTicker: rec.rateTicker } : null;
  return {
    ...calculation,
    limits,
    /** Категории и сети валют из БД: по ним сервер выбирает поля реквизитов и сеть адреса депозита. */
    giveCurrencyInfo: currencyInfo(giveRec),
    getCurrencyInfo: currencyInfo(getRec),
    getAmount: Number(calculation.getAmount.toFixed(calculation.getAmount >= 100 ? 2 : 4)),
    snapshot: {
      pair: `${giveCurrency}-${getCurrency}`,
      giveRateInUsd: calculation.giveRateInUsd,
      getRateInUsd: calculation.getRateInUsd,
      feePercent: calculation.feePercent,
      feeRuleIds: calculation.ruleId ? [calculation.ruleId] : [],
      feeSources: [calculation.source],
      categoryKey: calculation.categoryKey,
      source,
      capturedAt,
      giveNetwork: giveRec?.network ?? null,
      getNetwork: getRec?.network ?? null,
      giveExchangeCode: giveRec?.exchangeCode ?? null,
      getExchangeCode: getRec?.exchangeCode ?? null,
      limits,
    } satisfies RateSnapshot,
  };
}

type DecimalLike = { toNumber(): number } | null;

function decimalLimits(
  record?: (MinDepositCurrency & { minAmount: DecimalLike; maxAmount: DecimalLike; reserve: DecimalLike }) | null,
): CurrencyLimits {
  return {
    // Не ниже минимального депозита WestWallet: меньший платёж процессинг не зачислит
    minAmount: applyMinDepositFloor(record?.minAmount?.toNumber() ?? null, record ? minDepositFor(record) : null),
    maxAmount: record?.maxAmount?.toNumber() ?? null,
    reserve: record?.reserve?.toNumber() ?? null,
  };
}
