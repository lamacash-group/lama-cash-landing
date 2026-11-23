import assert from "node:assert/strict";
import test from "node:test";
import { canCompleteRequest, canManageTeam, canTransitionStatus, getAttentionReasons, getRiskColor, requiresAttention } from "@/lib/domain/policy";

test("risk color follows the configured threshold", () => {
  assert.equal(getRiskColor(25, 50), "green");
  assert.equal(getRiskColor(50, 50), "yellow");
  assert.equal(getRiskColor(50.01, 50), "red");
});

test("attention requires both missing contacts or an AML issue", () => {
  const oneContact = getAttentionReasons({ phone: "+380", email: "", walletAddress: "wallet", amlStatus: "NOT_CHECKED" });
  assert.deepEqual(oneContact, ["MISSING_EMAIL"]);
  assert.equal(requiresAttention(oneContact), false);
  const noContacts = getAttentionReasons({ phone: "", email: "", walletAddress: "wallet", amlStatus: "NOT_CHECKED" });
  assert.equal(requiresAttention(noContacts), true);
  const amlReview = getAttentionReasons({ phone: "+380", email: "a@example.com", walletAddress: "wallet", amlStatus: "REVIEW" });
  assert.equal(requiresAttention(amlReview), true);
});

test("status transitions and team permissions are restricted", () => {
  assert.equal(canTransitionStatus("NEW", "IN_PROGRESS"), true);
  assert.equal(canTransitionStatus("NEW", "COMPLETED"), false);
  assert.equal(canTransitionStatus("COMPLETED", "REJECTED"), false);
  assert.equal(canManageTeam("FOUNDER"), true);
  assert.equal(canManageTeam("MANAGER"), false);
  assert.equal(canCompleteRequest({ role: "MANAGER", riskPercent: 75, threshold: 50, hasFounderOverride: false }), false);
  assert.equal(canCompleteRequest({ role: "MANAGER", riskPercent: 75, threshold: 50, hasFounderOverride: true }), true);
});
