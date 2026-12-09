import { test } from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_WESTWALLET_TICKERS } from "@/lib/payments/westwallet/currencies";
import {
  WESTWALLET_MIN_RECEIVE,
  applyMinDepositFloor,
  minDepositViolation,
  westWalletMinDeposit,
} from "@/lib/payments/westwallet/min-deposit";

test("каждый наш тикер WestWallet имеет минимальный депозит", () => {
  for (const [key, ticker] of Object.entries(DEFAULT_WESTWALLET_TICKERS)) {
    assert.ok(WESTWALLET_MIN_RECEIVE[ticker], `нет min_receive для ${key} → ${ticker}`);
  }
});

test("минимальный депозит по валюте калькулятора", () => {
  assert.equal(westWalletMinDeposit({ ticker: "USDTTRC20", rateTicker: "USDT", network: "TRC20", assetCategory: "CRYPTO" }), 10);
  assert.equal(westWalletMinDeposit({ ticker: "USDTERC20", rateTicker: "USDT", network: "ERC20" }), 5);
  assert.equal(westWalletMinDeposit({ ticker: "USDTBEP20", rateTicker: "USDT", network: "BEP20" }), 1);
  assert.equal(westWalletMinDeposit({ ticker: "BTC" }), 0.00008);
  assert.equal(westWalletMinDeposit({ ticker: "TRX" }), 1);
  assert.equal(westWalletMinDeposit({ ticker: "TON" }), 0.3);
});

test("не крипта и неизвестные монеты без минимума WestWallet", () => {
  assert.equal(westWalletMinDeposit({ ticker: "USD", assetCategory: "CASH" }), null);
  assert.equal(westWalletMinDeposit({ ticker: "WISEUSD", assetCategory: "PAYMENT" }), null);
  assert.equal(westWalletMinDeposit({ ticker: "PEPE", assetCategory: "CRYPTO" }), null);
});

test("WESTWALLET_CURRENCY_MAP учитывается, синонимы тикеров тоже", () => {
  assert.equal(westWalletMinDeposit({ ticker: "USDTTRC20", rateTicker: "USDT", network: "TRC20" }, { "USDT:TRC20": "USDTTRC20" }), 10);
});

test("минимум поднимается до депозита WestWallet", () => {
  assert.equal(applyMinDepositFloor(null, 10), 10);
  assert.equal(applyMinDepositFloor(5, 10), 10);
  assert.equal(applyMinDepositFloor(50, 10), 50);
  assert.equal(applyMinDepositFloor(5, null), 5);
  assert.equal(applyMinDepositFloor(null, null), null);
});

test("админка не даёт поставить минимум ниже депозита WestWallet", () => {
  assert.match(minDepositViolation({ minAmount: 5, maxAmount: null }, 10, "USDTTRC20") ?? "", /минимум/);
  assert.match(minDepositViolation({ minAmount: null, maxAmount: null }, 10, "USDTTRC20") ?? "", /минимум/);
  assert.match(minDepositViolation({ minAmount: 10, maxAmount: 8 }, 10, "USDTTRC20") ?? "", /максимум/);
  assert.equal(minDepositViolation({ minAmount: 10, maxAmount: 1000 }, 10, "USDTTRC20"), null);
  assert.equal(minDepositViolation({ minAmount: null, maxAmount: null }, null, "USD"), null);
});
