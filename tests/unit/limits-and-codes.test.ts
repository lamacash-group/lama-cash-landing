import { test } from "node:test";
import assert from "node:assert/strict";
import { checkAmountLimits, effectiveRate, resolvePairLimits, roundLimit } from "@/lib/rates/limits";
import {
  currencyLabel,
  findCurrencyByCode,
  rateKeyOf,
  resolveCalculatorPreset,
  splitCityCode,
} from "@/lib/rates/currency-codes";
import { renderFeedXml, toInOut, type ExchangeFeed } from "@/lib/rates/feed-format";

const currencies = [
  { ticker: "BTC", exchangeCode: "BTC" },
  { ticker: "USD", exchangeCode: "CASHUSD" },
  { ticker: "USDTERC20", rateTicker: "USDT", network: "ERC20", exchangeCode: "USDTERC20" },
  { ticker: "USDTTRC20", rateTicker: "USDT", network: "TRC20", exchangeCode: "USDTTRC20" },
  { ticker: "WISE" },
];
const locations = [
  { id: "kyiv", city: "Київ", exchangeCode: "KIEV" },
  { id: "odesa", city: "Одеса", exchangeCode: "ODESSA" },
];

test("pair limits: give-side min/max in give currency", () => {
  const limits = resolvePairLimits({ minAmount: 100, maxAmount: 10_000 }, {}, 0.98);
  assert.deepEqual(limits, { minGive: 100, maxGive: 10_000, reserve: null, available: true });
  assert.equal(checkAmountLimits(50, limits)?.code, "BELOW_MIN");
  assert.equal(checkAmountLimits(20_000, limits)?.code, "ABOVE_MAX");
  assert.equal(checkAmountLimits(100, limits), null);
});

test("pair limits: get-side min/max and reserve are converted through the rate", () => {
  // 1 USDT → 40 UAH; получить можно от 4000 до 400000 UAH, резерв 200000 UAH
  const limits = resolvePairLimits({}, { minAmount: 4000, maxAmount: 400_000, reserve: 200_000 }, 40);
  assert.equal(limits.minGive, 100);
  assert.equal(limits.maxGive, 5000);
  assert.equal(limits.reserve, 200_000);
});

test("pair limits: the stricter bound wins", () => {
  const limits = resolvePairLimits({ minAmount: 50, maxAmount: 1000 }, { minAmount: 4000, reserve: 20_000 }, 40);
  assert.equal(limits.minGive, 100);
  assert.equal(limits.maxGive, 500);
});

test("pair limits: zero reserve or min > max makes the direction unavailable", () => {
  assert.equal(resolvePairLimits({}, { reserve: 0 }, 1).available, false);
  assert.equal(checkAmountLimits(10, resolvePairLimits({}, { reserve: 0 }, 1))?.code, "UNAVAILABLE");
  assert.equal(resolvePairLimits({ minAmount: 1000 }, { maxAmount: 100 }, 1).available, false);
});

test("pair limits: empty settings mean no limits", () => {
  const limits = resolvePairLimits({}, {}, 1.5);
  assert.deepEqual(limits, { minGive: null, maxGive: null, reserve: null, available: true });
  assert.equal(checkAmountLimits(1e9, limits), null);
});

test("effective rate applies the fee", () => {
  assert.equal(effectiveRate(40, 2), 39.2);
});

test("roundLimit: min rounds up, max rounds down", () => {
  assert.equal(roundLimit(100.0001, "up"), 100.01);
  assert.equal(roundLimit(5000.019, "down"), 5000.01);
  assert.equal(roundLimit(0.001234567891, "up"), 0.00123457);
});

test("currency codes: Obmify code, ticker and base ticker lookups", () => {
  assert.equal(findCurrencyByCode("usdttrc20", currencies)?.ticker, "USDTTRC20");
  assert.equal(findCurrencyByCode("CASHUSD", currencies)?.ticker, "USD");
  assert.equal(findCurrencyByCode("USD", currencies)?.ticker, "USD");
  assert.equal(findCurrencyByCode("USDT_ERC20", currencies)?.ticker, "USDTERC20");
  // Базовый тикер без сети: TRC20 приоритетнее, даже если ERC20 стоит раньше
  assert.equal(findCurrencyByCode("USDT", currencies)?.ticker, "USDTTRC20");
  assert.equal(findCurrencyByCode("DOGE", currencies), undefined);
});

test("currency label and rate key", () => {
  assert.equal(currencyLabel(currencies[3]), "USDT TRC20");
  assert.equal(currencyLabel(currencies[0]), "BTC");
  assert.equal(rateKeyOf(currencies[2]), "USDT");
  assert.equal(rateKeyOf(currencies[1]), "USD");
});

test("splitCityCode parses Obmify cash codes", () => {
  assert.deepEqual(splitCityCode("CASHUSD_C_KIEV"), { code: "CASHUSD", city: "KIEV" });
  assert.deepEqual(splitCityCode("USDTTRC20"), { code: "USDTTRC20", city: null });
});

test("calculator preset from Obmify link", () => {
  const preset = resolveCalculatorPreset(
    { from: "USDTTRC20", to: "CASHUSD_C_KIEV", amount: "1000", ref: "obmify" },
    currencies,
    locations,
  );
  assert.deepEqual(preset, { giveTicker: "USDTTRC20", getTicker: "USD", locationId: "kyiv", amount: "1000" });
});

test("calculator preset: explicit city param, comma amount, junk ignored", () => {
  assert.deepEqual(
    resolveCalculatorPreset({ from: "BTC", to: "CASHUSD", city: "odessa", amount: "0,5" }, currencies, locations),
    { giveTicker: "BTC", getTicker: "USD", locationId: "odesa", amount: "0.5" },
  );
  assert.deepEqual(
    resolveCalculatorPreset({ from: "NOPE", to: "BTC", amount: "-5", city: "MARS" }, currencies, locations),
    { getTicker: "BTC" },
  );
  assert.deepEqual(resolveCalculatorPreset({ from: "BTC", to: "BTC" }, currencies, locations), { giveTicker: "BTC" });
});

test("BestChange in/out notation keeps the smaller side at 1", () => {
  assert.deepEqual(toInOut(39.2), { in: 1, out: 39.2 });
  assert.deepEqual(toInOut(0.025), { in: 40, out: 1 });
});

test("XML feed renders items with limits, reserve and city", () => {
  const feed: ExchangeFeed = {
    generatedAt: "2026-11-27T00:00:00.000Z",
    ratesSource: "test",
    currencies: [
      { code: "USDTTRC20", ticker: "USDTTRC20", symbol: "USDT", label: "USDT TRC20", name: "Tether", assetCategory: "CRYPTO", network: "TRC20", minAmount: 100, maxAmount: null, reserve: null, feedParams: [] },
      { code: "CASHUSD", ticker: "USD", symbol: "USD", label: "USD", name: "US Dollar", assetCategory: "CASH", network: null, minAmount: null, maxAmount: null, reserve: 50000, feedParams: ["delivery"] },
    ],
    cities: [{ code: "KIEV", name: "Київ", country: "Україна" }],
    directions: [
      { from: "USDTTRC20", to: "CASHUSD", city: "KIEV", in: 1, out: 0.985, rate: 0.985, feePercent: 1.5, reserve: 50000, minAmount: 100, maxAmount: 50761.42, url: "https://lama-cash.com/rates?from=USDTTRC20&to=CASHUSD&city=KIEV", params: ["manual", "verifying", "delivery"] },
    ],
  };
  const xml = renderFeedXml(feed);
  assert.match(xml, /^<\?xml version="1.0" encoding="UTF-8"\?>\n<rates>/);
  assert.match(xml, /<from>USDTTRC20<\/from>\s*<to>CASHUSD<\/to>\s*<in>1<\/in>\s*<out>0.985<\/out>/);
  assert.match(xml, /<amount>50000<\/amount>/);
  assert.match(xml, /<minamount>100 USDT<\/minamount>/);
  assert.match(xml, /<maxamount>50761.42 USDT<\/maxamount>/);
  assert.match(xml, /<city>KIEV<\/city>/);
  assert.match(xml, /<param>manual, verifying, delivery<\/param>/);
});
