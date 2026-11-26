import "server-only";

import { getEnv } from "@/lib/config/env";
import { db } from "@/lib/db";
import { calculateExchangeWithFee } from "@/lib/rates/fee-calculator";
import { getCalculatorBaseCategories } from "@/lib/rates/calculator-config";
import type {
  CommissionRuleSnapshot,
  BaseCategoriesConfig,
  AssetCategory,
} from "@/lib/rates/fee-calculator";

export const DEFAULT_RATES: Record<string, number> = {
  USD: 1, EUR: 1.08, UAH: 0.024, USDT: 1, BTC: 95000, ETH: 2700,
  TRX: 0.25, WISE: 1, REVOLUT: 1, PAYPAL: 1, PAYONEER: 1,
};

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
};

function validRate(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

/**
 * Последние успешно полученные от провайдеров курсы (per-ticker).
 * Если CoinGecko отдал 429 или open.er-api недоступен, берём их, а не захардкоженные
 * DEFAULT_RATES: иначе один запрос (например, /api/calculator-config) видит живой курс,
 * а следующий (POST заявки) видит ETH=2700, и проверка расхождения бесконечно отдаёт 409.
 */
const LAST_GOOD_TTL_MS = 6 * 60 * 60 * 1000;
const lastGoodRates = new Map<string, { value: number; at: number }>();

function rememberRate(rates: Record<string, number>, ticker: string, value: unknown): boolean {
  if (!validRate(value)) return false;
  rates[ticker] = value;
  lastGoodRates.set(ticker, { value, at: Date.now() });
  return true;
}

function applyLastGood(rates: Record<string, number>, tickers: string[]): boolean {
  let applied = false;
  const now = Date.now();
  for (const ticker of tickers) {
    const cached = lastGoodRates.get(ticker);
    if (cached && now - cached.at < LAST_GOOD_TTL_MS) {
      rates[ticker] = cached.value;
      applied = true;
    }
  }
  return applied;
}

const CRYPTO_TICKERS = ["USDT", "BTC", "ETH", "TRX"];
const FIAT_TICKERS = ["EUR", "UAH"];

export async function getServerRates(): Promise<{ rates: Record<string, number>; source: string }> {
  const env = getEnv();
  const rates = { ...DEFAULT_RATES };
  let cryptoSource = "fallback";
  let fiatSource = "fallback";

  try {
    const apiKey = env.COINGECKO_API_KEY;
    const keyQuery = apiKey ? `&x_cg_demo_api_key=${encodeURIComponent(apiKey)}` : "";
    const cryptoResponse = await fetch(
      `https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,tether,tron&vs_currencies=usd${keyQuery}`,
      { next: { revalidate: 600 } },
    );
    if (cryptoResponse.ok) {
      const crypto = await cryptoResponse.json() as Record<string, { usd?: number }>;
      const results = [
        rememberRate(rates, "USDT", crypto.tether?.usd),
        rememberRate(rates, "BTC", crypto.bitcoin?.usd),
        rememberRate(rates, "ETH", crypto.ethereum?.usd),
        rememberRate(rates, "TRX", crypto.tron?.usd),
      ];
      if (results.some(Boolean)) cryptoSource = "coingecko";
    } else {
      console.warn(`CoinGecko responded ${cryptoResponse.status}; using last known rates`);
    }
  } catch (error) {
    console.warn("CoinGecko unavailable; using last known rates", error instanceof Error ? error.message : "unknown");
  }

  try {
    const fiatResponse = await fetch("https://open.er-api.com/v6/latest/USD", { next: { revalidate: 600 } });
    if (fiatResponse.ok) {
      const fiat = await fiatResponse.json() as { rates?: Record<string, number> };
      const eur = fiat.rates?.EUR;
      const uah = fiat.rates?.UAH;
      const results = [
        validRate(eur) && rememberRate(rates, "EUR", 1 / eur),
        validRate(uah) && rememberRate(rates, "UAH", 1 / uah),
      ];
      if (results.some(Boolean)) fiatSource = "exchange-rate-api";
    } else {
      console.warn(`open.er-api responded ${fiatResponse.status}; using last known rates`);
    }
  } catch (error) {
    console.warn("open.er-api unavailable; using last known rates", error instanceof Error ? error.message : "unknown");
  }

  // Провайдер не ответил: подставляем последние живые курсы (если есть), а не захардкоженные.
  if (cryptoSource === "fallback" && applyLastGood(rates, CRYPTO_TICKERS)) cryptoSource = "coingecko(cached)";
  if (fiatSource === "fallback" && applyLastGood(rates, FIAT_TICKERS)) fiatSource = "exchange-rate-api(cached)";

  return { rates, source: `${cryptoSource}+${fiatSource}` };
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
  }
) {
  const giveRateInUsd = rates[giveCurrency] ?? DEFAULT_RATES[giveCurrency] ?? 1;
  const getRateInUsd = rates[getCurrency] ?? DEFAULT_RATES[getCurrency] ?? 1;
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

export async function getRateSnapshot(
  giveCurrency: string,
  getCurrency: string,
  amount: number,
  location?: { countryId?: string | null; cityId?: string | null }
) {
  const [{ rates, source }, rules, currencyRecords, baseCategories] = await Promise.all([
    getServerRates(),
    getActiveCommissionRules(),
    db.calculatorCurrency.findMany({
      where: { ticker: { in: [giveCurrency, getCurrency] } },
      select: { id: true, ticker: true, assetCategory: true },
    }).catch(() => []),
    getCalculatorBaseCategories(),
  ]);

  const giveRec = currencyRecords.find((currency) => currency.ticker === giveCurrency);
  const getRec = currencyRecords.find((currency) => currency.ticker === getCurrency);
  const giveCurrencyId = giveRec?.id ?? giveCurrency;
  const getCurrencyId = getRec?.id ?? getCurrency;

  const calculation = calculateExchange(amount, giveCurrency, getCurrency, rates, rules, {
    ...location,
    giveCurrencyId,
    getCurrencyId,
    baseCategories,
    giveAssetCategory: giveRec?.assetCategory,
    getAssetCategory: getRec?.assetCategory,
  });

  const capturedAt = new Date().toISOString();
  return {
    ...calculation,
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
    } satisfies RateSnapshot,
  };
}
