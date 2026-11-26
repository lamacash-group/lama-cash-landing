import assert from "node:assert/strict";
import test from "node:test";
import { calculateRequestPartnerRewardUsd } from "@/lib/referral/reward";
import { createPartnerSchema, payoutRequestSchema, partnerCodeSchema } from "@/lib/validation/partner";

test("calculateRequestPartnerRewardUsd converts profit-based reward to USD", () => {
  // 0.01 BTC @ 95000 = 950 USD объёма; комиссия 2% = 19 USD; партнёру 25% = 4.75 USD
  assert.equal(
    calculateRequestPartnerRewardUsd({
      giveAmount: 0.01,
      partnerCommissionModel: "PERCENT_OF_PROFIT",
      partnerCommissionPercent: 25,
      rateSnapshot: { giveRateInUsd: 95000, feePercent: 2 },
    }),
    4.75,
  );
});

test("calculateRequestPartnerRewardUsd converts volume-based reward to USD", () => {
  // 10000 UAH @ 0.024 = 240 USD; 0.5% от объёма = 1.2 USD
  assert.equal(
    calculateRequestPartnerRewardUsd({
      giveAmount: 10000,
      partnerCommissionModel: "PERCENT_OF_VOLUME",
      partnerCommissionPercent: 0.5,
      rateSnapshot: { giveRateInUsd: 0.024, feePercent: 3 },
    }),
    1.2,
  );
});

test("calculateRequestPartnerRewardUsd returns 0 without partner terms or rate", () => {
  const base = { giveAmount: 1000, rateSnapshot: { giveRateInUsd: 1, feePercent: 2 } };
  assert.equal(calculateRequestPartnerRewardUsd({ ...base, partnerCommissionModel: null, partnerCommissionPercent: 25 }), 0);
  assert.equal(calculateRequestPartnerRewardUsd({ ...base, partnerCommissionModel: "PERCENT_OF_PROFIT", partnerCommissionPercent: 0 }), 0);
  assert.equal(
    calculateRequestPartnerRewardUsd({
      giveAmount: 1000,
      partnerCommissionModel: "PERCENT_OF_PROFIT",
      partnerCommissionPercent: 25,
      rateSnapshot: { feePercent: 2 },
    }),
    0,
  );
  assert.equal(
    calculateRequestPartnerRewardUsd({
      giveAmount: 1000,
      partnerCommissionModel: "PERCENT_OF_PROFIT",
      partnerCommissionPercent: 25,
      rateSnapshot: null,
    }),
    0,
  );
  // Без комиссии сервиса прибыль = 0 → вознаграждение 0
  assert.equal(
    calculateRequestPartnerRewardUsd({
      giveAmount: 1000,
      partnerCommissionModel: "PERCENT_OF_PROFIT",
      partnerCommissionPercent: 25,
      rateSnapshot: { giveRateInUsd: 1 },
    }),
    0,
  );
});

test("partnerCodeSchema matches referral cookie code rules", () => {
  assert.equal(partnerCodeSchema.parse("  Obmify "), "obmify");
  assert.equal(partnerCodeSchema.safeParse("a").success, false);
  assert.equal(partnerCodeSchema.safeParse("bad code").success, false);
  assert.equal(partnerCodeSchema.safeParse("partner.code").success, false);
});

test("createPartnerSchema validates percent bounds and password length", () => {
  const valid = {
    name: "Obmify",
    code: "obmify",
    email: "Partner@Example.com",
    password: "a-very-long-pass",
    commissionModel: "PERCENT_OF_PROFIT",
    commissionPercent: "25",
  };
  const parsed = createPartnerSchema.parse(valid);
  assert.equal(parsed.email, "partner@example.com");
  assert.equal(parsed.commissionPercent, 25);
  assert.equal(createPartnerSchema.safeParse({ ...valid, commissionPercent: "101" }).success, false);
  assert.equal(createPartnerSchema.safeParse({ ...valid, commissionPercent: "-1" }).success, false);
  assert.equal(createPartnerSchema.safeParse({ ...valid, password: "short" }).success, false);
  assert.equal(createPartnerSchema.safeParse({ ...valid, commissionModel: "OTHER" }).success, false);
});

test("payoutRequestSchema enforces minimum amount and details", () => {
  assert.equal(payoutRequestSchema.safeParse({ amount: "5", payoutDetails: "TXyz TRC20" }).success, false);
  assert.equal(payoutRequestSchema.safeParse({ amount: "50", payoutDetails: "abc" }).success, false);
  const ok = payoutRequestSchema.parse({ amount: "50.5", payoutDetails: "TXyz123 TRC20", partnerComment: "" });
  assert.equal(ok.amount, 50.5);
});
