import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateExchangeWithFee,
  roundExchangeAmount,
  getBaseCategoryForPair,
  type CommissionRuleSnapshot,
} from "@/lib/rates/fee-calculator";

const testRules: CommissionRuleSnapshot[] = [
  {
    id: "rule-global-usdt",
    currencyId: "USDT",
    side: "GIVE",
    feePercent: 0.5,
    isActive: true,
  },
  {
    id: "rule-poland-usdt",
    currencyId: "USDT",
    countryId: "country-poland",
    side: "GIVE",
    feePercent: 2.0,
    isActive: true,
  },
  {
    id: "rule-warsaw-usdt",
    currencyId: "USDT",
    countryId: "country-poland",
    cityId: "city-warsaw",
    side: "GIVE",
    feePercent: 2.5,
    isActive: true,
  },
  {
    id: "rule-kyiv-usdt",
    currencyId: "USDT",
    countryId: "country-ukraine",
    cityId: "city-kyiv",
    side: "GIVE",
    feePercent: 1.0,
    isActive: true,
  },
  {
    id: "rule-kyiv-usdt-usd-pair",
    currencyId: "USDT",
    countryId: "country-ukraine",
    cityId: "city-kyiv",
    side: "GIVE",
    giveCurrencyId: "USDT",
    getCurrencyId: "USD",
    feePercent: 0.8,
    isActive: true,
  },
  {
    id: "rule-disabled-warsaw",
    currencyId: "USDT",
    countryId: "country-poland",
    cityId: "city-warsaw",
    side: "GIVE",
    feePercent: 9.9,
    isActive: false,
  },
  {
    id: "rule-global-usd-get",
    currencyId: "USD",
    side: "GET",
    feePercent: 0.25,
    isActive: true,
  },
];

// --- ТЕСТЫ 5 БАЗОВЫХ КАТЕГОРИЙ ---
test("5 base categories are resolved correctly based on asset types", () => {
  assert.equal(getBaseCategoryForPair("CRYPTO", "CASH"), "CRYPTO_TO_CASH");
  assert.equal(getBaseCategoryForPair("CASH", "CRYPTO"), "CASH_TO_CRYPTO");
  assert.equal(getBaseCategoryForPair("CRYPTO", "PAYMENT"), "CRYPTO_PAYMENT");
  assert.equal(getBaseCategoryForPair("PAYMENT", "CRYPTO"), "PAYMENT_TO_CRYPTO");
  assert.equal(getBaseCategoryForPair("PAYMENT", "CASH"), "CRYPTO_PAYMENT");
  assert.equal(getBaseCategoryForPair("CRYPTO", "CRYPTO"), "CRYPTO_TO_CRYPTO");
});

test("payment -> crypto uses its own category fee, not the crypto -> payment one", () => {
  const input = { amount: 1000, giveRateInUsd: 1, getRateInUsd: 1, rules: [] };
  const sell = calculateExchangeWithFee({ ...input, giveCurrencyId: "USDT", getCurrencyId: "WISE", giveAssetCategory: "CRYPTO", getAssetCategory: "PAYMENT" });
  const buy = calculateExchangeWithFee({ ...input, giveCurrencyId: "WISE", getCurrencyId: "USDT", giveAssetCategory: "PAYMENT", getAssetCategory: "CRYPTO" });
  assert.equal(sell.feePercent, 2.5);
  assert.equal(buy.feePercent, 3.5);
  assert.equal(buy.categoryKey, "PAYMENT_TO_CRYPTO");
});

test("fallback to base category when no rules exist (no 0% accidental fee)", () => {
  // BTC (CRYPTO) -> USD (CASH) with no overrides uses CRYPTO_TO_CASH (1.5%)
  const res = calculateExchangeWithFee({
    amount: 1000,
    giveCurrencyId: "BTC",
    getCurrencyId: "USD",
    giveRateInUsd: 1,
    getRateInUsd: 1,
    rules: [],
    giveAssetCategory: "CRYPTO",
    getAssetCategory: "CASH",
  });

  assert.equal(res.feePercent, 1.5);
  assert.equal(res.getAmount, 985.0);
});

// --- ТЕСТ ПРИОРИТЕТОВ ---
test("exact pair rule takes absolute priority over currency overrides and categories", () => {
  // For USDT -> USD in Kyiv there is an exact pair rule: 0.8%
  const res = calculateExchangeWithFee({
    amount: 1000,
    giveCurrencyId: "USDT",
    getCurrencyId: "USD",
    giveRateInUsd: 1,
    getRateInUsd: 1,
    countryId: "country-ukraine",
    cityId: "city-kyiv",
    rules: testRules,
    giveAssetCategory: "CRYPTO",
    getAssetCategory: "CASH",
  });

  assert.equal(res.feePercent, 0.8);
  assert.equal(res.getAmount, 992.0);
  assert.equal(res.source, "PAIR_CITY");
});

test("currency override takes priority over base category (null vs 0% distinction)", () => {
  // If rule has explicit 0%, it must apply 0%, not fall back to 1.5%
  const zeroRule: CommissionRuleSnapshot = {
    id: "zero-fee-rule",
    currencyId: "USDT",
    side: "GIVE",
    feePercent: 0,
    isActive: true,
  };

  const res = calculateExchangeWithFee({
    amount: 1000,
    giveCurrencyId: "USDT",
    getCurrencyId: "EUR",
    giveRateInUsd: 1,
    getRateInUsd: 1,
    rules: [zeroRule],
    giveAssetCategory: "CRYPTO",
    getAssetCategory: "CASH",
  });

  // Explicit 0% on GIVE override => 0% applied!
  assert.equal(res.feePercent, 0);
  assert.equal(res.getAmount, 1000.0);
});

test("negative fees are prevented/clamped to >= 0", () => {
  const negativeRule: CommissionRuleSnapshot = {
    id: "neg-rule",
    currencyId: "USDT",
    side: "GIVE",
    feePercent: -5.0,
    isActive: true,
  };

  const res = calculateExchangeWithFee({
    amount: 1000,
    giveCurrencyId: "USDT",
    getCurrencyId: "USD",
    giveRateInUsd: 1,
    getRateInUsd: 1,
    rules: [negativeRule],
    giveAssetCategory: "CRYPTO",
    getAssetCategory: "CASH",
  });

  assert.ok(res.feePercent >= 0);
});

test("different cities have different commissions for the same currency", () => {
  const kyiv = calculateExchangeWithFee({
    amount: 1000,
    giveCurrencyId: "USDT",
    getCurrencyId: "EUR",
    giveRateInUsd: 1,
    getRateInUsd: 1,
    countryId: "country-ukraine",
    cityId: "city-kyiv",
    rules: testRules,
    giveAssetCategory: "CRYPTO",
    getAssetCategory: "CASH",
  });

  const warsaw = calculateExchangeWithFee({
    amount: 1000,
    giveCurrencyId: "USDT",
    getCurrencyId: "EUR",
    giveRateInUsd: 1,
    getRateInUsd: 1,
    countryId: "country-poland",
    cityId: "city-warsaw",
    rules: testRules,
    giveAssetCategory: "CRYPTO",
    getAssetCategory: "CASH",
  });

  assert.equal(kyiv.feePercent, 1.0);
  assert.equal(warsaw.feePercent, 2.5);
  assert.notEqual(kyiv.feePercent, warsaw.feePercent);
});

test("roundExchangeAmount uses 2 decimals for >=100 and 4 decimals for <100", () => {
  assert.equal(roundExchangeAmount(1234.5678), 1234.57);
  assert.equal(roundExchangeAmount(0.012345), 0.0123);
});
