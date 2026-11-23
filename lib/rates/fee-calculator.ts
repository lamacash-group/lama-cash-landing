export type CommissionSide = "GIVE" | "GET";

export type CommissionRuleSnapshot = {
  id: string;
  currencyId: string;
  countryId?: string | null;
  cityId?: string | null;
  side: CommissionSide;
  giveCurrencyId?: string | null;
  getCurrencyId?: string | null;
  feePercent: number;
  isActive?: boolean;
};

export type CommissionSelection = {
  side: CommissionSide;
  currencyId: string;
  countryId?: string | null;
  cityId?: string | null;
  giveCurrencyId?: string | null;
  getCurrencyId?: string | null;
};

export type ResolvedCommission = {
  feePercent: number;
  ruleId: string | null;
  source: "CITY_PAIR" | "CITY_CURRENCY" | "COUNTRY_PAIR" | "COUNTRY_CURRENCY" | "CURRENCY" | "DEFAULT";
};

function matchesPair(rule: CommissionRuleSnapshot, selection: CommissionSelection): boolean {
  return (rule.giveCurrencyId ?? null) === (selection.giveCurrencyId ?? null) &&
    (rule.getCurrencyId ?? null) === (selection.getCurrencyId ?? null);
}

function firstMatch(
  rules: CommissionRuleSnapshot[],
  selection: CommissionSelection,
): ResolvedCommission | null {
  const active = rules.filter((rule) => rule.isActive !== false && rule.currencyId === selection.currencyId && rule.side === selection.side);
  const candidates: Array<{ source: ResolvedCommission["source"]; predicate: (rule: CommissionRuleSnapshot) => boolean }> = [
    { source: "CITY_PAIR", predicate: (rule) => Boolean(selection.cityId) && rule.cityId === selection.cityId && matchesPair(rule, selection) },
    { source: "CITY_CURRENCY", predicate: (rule) => Boolean(selection.cityId) && rule.cityId === selection.cityId && !rule.giveCurrencyId && !rule.getCurrencyId },
    { source: "COUNTRY_PAIR", predicate: (rule) => Boolean(selection.countryId) && rule.countryId === selection.countryId && !rule.cityId && matchesPair(rule, selection) },
    { source: "COUNTRY_CURRENCY", predicate: (rule) => Boolean(selection.countryId) && rule.countryId === selection.countryId && !rule.cityId && !rule.giveCurrencyId && !rule.getCurrencyId },
    { source: "CURRENCY", predicate: (rule) => !rule.countryId && !rule.cityId && !rule.giveCurrencyId && !rule.getCurrencyId },
  ];

  for (const candidate of candidates) {
    const found = active.find(candidate.predicate);
    if (found) return { feePercent: found.feePercent, ruleId: found.id, source: candidate.source };
  }
  return null;
}

export function resolveCommissionRule(
  rules: CommissionRuleSnapshot[],
  selection: CommissionSelection,
): ResolvedCommission {
  return firstMatch(rules, selection) ?? { feePercent: 0, ruleId: null, source: "DEFAULT" };
}

export type FeeCalculationInput = {
  amount: number;
  giveCurrencyId: string;
  getCurrencyId: string;
  giveRateInUsd: number;
  getRateInUsd: number;
  countryId?: string | null;
  cityId?: string | null;
  rules: CommissionRuleSnapshot[];
};

export function roundExchangeAmount(value: number): number {
  const decimals = Math.abs(value) >= 100 ? 2 : 4;
  return Number(value.toFixed(decimals));
}

export function calculateExchangeWithFee(input: FeeCalculationInput) {
  const giveCommission = resolveCommissionRule(input.rules, {
    side: "GIVE",
    currencyId: input.giveCurrencyId,
    countryId: input.countryId,
    cityId: input.cityId,
    giveCurrencyId: input.giveCurrencyId,
    getCurrencyId: input.getCurrencyId,
  });
  const getCommission = resolveCommissionRule(input.rules, {
    side: "GET",
    currencyId: input.getCurrencyId,
    countryId: input.countryId,
    cityId: input.cityId,
    giveCurrencyId: input.giveCurrencyId,
    getCurrencyId: input.getCurrencyId,
  });
  const feePercent = giveCommission.feePercent + getCommission.feePercent;
  const rawGetAmount = input.amount * input.giveRateInUsd / input.getRateInUsd;
  const getAmount = roundExchangeAmount(rawGetAmount * Math.max(0, 1 - feePercent / 100));
  return {
    getAmount,
    rawGetAmount,
    feePercent,
    rateValue: input.giveRateInUsd / input.getRateInUsd,
    giveCommission,
    getCommission,
  };
}
