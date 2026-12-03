import test from "node:test";
import assert from "node:assert/strict";
import {
  canClientCancel,
  canClientMarkPaid,
  chainNeedsMemo,
  chainOf,
  initialOrderStatus,
  isManualOrder,
  isOverdue,
  normalizePaymentReference,
  orderExpiresAt,
  orderProgress,
  ORDER_TTL_MINUTES,
} from "@/lib/requests/order-flow";
import {
  isValidAddress,
  luhnValid,
  maskAccount,
  normalizeAccount,
  validatePayoutDetails,
} from "@/lib/requests/payout-details";
import { directionFeedParams, sanitizeFeedParams } from "@/lib/rates/feed-params";
import { canTransitionStatus, isFinalStatus } from "@/lib/domain/policy";

const TRON = "TQWJEnuPAxmP8eyuRcMc2mNUdxX7p3cq42";
const EVM = "0x52908400098527886E0F7030069857D2E4169EE7";

test("initial status: awaiting payment only when an address or fiat requisites were issued", () => {
  assert.equal(initialOrderStatus("CRYPTO", true), "AWAITING_PAYMENT");
  assert.equal(initialOrderStatus("CRYPTO", false), "NEW");
  assert.equal(initialOrderStatus("PAYMENT", true), "AWAITING_PAYMENT");
  assert.equal(initialOrderStatus("PAYMENT", false), "NEW");
  assert.equal(initialOrderStatus("CASH", true), "NEW");
  assert.equal(initialOrderStatus("CASH", false), "NEW");
});

test("payment reference: TXID for crypto, free text for fiat", () => {
  assert.equal(normalizePaymentReference("CRYPTO", ""), null);
  assert.equal(normalizePaymentReference("CRYPTO", " 0xabc123def4567890abcdef12 "), "0xabc123def4567890abcdef12");
  assert.equal(normalizePaymentReference("CRYPTO", "Ivan Petrenko"), undefined);
  assert.equal(normalizePaymentReference("PAYMENT", "  Іван   Петренко "), "Іван Петренко");
  assert.equal(normalizePaymentReference("PAYMENT", "Wise #P-12345, ref 1010"), "Wise #P-12345, ref 1010");
  assert.equal(normalizePaymentReference("PAYMENT", "<script>"), undefined);
  assert.equal(normalizePaymentReference("PAYMENT", "x".repeat(141)), undefined);
});

test("manual order: neither deposit address nor fiat requisites were issued", () => {
  assert.equal(isManualOrder({ deposit: null, requisite: null }), true);
  assert.equal(isManualOrder({ deposit: { address: "T…" }, requisite: null }), false);
  assert.equal(isManualOrder({ deposit: null, requisite: { account: "@wise" } }), false);
});

test("rate lock lasts 30 minutes; overdue only while awaiting payment", () => {
  const created = new Date("2026-11-28T10:00:00Z");
  const expires = orderExpiresAt(created);
  assert.equal(ORDER_TTL_MINUTES, 30);
  assert.equal(expires.toISOString(), "2026-11-28T10:30:00.000Z");
  assert.equal(isOverdue("AWAITING_PAYMENT", expires, new Date("2026-11-28T10:29:59Z")), false);
  assert.equal(isOverdue("AWAITING_PAYMENT", expires, new Date("2026-11-28T10:30:00Z")), true);
  assert.equal(isOverdue("PAYMENT_CHECK", expires, new Date("2026-11-28T11:00:00Z")), false);
});

test("client actions: pay only before expiry, cancel only before reporting payment", () => {
  const future = new Date(Date.now() + 60_000);
  const past = new Date(Date.now() - 60_000);
  assert.equal(canClientMarkPaid("AWAITING_PAYMENT", future), true);
  assert.equal(canClientMarkPaid("AWAITING_PAYMENT", past), false);
  assert.equal(canClientMarkPaid("NEW", future), false);
  assert.equal(canClientCancel("NEW"), true);
  assert.equal(canClientCancel("AWAITING_PAYMENT"), true);
  assert.equal(canClientCancel("PAYMENT_CHECK"), false);
  assert.equal(canClientCancel("IN_PROGRESS"), false);
});

test("stepper: current step per status, closed and rejected-after-payment", () => {
  assert.deepEqual(orderProgress("AWAITING_PAYMENT"), { current: 1, closed: false, done: false });
  assert.deepEqual(orderProgress("PAYMENT_CHECK"), { current: 2, closed: false, done: false });
  assert.deepEqual(orderProgress("IN_PROGRESS"), { current: 3, closed: false, done: false });
  assert.deepEqual(orderProgress("COMPLETED"), { current: 4, closed: false, done: true });
  assert.deepEqual(orderProgress("EXPIRED"), { current: 1, closed: true, done: false });
  assert.equal(orderProgress("REJECTED", { clientPaidAt: new Date() }).current, 2);
  assert.equal(orderProgress("REJECTED", { paymentConfirmedAt: new Date() }).current, 3);
});

test("chains: token network wins, native coins map to their token network", () => {
  assert.equal(chainOf({ ticker: "USDTTRC20", network: "TRC20", rateTicker: "USDT" }), "TRC20");
  assert.equal(chainOf({ ticker: "TRX" }), "TRC20");
  assert.equal(chainOf({ ticker: "ETH" }), "ERC20");
  assert.equal(chainOf({ ticker: "BTC", network: null }), "BTC");
  assert.equal(chainNeedsMemo("TON"), true);
  assert.equal(chainNeedsMemo("TRC20"), false);
});

test("addresses are checked against the network format", () => {
  assert.equal(isValidAddress("TRC20", TRON), true);
  assert.equal(isValidAddress("TRC20", EVM), false);
  assert.equal(isValidAddress("ERC20", EVM), true);
  assert.equal(isValidAddress("BEP20", EVM), true);
  assert.equal(isValidAddress("BTC", "bc1qar0srrr7xfkvy5l643lydnw9re59gtzzwf5mdq"), true);
  assert.equal(isValidAddress("BTC", "hello"), false);
});

test("cards: Luhn, normalization and masking", () => {
  assert.equal(luhnValid("4111111111111111"), true);
  assert.equal(luhnValid("4111111111111112"), false);
  assert.equal(normalizeAccount(" 4111 1111-1111 1111 "), "4111111111111111");
  assert.equal(normalizeAccount(" user@example.com "), "user@example.com");
  assert.equal(maskAccount("4111111111111111"), "4111 •••• •••• 1111");
});

test("payout details depend on the receiving category", () => {
  const crypto = validatePayoutDetails("CRYPTO", "TRC20", { walletAddress: ` ${TRON} ` });
  assert.deepEqual(crypto, { ok: true, value: { walletAddress: TRON, walletMemo: null, recipientAccount: null, recipientName: null } });

  const wrongNetwork = validatePayoutDetails("CRYPTO", "TRC20", { walletAddress: EVM });
  assert.deepEqual(wrongNetwork, { ok: false, errors: { walletAddress: "walletInvalid" } });

  const missing = validatePayoutDetails("PAYMENT", null, {});
  assert.deepEqual(missing, { ok: false, errors: { recipientAccount: "accountRequired", recipientName: "nameRequired" } });

  const badCard = validatePayoutDetails("PAYMENT", null, { recipientAccount: "4111 1111 1111 1112", recipientName: "Іван Петренко" });
  assert.deepEqual(badCard, { ok: false, errors: { recipientAccount: "cardInvalid" } });

  const card = validatePayoutDetails("PAYMENT", null, { recipientAccount: "4111 1111 1111 1111", recipientName: "  Іван   Петренко " });
  assert.equal(card.ok && card.value.recipientAccount, "4111111111111111");
  assert.equal(card.ok && card.value.recipientName, "Іван Петренко");

  // Наличные: реквизиты не нужны, лишние поля не сохраняются
  assert.deepEqual(validatePayoutDetails("CASH", null, { walletAddress: "junk" }), {
    ok: true,
    value: { walletAddress: null, walletMemo: null, recipientAccount: null, recipientName: null },
  });
});

test("memo is accepted only for networks that use it", () => {
  assert.deepEqual(validatePayoutDetails("CRYPTO", "TRC20", { walletAddress: TRON, walletMemo: "123" }), {
    ok: false,
    errors: { walletMemo: "memoInvalid" },
  });
});

test("feed params: manual always first, side-specific params filtered", () => {
  assert.deepEqual(sanitizeFeedParams(["Delivery", "junk", "verifying", "delivery"]), ["verifying", "delivery"]);
  assert.deepEqual(directionFeedParams([], []), ["manual"]);
  // delivery у валюты «отдаю» не применяется, cardverify у валюты «получаю» тоже
  assert.deepEqual(directionFeedParams(["delivery", "cardverify"], ["cardverify", "delivery", "verifying"]), [
    "manual",
    "verifying",
    "cardverify",
    "delivery",
  ]);
  assert.deepEqual(directionFeedParams(["delivery"], ["cardverify"]), ["manual"]);
});

test("CRM transitions: late payment after expiry can still be confirmed", () => {
  assert.equal(canTransitionStatus("AWAITING_PAYMENT", "PAYMENT_CHECK"), true);
  assert.equal(canTransitionStatus("PAYMENT_CHECK", "CANCELLED"), false);
  assert.equal(canTransitionStatus("EXPIRED", "IN_PROGRESS"), true);
  assert.equal(canTransitionStatus("CANCELLED", "IN_PROGRESS"), false);
  assert.equal(isFinalStatus("CANCELLED"), true);
  assert.equal(isFinalStatus("EXPIRED"), false);
});
