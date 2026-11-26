import assert from "node:assert/strict";
import test from "node:test";
import { midPrice, parseCoinGeckoPrices, parseWhiteBitTicker } from "@/lib/rates/market-rates";

const row = (tradingPairs: string, highestBid: string, lowestAsk: string, lastPrice = lowestAsk) => ({
  tradingPairs, highestBid, lowestAsk, lastPrice, tradesEnabled: true,
});

test("WhiteBIT: UAH is taken from the USDT_UAH order book mid, inverted to USD per UAH", () => {
  const rates = parseWhiteBitTicker({
    success: true,
    result: [
      row("USDT_UAH", "47.51", "47.55"),
      row("BTC_USDT", "60633.04", "60633.05"),
      row("ETH_USDT", "1697.74", "1697.75"),
      row("TRX_USDT", "0.304118", "0.304197"),
      row("USDT_EUR", "0.9102", "0.9111"),
    ],
  });
  assert.ok(Math.abs(1 / rates.UAH - 47.53) < 1e-9);
  assert.ok(Math.abs(rates.BTC - 60633.045) < 1e-6);
  assert.ok(Math.abs(1 / rates.EUR - 0.91065) < 1e-9);
  assert.ok(rates.TRX > 0.304 && rates.TRX < 0.3042);
});

test("WhiteBIT: accepts a bare array and ignores unknown pairs", () => {
  const rates = parseWhiteBitTicker([row("DOGE_USDT", "0.1", "0.1"), row("ETH_USDT", "2000", "2002")]);
  assert.deepEqual(Object.keys(rates), ["ETH"]);
  assert.equal(rates.ETH, 2001);
});

test("midPrice skips a broken or disabled book instead of quoting a lonely order", () => {
  assert.equal(midPrice(row("USDT_UAH", "40", "47.5")), null); // спред > 3%
  assert.equal(midPrice(row("USDT_UAH", "47.6", "47.5")), null); // ask < bid
  assert.equal(midPrice({ ...row("USDT_UAH", "47.5", "47.52"), tradesEnabled: false }), null);
  assert.equal(midPrice({ tradingPairs: "USDT_UAH", lastPrice: "47.5" }), 47.5); // нет стакана → последняя сделка
});

test("WhiteBIT: garbage payload yields no rates", () => {
  assert.deepEqual(parseWhiteBitTicker(null), {});
  assert.deepEqual(parseWhiteBitTicker({ result: "oops" }), {});
});

test("CoinGecko prices are converted from USD to USDT terms", () => {
  const rates = parseCoinGeckoPrices({ bitcoin: { usd: 60000 }, tether: { usd: 0.998 }, tron: { usd: -1 } });
  assert.ok(Math.abs(rates.BTC - 60000 / 0.998) < 1e-6);
  assert.equal(rates.TRX, undefined);
  assert.equal(rates.ETH, undefined);
});
