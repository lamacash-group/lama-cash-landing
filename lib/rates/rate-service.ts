import "server-only";

import { getEnv } from "@/lib/config/env";
import { db } from "@/lib/db";
import { calculateExchangeWithFee } from "@/lib/rates/fee-calculator";
import type { CommissionRuleSnapshot } from "@/lib/rates/fee-calculator";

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
  source: string;
  capturedAt: string;
};

function validRate(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value > 0;
}

export async function getServerRates(): Promise<{ rates: Record<string, number>; source: string }> {
  const env = getEnv();
  const rates = { ...DEFAULT_RATES };
  let source = "fallback";

  try {
    const apiKey = env.COINGECKO_API_KEY;
    const keyQuery = apiKey ? `&x_cg_demo_api_key=${encodeURIComponent(apiKey)}` : "";
    const cryptoResponse = await fetch(
      `https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum,tether,tron&vs_currencies=usd${keyQuery}`,
      { next: { revalidate: 600 } },
    );
    if (cryptoResponse.ok) {
      const crypto = await cryptoResponse.json() as Record<string, { usd?: number }>;
      const candidate = {
        USDT: crypto.tether?.usd,
        BTC: crypto.bitcoin?.usd,
        ETH: crypto.ethereum?.usd,
        TRX: crypto.tron?.usd,
      };
      for (const [ticker, value] of Object.entries(candidate)) if (validRate(value)) rates[ticker] = value;
      source = "coingecko+exchange-rate-api";
    }

    const fiatResponse = await fetch("https://open.er-api.com/v6/latest/USD", { next: { revalidate: 600 } });
    if (fiatResponse.ok) {
      const fiat = await fiatResponse.json() as { rates?: Record<string, number> };
      if (validRate(fiat.rates?.EUR)) rates.EUR = 1 / fiat.rates.EUR;
      if (validRate(fiat.rates?.UAH)) rates.UAH = 1 / fiat.rates.UAH;
    }
  } catch (error) {
    console.warn("Rate provider unavailable; using safe fallback rates", error instanceof Error ? error.message : "unknown");
  }

  return { rates, source };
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

export function calculateExchange(amount: number, giveCurrency: string, getCurrency: string, rates: Record<string, number>, rules: CommissionRuleSnapshot[] = [], location?: { countryId?: string | null; cityId?: string | null; giveCurrencyId?: string; getCurrencyId?: string }) {
  const giveRateInUsd = rates[giveCurrency] ?? DEFAULT_RATES[giveCurrency] ?? 1;
  const getRateInUsd = rates[getCurrency] ?? DEFAULT_RATES[getCurrency] ?? 1;
  const result = calculateExchangeWithFee({ amount, giveCurrencyId: location?.giveCurrencyId ?? giveCurrency, getCurrencyId: location?.getCurrencyId ?? getCurrency, giveRateInUsd, getRateInUsd, countryId: location?.countryId, cityId: location?.cityId, rules });
  return { ...result, giveRateInUsd, getRateInUsd };
}

export async function getRateSnapshot(giveCurrency: string, getCurrency: string, amount: number, location?: { countryId?: string | null; cityId?: string | null }) {
  const [{ rates, source }, rules, currencyRecords] = await Promise.all([
    getServerRates(),
    getActiveCommissionRules(),
    db.calculatorCurrency.findMany({ where: { ticker: { in: [giveCurrency, getCurrency] } }, select: { id: true, ticker: true } }).catch(() => []),
  ]);
  const giveCurrencyId = currencyRecords.find((currency) => currency.ticker === giveCurrency)?.id ?? giveCurrency;
  const getCurrencyId = currencyRecords.find((currency) => currency.ticker === getCurrency)?.id ?? getCurrency;
  const calculation = calculateExchange(amount, giveCurrency, getCurrency, rates, rules, { ...location, giveCurrencyId, getCurrencyId });
  const capturedAt = new Date().toISOString();
  return {
    ...calculation,
    getAmount: Number(calculation.getAmount.toFixed(calculation.getAmount >= 100 ? 2 : 4)),
    snapshot: {
      pair: `${giveCurrency}-${getCurrency}`,
      giveRateInUsd: calculation.giveRateInUsd,
      getRateInUsd: calculation.getRateInUsd,
      feePercent: calculation.feePercent,
      feeRuleIds: [calculation.giveCommission.ruleId, calculation.getCommission.ruleId].filter((id): id is string => Boolean(id)),
      feeSources: [calculation.giveCommission.source, calculation.getCommission.source],
      source,
      capturedAt,
    } satisfies RateSnapshot,
  };
}
