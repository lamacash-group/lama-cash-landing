export type CommissionSide = "GIVE" | "GET";
export type AssetCategory = "CRYPTO" | "CASH" | "PAYMENT";

export type BaseCategoryKey =
  | "CRYPTO_TO_CASH"
  | "CASH_TO_CRYPTO"
  /** Крипта → платёжки/банки, а также прочие фиатные связки (наличные ↔ платёжки). */
  | "CRYPTO_PAYMENT"
  /** Платёжки/банки → крипта: на рынке эта сторона заметно дороже обратной. */
  | "PAYMENT_TO_CRYPTO"
  | "CRYPTO_TO_CRYPTO";

export type BaseCategoriesConfig = Record<BaseCategoryKey, number>;

export const DEFAULT_BASE_CATEGORIES: BaseCategoriesConfig = {
  CRYPTO_TO_CASH: 1.5,
  CASH_TO_CRYPTO: 2.0,
  CRYPTO_PAYMENT: 2.5,
  PAYMENT_TO_CRYPTO: 3.5,
  CRYPTO_TO_CRYPTO: 0.5,
};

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
  source:
    | "PAIR_CITY"
    | "PAIR_COUNTRY"
    | "PAIR_GLOBAL"
    | "CURRENCY_CITY"
    | "CURRENCY_COUNTRY"
    | "CURRENCY_BASE"
    | "BASE_CATEGORY"
    | "DEFAULT";
};

/**
 * Определяет базовую категорию направления на основе типов активов
 */
export function getBaseCategoryForPair(
  giveAssetCategory: AssetCategory,
  getAssetCategory: AssetCategory
): BaseCategoryKey {
  if (giveAssetCategory === "CRYPTO" && getAssetCategory === "CASH") {
    return "CRYPTO_TO_CASH";
  }
  if (giveAssetCategory === "CASH" && getAssetCategory === "CRYPTO") {
    return "CASH_TO_CRYPTO";
  }
  if (giveAssetCategory === "CRYPTO" && getAssetCategory === "CRYPTO") {
    return "CRYPTO_TO_CRYPTO";
  }
  if (giveAssetCategory === "PAYMENT" && getAssetCategory === "CRYPTO") {
    return "PAYMENT_TO_CRYPTO";
  }
  // CRYPTO -> PAYMENT, а также фиатные/банковские переходы
  return "CRYPTO_PAYMENT";
}

function matchesPair(rule: CommissionRuleSnapshot, giveCurrencyId?: string | null, getCurrencyId?: string | null): boolean {
  if (!rule.giveCurrencyId || !rule.getCurrencyId) return false;
  return rule.giveCurrencyId === (giveCurrencyId ?? null) && rule.getCurrencyId === (getCurrencyId ?? null);
}

/**
 * Поиск точного правила на пару (Город + Пара -> Страна + Пара -> Глобальная Пара)
 */
export function findPairRule(
  rules: CommissionRuleSnapshot[],
  giveCurrencyId: string,
  getCurrencyId: string,
  countryId?: string | null,
  cityId?: string | null
): CommissionRuleSnapshot | null {
  const active = rules.filter(
    (r) => r.isActive !== false && matchesPair(r, giveCurrencyId, getCurrencyId)
  );

  // 1. Город + пара
  if (cityId) {
    const cityRule = active.find((r) => r.cityId === cityId);
    if (cityRule) return cityRule;
  }

  // 2. Страна + пара (без указания города)
  if (countryId) {
    const countryRule = active.find((r) => r.countryId === countryId && !r.cityId);
    if (countryRule) return countryRule;
  }

  // 3. Глобальная пара (без страны и города)
  const globalRule = active.find((r) => !r.countryId && !r.cityId);
  if (globalRule) return globalRule;

  return null;
}

/**
 * Ищет явное переопределение валюты (Город -> Страна -> Глобально).
 * Важно: различает null (нет переопределения) и 0% (явный 0).
 */
export function findCurrencyOverride(
  rules: CommissionRuleSnapshot[],
  currencyId: string,
  side: CommissionSide,
  countryId?: string | null,
  cityId?: string | null
): { rule: CommissionRuleSnapshot; source: "CURRENCY_CITY" | "CURRENCY_COUNTRY" | "CURRENCY_BASE" } | null {
  const active = rules.filter(
    (r) =>
      r.isActive !== false &&
      r.currencyId === currencyId &&
      r.side === side &&
      !r.giveCurrencyId &&
      !r.getCurrencyId
  );

  if (cityId) {
    const cityRule = active.find((r) => r.cityId === cityId);
    if (cityRule) return { rule: cityRule, source: "CURRENCY_CITY" };
  }

  if (countryId) {
    const countryRule = active.find((r) => r.countryId === countryId && !r.cityId);
    if (countryRule) return { rule: countryRule, source: "CURRENCY_COUNTRY" };
  }

  const baseRule = active.find((r) => !r.countryId && !r.cityId);
  if (baseRule) return { rule: baseRule, source: "CURRENCY_BASE" };

  return null;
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
  baseCategories?: BaseCategoriesConfig;
  giveAssetCategory?: AssetCategory;
  getAssetCategory?: AssetCategory;
};

export function roundExchangeAmount(value: number): number {
  const decimals = Math.abs(value) >= 100 ? 2 : 4;
  return Number(value.toFixed(decimals));
}

export type FeeCalculationResult = {
  getAmount: number;
  rawGetAmount: number;
  feePercent: number;
  rateValue: number;
  ruleId: string | null;
  source: string;
  categoryKey?: BaseCategoryKey;
};

/**
 * Единая чистая функция расчёта обмена с комиссией:
 * 1. Точное правило для пары (Город -> Страна -> Глобально)
 * 2. Явные переопределения валют из таблицы (GIVE / GET)
 * 3. 5 базовых категорий направления
 */
export function calculateExchangeWithFee(input: FeeCalculationInput): FeeCalculationResult {
  const rawGetAmount = (input.amount * input.giveRateInUsd) / input.getRateInUsd;
  const rateValue = input.giveRateInUsd / input.getRateInUsd;

  // 1. Проверяем точное правило для конкретной пары (высший приоритет)
  const pairRule = findPairRule(
    input.rules,
    input.giveCurrencyId,
    input.getCurrencyId,
    input.countryId,
    input.cityId
  );

  if (pairRule) {
    const pairFee = Math.max(0, pairRule.feePercent);
    const getAmount = roundExchangeAmount(rawGetAmount * Math.max(0, 1 - pairFee / 100));
    const source = pairRule.cityId ? "PAIR_CITY" : pairRule.countryId ? "PAIR_COUNTRY" : "PAIR_GLOBAL";
    return {
      getAmount,
      rawGetAmount,
      feePercent: pairFee,
      rateValue,
      ruleId: pairRule.id,
      source,
    };
  }

  // 2. Проверяем явные переопределения для валют отдаю/получаю
  const giveOverride = findCurrencyOverride(
    input.rules,
    input.giveCurrencyId,
    "GIVE",
    input.countryId,
    input.cityId
  );
  const getOverride = findCurrencyOverride(
    input.rules,
    input.getCurrencyId,
    "GET",
    input.countryId,
    input.cityId
  );

  // Если хотя бы для одной стороны задано явное переопределение (число >= 0)
  if (giveOverride || getOverride) {
    const giveFee = giveOverride ? Math.max(0, giveOverride.rule.feePercent) : 0;
    const getFee = getOverride ? Math.max(0, getOverride.rule.feePercent) : 0;
    const totalFee = giveFee + getFee;
    const getAmount = roundExchangeAmount(rawGetAmount * Math.max(0, 1 - totalFee / 100));
    const sources = [
      giveOverride ? giveOverride.source : "NONE",
      getOverride ? getOverride.source : "NONE",
    ].join("+");

    return {
      getAmount,
      rawGetAmount,
      feePercent: totalFee,
      rateValue,
      ruleId: giveOverride?.rule.id || getOverride?.rule.id || null,
      source: `OVERRIDE(${sources})`,
    };
  }

  // 3. Fallback к базовым категориям
  const giveCat = input.giveAssetCategory ?? "CRYPTO";
  const getCat = input.getAssetCategory ?? "CASH";
  const categoryKey = getBaseCategoryForPair(giveCat, getCat);
  const baseCategories = input.baseCategories ?? DEFAULT_BASE_CATEGORIES;
  const categoryFee = Math.max(0, baseCategories[categoryKey] ?? DEFAULT_BASE_CATEGORIES[categoryKey]);
  const getAmount = roundExchangeAmount(rawGetAmount * Math.max(0, 1 - categoryFee / 100));

  return {
    getAmount,
    rawGetAmount,
    feePercent: categoryFee,
    rateValue,
    ruleId: null,
    source: `CATEGORY(${categoryKey})`,
    categoryKey,
  };
}
