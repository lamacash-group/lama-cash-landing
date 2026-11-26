import assert from "node:assert/strict";
import test from "node:test";
import { normalizeRefCode, getReferralCookieMaxAgeSeconds } from "@/lib/referral/referral";
import { calculatePartnerReward } from "@/lib/referral/reward";

test("normalizeRefCode correctly handles various inputs", () => {
  // Valid codes
  assert.equal(normalizeRefCode("obmify"), "obmify");
  assert.equal(normalizeRefCode("OBMIFY"), "obmify");
  assert.equal(normalizeRefCode("  obmify  "), "obmify");
  assert.equal(normalizeRefCode("partner_123"), "partner_123");
  assert.equal(normalizeRefCode("partner-ref"), "partner-ref");
  assert.equal(normalizeRefCode("ab"), "ab");
  assert.equal(normalizeRefCode("a".repeat(40)), "a".repeat(40));

  // Invalid codes (too short, too long, special characters, XSS)
  assert.equal(normalizeRefCode(""), null);
  assert.equal(normalizeRefCode(null), null);
  assert.equal(normalizeRefCode(undefined), null);
  assert.equal(normalizeRefCode("a"), null); // length < 2
  assert.equal(normalizeRefCode("a".repeat(41)), null); // length > 40
  assert.equal(normalizeRefCode("<script>alert(1)</script>"), null);
  assert.equal(normalizeRefCode("partner!"), null);
  assert.equal(normalizeRefCode("partner.code"), null);
  assert.equal(normalizeRefCode("part ner"), null);
  assert.equal(normalizeRefCode("partner/123"), null);
});

test("getReferralCookieMaxAgeSeconds returns expected values", () => {
  const origEnv = process.env.REFERRAL_COOKIE_TTL_DAYS;
  try {
    delete process.env.REFERRAL_COOKIE_TTL_DAYS;
    // Default 45 days: 45 * 24 * 60 * 60 = 3888000
    assert.equal(getReferralCookieMaxAgeSeconds(), 3888000);

    // Invalid values fallback to 45 days
    process.env.REFERRAL_COOKIE_TTL_DAYS = "invalid";
    assert.equal(getReferralCookieMaxAgeSeconds(), 3888000);

    // Values less than 30 days fallback to 45 days
    process.env.REFERRAL_COOKIE_TTL_DAYS = "10";
    assert.equal(getReferralCookieMaxAgeSeconds(), 3888000);

    // Custom valid value
    process.env.REFERRAL_COOKIE_TTL_DAYS = "60";
    assert.equal(getReferralCookieMaxAgeSeconds(), 60 * 24 * 60 * 60);

    process.env.REFERRAL_COOKIE_TTL_DAYS = "30";
    assert.equal(getReferralCookieMaxAgeSeconds(), 30 * 24 * 60 * 60);
  } finally {
    if (origEnv !== undefined) {
      process.env.REFERRAL_COOKIE_TTL_DAYS = origEnv;
    } else {
      delete process.env.REFERRAL_COOKIE_TTL_DAYS;
    }
  }
});

test("calculatePartnerReward correctly calculates rewards", () => {
  // PERCENT_OF_VOLUME
  // 1000 giveAmount * 25% = 250
  assert.equal(
    calculatePartnerReward({
      model: "PERCENT_OF_VOLUME",
      commissionPercent: 25,
      giveAmount: 1000,
      feeAmount: 20,
    }),
    250
  );

  // PERCENT_OF_VOLUME with 0.5% commission
  assert.equal(
    calculatePartnerReward({
      model: "PERCENT_OF_VOLUME",
      commissionPercent: 0.5,
      giveAmount: 5000,
      feeAmount: 50,
    }),
    25
  );

  // PERCENT_OF_PROFIT
  // feeAmount = 50, commissionPercent = 25% -> 12.5
  assert.equal(
    calculatePartnerReward({
      model: "PERCENT_OF_PROFIT",
      commissionPercent: 25,
      giveAmount: 5000,
      feeAmount: 50,
    }),
    12.5
  );

  // PERCENT_OF_PROFIT with zero / negative fee
  assert.equal(
    calculatePartnerReward({
      model: "PERCENT_OF_PROFIT",
      commissionPercent: 25,
      giveAmount: 5000,
      feeAmount: 0,
    }),
    0
  );

  assert.equal(
    calculatePartnerReward({
      model: "PERCENT_OF_PROFIT",
      commissionPercent: 25,
      giveAmount: 5000,
      feeAmount: -10,
    }),
    0
  );

  // 0% commission percent
  assert.equal(
    calculatePartnerReward({
      model: "PERCENT_OF_PROFIT",
      commissionPercent: 0,
      giveAmount: 1000,
      feeAmount: 100,
    }),
    0
  );

  // Decimal precision rounding to 8 decimal places
  assert.equal(
    calculatePartnerReward({
      model: "PERCENT_OF_PROFIT",
      commissionPercent: 33.33333333,
      giveAmount: 100,
      feeAmount: 1,
    }),
    0.33333333
  );
});

test("removeRefParamFromSearch cleans ref param while preserving others", async () => {
  const { removeRefParamFromSearch } = await import("@/lib/referral/referral");

  // Only ref
  assert.equal(removeRefParamFromSearch("?ref=obmify"), "");
  assert.equal(removeRefParamFromSearch("ref=obmify"), "");

  // Ref with other params (currencies, amounts, etc.)
  assert.equal(
    removeRefParamFromSearch("?ref=obmify&from=USDT&to=USD"),
    "?from=USDT&to=USD"
  );
  assert.equal(
    removeRefParamFromSearch("?from=BTC&ref=obmify&to=UAH&city=kyiv"),
    "?from=BTC&to=UAH&city=kyiv"
  );
  assert.equal(
    removeRefParamFromSearch("?from=ETH&to=USDT&ref=partner_123"),
    "?from=ETH&to=USDT"
  );

  // URLSearchParams instance
  const params = new URLSearchParams("give=USDT&get=USD&ref=obmify&amount=1000");
  assert.equal(
    removeRefParamFromSearch(params),
    "?give=USDT&get=USD&amount=1000"
  );

  // No ref
  assert.equal(removeRefParamFromSearch("?from=USDT&to=USD"), "?from=USDT&to=USD");
  assert.equal(removeRefParamFromSearch(""), "");
});
