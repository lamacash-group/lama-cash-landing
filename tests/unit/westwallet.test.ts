import test from "node:test";
import assert from "node:assert/strict";
import { serializeWestWalletPayload, signWestWalletPayload, westWalletHeaders } from "@/lib/payments/westwallet/signature";
import { buildIpnUrl, parseCurrencyOverrides, resolveWestWalletConfig } from "@/lib/payments/westwallet/config";
import { westWalletTickerFor } from "@/lib/payments/westwallet/currencies";
import { clientIpFromHeaders, isIpAllowed, isIpnTokenValid, parseIpnBody } from "@/lib/payments/westwallet/ipn";
import { LiveWestWalletClient, normalizeTransaction, parseJsonPreservingNumbers } from "@/lib/payments/westwallet/api";
import { MockWestWalletClient, simulateMockIncoming } from "@/lib/payments/westwallet/mock";
import { WestWalletApiError } from "@/lib/payments/westwallet/types";
import { amountWithinTolerance, decideDeposit, type DepositDecisionInput } from "@/lib/payments/deposit-matching";

/* ───────────── Подпись ───────────── */

const BODY = { currency: "USDTTRC", ipn_url: "https://lama-cash.com/api/webhooks/westwallet?token=s3cr3t", label: "ww0123456789abcdef0123" };

test("signature: HMAC-SHA256 hex of timestamp + JSON body (reference computed with Python hmac)", () => {
  const payload = serializeWestWalletPayload(BODY);
  assert.equal(payload, '{"currency":"USDTTRC","ipn_url":"https://lama-cash.com/api/webhooks/westwallet?token=s3cr3t","label":"ww0123456789abcdef0123"}');
  assert.equal(signWestWalletPayload("test-private-key", 1764417600, payload), "929fdccdc8de9aef17236cdf5aa109835cff7d81706943cd697443f522cc95f6");
});

test("signature: empty params sign the timestamp alone", () => {
  assert.equal(serializeWestWalletPayload({}), "");
  assert.equal(serializeWestWalletPayload(undefined), "");
  assert.equal(signWestWalletPayload("test-private-key", 1764417600, ""), "95c27e166610421e2f473ab36adf4258d1403b008aaf861052cc84c2d906d0ee");
});

test("headers carry key, timestamp and signature", () => {
  const headers = westWalletHeaders({ publicKey: "pub", privateKey: "test-private-key", payload: "", timestamp: 1764417600 });
  assert.equal(headers["X-API-KEY"], "pub");
  assert.equal(headers["X-ACCESS-TIMESTAMP"], "1764417600");
  assert.equal(headers["X-ACCESS-SIGN"], "95c27e166610421e2f473ab36adf4258d1403b008aaf861052cc84c2d906d0ee");
});

/* ───────────── Live-клиент на подменённом fetch ───────────── */

function fakeFetch(status: number, body: string, seen: Array<{ url: string; body?: string; headers: Record<string, string> }> = []) {
  return async (url: string, init: { headers: Record<string, string>; body?: string }) => {
    seen.push({ url, body: init.body, headers: init.headers });
    return new Response(body, { status, headers: { "content-type": "application/json" } });
  };
}

test("live client: sends exactly the signed body and parses amounts without float", async () => {
  const seen: Array<{ url: string; body?: string; headers: Record<string, string> }> = [];
  const client = new LiveWestWalletClient({
    apiUrl: "https://api.westwallet.io",
    publicKey: "pub",
    privateKey: "priv",
    fetchImpl: fakeFetch(200, '{"error":"ok","id":123,"type":"receive","amount":0.123456789012345678,"address":"TX","dest_tag":"","label":"ww1","currency":"USDTTRC","status":"completed","blockchain_confirmations":19,"fee":0,"blockchain_hash":"abc"}', seen),
  });
  const tx = await client.getTransaction({ id: "123" });
  assert.equal(seen[0].url, "https://api.westwallet.io/wallet/transaction");
  assert.equal(seen[0].body, '{"id":123}');
  const ts = Number(seen[0].headers["X-ACCESS-TIMESTAMP"]);
  assert.equal(seen[0].headers["X-ACCESS-SIGN"], signWestWalletPayload("priv", ts, '{"id":123}'));
  assert.ok(tx);
  assert.equal(tx.amount, "0.123456789012345678");
  assert.equal(tx.id, "123");
  assert.equal(tx.confirmations, 19);
  assert.equal(tx.destTag, null);
});

test("live client: maps error codes; not_found → null; 429 retryable", async () => {
  const notFound = new LiveWestWalletClient({ apiUrl: "u", publicKey: "p", privateKey: "k", fetchImpl: fakeFetch(200, '{"error":"not_found"}') });
  assert.equal(await notFound.getTransaction({ label: "x" }), null);

  const blocked = new LiveWestWalletClient({ apiUrl: "u", publicKey: "p", privateKey: "k", fetchImpl: fakeFetch(200, '{"error":"ip_not_allowed"}') });
  await assert.rejects(blocked.generateAddress({ currency: "USDTTRC" }), (error: unknown) => error instanceof WestWalletApiError && error.code === "ip_not_allowed" && !error.retryable);

  const limited = new LiveWestWalletClient({ apiUrl: "u", publicKey: "p", privateKey: "k", fetchImpl: fakeFetch(429, "") });
  await assert.rejects(limited.listTransactions({}), (error: unknown) => error instanceof WestWalletApiError && error.code === "rate_limited" && error.retryable);
});

test("live client: transactions list from result array", async () => {
  const client = new LiveWestWalletClient({
    apiUrl: "u", publicKey: "p", privateKey: "k",
    fetchImpl: fakeFetch(200, '{"error":"ok","count":1,"result":[{"id":7,"type":"receive","amount":"10.5","address":"A","currency":"USDTBEP","status":"pending","blockchain_confirmations":2}]}'),
  });
  const list = await client.listTransactions({ type: "receive", order: "desc" });
  assert.equal(list.length, 1);
  assert.equal(list[0].amount, "10.5");
  assert.equal(list[0].status, "pending");
});

test("json parse keeps big decimals as text", () => {
  const parsed = parseJsonPreservingNumbers('{"a":1.000000000000000001,"b":"x"}') as Record<string, unknown>;
  assert.equal(parsed.a, "1.000000000000000001");
  assert.equal(normalizeTransaction({ id: 1, amount: "1e-7" }).amount, "0.0000001");
});

/* ───────────── Конфиг ───────────── */

test("config: mock by default in dev, off in production, mock never in production", () => {
  assert.equal(resolveWestWalletConfig({}, "development").mode, "mock");
  assert.equal(resolveWestWalletConfig({}, "production").mode, "off");
  const forced = resolveWestWalletConfig({ WESTWALLET_MODE: "mock" }, "production");
  assert.equal(forced.mode, "off");
  assert.equal(forced.ready, false);
  assert.ok(forced.issues.length > 0);
});

test("config: live requires keys", () => {
  assert.equal(resolveWestWalletConfig({ WESTWALLET_MODE: "live" }, "production").ready, false);
  const live = resolveWestWalletConfig({ WESTWALLET_MODE: "live", WESTWALLET_PUBLIC_KEY: "p", WESTWALLET_PRIVATE_KEY: "k", WESTWALLET_IPN_SECRET: "a,b" }, "production");
  assert.equal(live.ready, true);
  assert.deepEqual(live.ipnSecrets, ["a", "b"]);
  assert.deepEqual(live.ipnAllowedIps, ["45.155.121.88"]);
  assert.equal(buildIpnUrl(live), "https://lama-cash.com/api/webhooks/westwallet?token=a");
});

test("config: bad numbers fall back to defaults; target ≥ min", () => {
  const config = resolveWestWalletConfig({ WESTWALLET_POOL_MIN_FREE: "15", WESTWALLET_POOL_TARGET: "5", WESTWALLET_AMOUNT_TOLERANCE_PERCENT: "abc" }, "development");
  assert.equal(config.poolMinFree, 15);
  assert.equal(config.poolTarget, 15);
  assert.equal(config.tolerancePercent, "0.5");
});

/* ───────────── Тикеры ───────────── */

test("currency mapping: our asset+chain → WestWallet ticker, with overrides", () => {
  assert.equal(westWalletTickerFor("USDT", "TRC20"), "USDTTRC");
  assert.equal(westWalletTickerFor("usdt", "bsc"), "USDTBEP");
  assert.equal(westWalletTickerFor("TRX", "TRC20"), "TRX");
  assert.equal(westWalletTickerFor("BTC", "BTC"), "BTC");
  assert.equal(westWalletTickerFor("USDC", "ERC20"), "USDCERC");
  assert.equal(westWalletTickerFor("PEPE", "ERC20"), null);
  const overrides = parseCurrencyOverrides("USDC:ERC20=USDCERC, bad, USDT:TRC20=USDTTRX");
  assert.equal(westWalletTickerFor("USDC", "ERC20", overrides), "USDCERC");
  assert.equal(westWalletTickerFor("USDT", "TRC20", overrides), "USDTTRX");
});

/* ───────────── IPN ───────────── */

test("ipn: parses form-urlencoded body", () => {
  const ipn = parseIpnBody("id=55&amount=10.5&address=TAddr&dest_tag=&label=ww1&currency=usdttrc&status=completed&blockchain_confirmations=19&fee=0&blockchain_hash=h", "application/x-www-form-urlencoded");
  assert.ok(ipn);
  assert.equal(ipn.id, "55");
  assert.equal(ipn.currency, "USDTTRC");
  assert.equal(ipn.destTag, null);
  assert.equal(ipn.confirmations, 19);
  assert.equal(parseIpnBody("amount=1", "application/x-www-form-urlencoded"), null);
  assert.equal(parseIpnBody("id=1;drop", "application/x-www-form-urlencoded"), null);
  assert.equal(parseIpnBody('{"id":9,"status":"pending"}', "application/json")?.id, "9");
});

test("ipn: token compared in constant time, supports rotation", () => {
  assert.equal(isIpnTokenValid("b", ["a", "b"]), true);
  assert.equal(isIpnTokenValid("c", ["a", "b"]), false);
  assert.equal(isIpnTokenValid(null, ["a"]), false);
  assert.equal(isIpnTokenValid("a", []), false);
});

test("ipn: sender IP from x-forwarded-for, whitelist", () => {
  const headers = new Headers({ "x-forwarded-for": "45.155.121.88, 10.0.0.1" });
  assert.equal(clientIpFromHeaders(headers), "45.155.121.88");
  assert.equal(clientIpFromHeaders(new Headers({ "x-real-ip": "::ffff:45.155.121.88" })), "45.155.121.88");
  assert.equal(isIpAllowed("45.155.121.88", ["45.155.121.88"]), true);
  assert.equal(isIpAllowed("1.2.3.4", ["45.155.121.88"]), false);
  assert.equal(isIpAllowed(null, ["45.155.121.88"]), false);
  assert.equal(isIpAllowed(null, "any"), true);
});

/* ───────────── Сопоставление платежа ───────────── */

const created = new Date("2026-11-29T10:00:00Z");
const expires = new Date("2026-11-29T10:30:00Z");
const onTime = new Date("2026-11-29T10:20:00Z");
const late = new Date("2026-11-29T10:45:00Z");

type RequestPart = NonNullable<DepositDecisionInput["request"]>;

function input(over: Partial<Omit<DepositDecisionInput, "request">> & { request?: Partial<RequestPart> | null } = {}): DepositDecisionInput {
  const { request, ...rest } = over;
  return {
    txStatus: "completed",
    previousMatch: null,
    firstSeenAt: onTime,
    completedTotal: "100",
    tolerancePercent: "0.5",
    ...rest,
    request: request === null ? null : { status: "AWAITING_PAYMENT", giveAmount: "100", expiresAt: expires, paymentConfirmedAt: null, ...request },
  };
}

test("matching: exact amount on time → MATCHED and confirm", () => {
  assert.deepEqual(decideDeposit(input()), { match: "MATCHED", confirmPayment: true });
  assert.ok(created < onTime);
});

test("matching: within tolerance is fine, beyond is under/over", () => {
  assert.equal(decideDeposit(input({ completedTotal: "99.6" })).match, "MATCHED");
  assert.equal(decideDeposit(input({ completedTotal: "99.4" })).match, "UNDERPAID");
  assert.equal(decideDeposit(input({ completedTotal: "100.6" })).match, "OVERPAID");
  assert.equal(decideDeposit(input({ completedTotal: "100.6" })).confirmPayment, false);
  assert.equal(amountWithinTolerance("0.000000000001", "0.000000000001", "0"), "OK");
});

test("matching: pending on time waits, status not changed", () => {
  assert.deepEqual(decideDeposit(input({ txStatus: "pending", completedTotal: "0" })), { match: "PENDING", confirmPayment: false });
});

test("matching: two transactions summed (top-up after underpayment)", () => {
  // первая 60 → недоплата, вторая 40 подтверждена → сумма 100
  assert.equal(decideDeposit(input({ completedTotal: "60" })).match, "UNDERPAID");
  assert.deepEqual(decideDeposit(input({ completedTotal: "100" })), { match: "MATCHED", confirmPayment: true });
});

test("matching: late payment and closed requests", () => {
  assert.equal(decideDeposit(input({ firstSeenAt: late })).match, "LATE");
  assert.equal(decideDeposit(input({ txStatus: "pending", firstSeenAt: late })).match, "LATE");
  assert.equal(decideDeposit(input({ request: { status: "EXPIRED" } })).match, "LATE");
  assert.equal(decideDeposit(input({ request: { status: "CANCELLED" } })).match, "LATE");
  assert.equal(decideDeposit(input({ request: { status: "NEW" } })).match, "LATE");
});

test("matching: repeat of the same transaction is idempotent", () => {
  assert.deepEqual(decideDeposit(input({ previousMatch: "MATCHED", request: { status: "PAYMENT_CHECK", paymentConfirmedAt: onTime } })), { match: "MATCHED", confirmPayment: false });
});

test("matching: extra payment after confirmation → OVERPAID", () => {
  assert.equal(decideDeposit(input({ request: { status: "IN_PROGRESS", paymentConfirmedAt: onTime } })).match, "OVERPAID");
  assert.equal(decideDeposit(input({ request: { status: "PAYMENT_CHECK", paymentConfirmedAt: onTime } })).match, "OVERPAID");
});

test("matching: manager confirmed while tx was pending → same payment", () => {
  assert.equal(decideDeposit(input({ previousMatch: "PENDING", request: { status: "IN_PROGRESS", paymentConfirmedAt: onTime } })).match, "MATCHED");
  assert.equal(decideDeposit(input({ txStatus: "pending", previousMatch: "PENDING", request: { status: "IN_PROGRESS", paymentConfirmedAt: onTime } })).match, "PENDING");
});

test("matching: client pressed «I paid» before the processing confirmed", () => {
  assert.deepEqual(decideDeposit(input({ request: { status: "PAYMENT_CHECK" } })), { match: "MATCHED", confirmPayment: true });
});

test("matching: inspection and unknown address", () => {
  assert.equal(decideDeposit(input({ txStatus: "inspection" })).match, "INSPECTION");
  assert.equal(decideDeposit(input({ request: null })).match, "UNKNOWN_ADDRESS");
});

/* ───────────── Mock ───────────── */

test("mock: generated address and simulated transaction are visible to the client", async () => {
  const client = new MockWestWalletClient();
  const address = await client.generateAddress({ currency: "USDTTRC", label: "wwtest" });
  assert.match(address.address, /^T[1-9A-HJ-NP-Za-km-z]{33}$/);
  const pending = simulateMockIncoming({ address: address.address, label: "wwtest", currency: "USDTTRC", amount: "10", status: "pending" });
  assert.equal((await client.getTransaction({ label: "wwtest" }))?.status, "pending");
  simulateMockIncoming({ id: pending.id, address: address.address, label: "wwtest", currency: "USDTTRC", amount: "10", status: "completed" });
  const tx = await client.getTransaction({ id: pending.id });
  assert.equal(tx?.status, "completed");
  assert.equal(tx?.txHash, pending.txHash);
  assert.ok((await client.listTransactions({ type: "receive" })).some((item) => item.id === pending.id));
});
