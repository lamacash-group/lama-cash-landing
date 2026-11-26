import { z } from "zod";

export const commissionRuleInputSchema = z.object({
  currencyId: z.string().trim().min(1).max(64),
  side: z.enum(["GIVE", "GET"]),
  countryId: z.string().trim().min(1).max(64).nullable().optional(),
  cityId: z.string().trim().min(1).max(64).nullable().optional(),
  giveCurrencyId: z.string().trim().min(1).max(64).nullable().optional(),
  getCurrencyId: z.string().trim().min(1).max(64).nullable().optional(),
  feePercent: z.number().finite().min(0, "Комиссия не может быть отрицательной").max(100, "Комиссия не может превышать 100%").multipleOf(0.01),
});

export const commissionRuleIdSchema = z.string().trim().min(1).max(64);
export type CommissionRuleInput = z.infer<typeof commissionRuleInputSchema>;

export function makeCommissionScopeKey(input: CommissionRuleInput): string {
  return [
    input.side,
    input.currencyId,
    input.countryId ?? "*",
    input.cityId ?? "*",
    input.giveCurrencyId ?? "*",
    input.getCurrencyId ?? "*",
  ].join(":");
}

export const baseCategoriesSchema = z.object({
  CRYPTO_TO_CASH: z.number().finite().min(0).max(100).multipleOf(0.01),
  CASH_TO_CRYPTO: z.number().finite().min(0).max(100).multipleOf(0.01),
  CRYPTO_PAYMENT: z.number().finite().min(0).max(100).multipleOf(0.01),
  PAYMENT_TO_CRYPTO: z.number().finite().min(0).max(100).multipleOf(0.01),
  CRYPTO_TO_CRYPTO: z.number().finite().min(0).max(100).multipleOf(0.01),
});

export const inlineCurrencyRowSchema = z.object({
  currencyId: z.string().trim().min(1).max(64),
  countryId: z.string().trim().min(1).max(64).nullable().optional(),
  cityId: z.string().trim().min(1).max(64).nullable().optional(),
  giveFeePercent: z.number().finite().min(0).max(100).nullable().optional(),
  getFeePercent: z.number().finite().min(0).max(100).nullable().optional(),
});
