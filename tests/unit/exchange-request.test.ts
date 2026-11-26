import assert from "node:assert/strict";
import test from "node:test";
import { exchangeRequestSchema } from "@/lib/validation/exchange-request";

test("exchangeRequestSchema accepts valid submission with amlOption, termsAccepted and numeric phone", () => {
  const validData = {
    giveAmount: "1000",
    giveCurrency: "USDT",
    getCurrency: "USD",
    location: {
      country: "Україна",
      city: "Київ",
    },
    telegram: "@crypto_user",
    phone: "380931234567",
    email: "user@example.com",
    amlOption: "passed",
    termsAccepted: true,
  };

  const parsed = exchangeRequestSchema.parse(validData);
  assert.equal(parsed.amlOption, "passed");
  assert.equal(parsed.termsAccepted, true);
  assert.equal(parsed.phone, "380931234567");
  assert.equal(parsed.telegram, "@crypto_user");
});

test("exchangeRequestSchema rejects missing or invalid amlOption", () => {
  const invalidAml = {
    giveAmount: "1000",
    giveCurrency: "USDT",
    getCurrency: "USD",
    location: { country: "Україна", city: "Київ" },
    telegram: "@crypto_user",
    termsAccepted: true,
  };

  assert.throws(() => exchangeRequestSchema.parse(invalidAml));

  const wrongOption = {
    ...invalidAml,
    amlOption: "invalid_option",
  };
  assert.throws(() => exchangeRequestSchema.parse(wrongOption));
});

test("exchangeRequestSchema rejects unaccepted terms", () => {
  const unacceptedTerms = {
    giveAmount: "1000",
    giveCurrency: "USDT",
    getCurrency: "USD",
    location: { country: "Україна", city: "Київ" },
    telegram: "@crypto_user",
    amlOption: "not_passed",
    termsAccepted: false,
  };

  assert.throws(() => exchangeRequestSchema.parse(unacceptedTerms));
});

test("exchangeRequestSchema rejects non-digit phone numbers", () => {
  const base = {
    giveAmount: "1000",
    giveCurrency: "USDT",
    getCurrency: "USD",
    location: { country: "Україна", city: "Київ" },
    telegram: "@crypto_user",
    amlOption: "passed",
    termsAccepted: true,
  };

  // Letters
  assert.throws(() => exchangeRequestSchema.parse({ ...base, phone: "38093abc456" }));
  // With plus / spaces
  assert.throws(() => exchangeRequestSchema.parse({ ...base, phone: "+380 93 123 45 67" }));
  // Too short (<6)
  assert.throws(() => exchangeRequestSchema.parse({ ...base, phone: "12345" }));
  // Empty phone is allowed (optional)
  const emptyPhone = exchangeRequestSchema.parse({ ...base, phone: "" });
  assert.equal(emptyPhone.phone, "");
});
