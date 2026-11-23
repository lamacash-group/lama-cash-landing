import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateExchangeWithFee,
  resolveCommissionRule,
  roundExchangeAmount,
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

test("resolveCommissionRule follows hierarchy: city pair -> city -> country -> currency -> default", () => {
  const cityPair = resolveCommissionRule(testRules, {
    side: "GIVE",
    currencyId: "USDT",
    countryId: "country-ukraine",
    cityId: "city-kyiv",
    giveCurrencyId: "USDT",
    getCurrencyId: "USD",
  });
  assert.equal(cityPair.source, "CITY_PAIR");
  assert.equal(cityPair.feePercent, 0.8);

  const cityCurrency = resolveCommissionRule(testRules, {
    side: "GIVE",
    currencyId: "USDT",
    countryId: "country-ukraine",
    cityId: "city-kyiv",
    giveCurrencyId: "USDT",
    getCurrencyId: "EUR",
  });
  assert.equal(cityCurrency.source, "CITY_CURRENCY");
  assert.equal(cityCurrency.feePercent, 1.0);

  const countryCurrency = resolveCommissionRule(testRules, {
    side: "GIVE",
    currencyId: "USDT",
    countryId: "country-poland",
    cityId: "city-krakow",
    giveCurrencyId: "USDT",
    getCurrencyId: "EUR",
  });
  assert.equal(countryCurrency.source, "COUNTRY_CURRENCY");
  assert.equal(countryCurrency.feePercent, 2.0);

  const currencyDefault = resolveCommissionRule(testRules, {
    side: "GIVE",
    currencyId: "USDT",
    countryId: "country-germany",
    cityId: "city-berlin",
  });
  assert.equal(currencyDefault.source, "CURRENCY");
  assert.equal(currencyDefault.feePercent, 0.5);

  const globalDefault = resolveCommissionRule(testRules, {
    side: "GIVE",
    currencyId: "BTC",
    countryId: "country-ukraine",
    cityId: "city-kyiv",
  });
  assert.equal(globalDefault.source, "DEFAULT");
  assert.equal(globalDefault.feePercent, 0);
});

test("different cities have different commissions for the same currency", () => {
  const kyiv = resolveCommissionRule(testRules, {
    side: "GIVE",
    currencyId: "USDT",
    countryId: "country-ukraine",
    cityId: "city-kyiv",
    giveCurrencyId: "USDT",
    getCurrencyId: "EUR",
  });
  const warsaw = resolveCommissionRule(testRules, {
    side: "GIVE",
    currencyId: "USDT",
    countryId: "country-poland",
    cityId: "city-warsaw",
    giveCurrencyId: "USDT",
    getCurrencyId: "EUR",
  });
  assert.equal(kyiv.feePercent, 1.0);
  assert.equal(warsaw.feePercent, 2.5);
  assert.notEqual(kyiv.feePercent, warsaw.feePercent);
});

test("calculateExchangeWithFee combines GIVE and GET side fees and rounds correctly", () => {
  const result = calculateExchangeWithFee({
    amount: 1000,
    giveCurrencyId: "USDT",
    getCurrencyId: "USD",
    giveRateInUsd: 1,
    getRateInUsd: 1,
    countryId: "country-ukraine",
    cityId: "city-kyiv",
    rules: testRules,
  });
  assert.equal(result.feePercent, 1.05);
  assert.equal(result.getAmount, 989.5);
});

test("roundExchangeAmount uses 2 decimals for >=100 and 4 decimals for <100", () => {
  assert.equal(roundExchangeAmount(1234.5678), 1234.57);
  assert.equal(roundExchangeAmount(0.012345), 0.0123);
});
