import { sanitizeFeedParams } from "@/lib/rates/feed-params";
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

const optionalAmount = z
  .number()
  .finite()
  .min(0, "Сумма не может быть отрицательной")
  .max(1e15, "Слишком большое значение")
  .nullable();

const exchangeCodeField = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9_-]{2,32}$/, "Код: латиница, цифры, _ или -, от 2 до 32 символов")
  .nullable();

const rateTickerField = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9]{2,12}$/, "Тикер курса: латиница и цифры, 2–12 символов")
  .nullable();

const networkField = z
  .string()
  .trim()
  .toUpperCase()
  .regex(/^[A-Z0-9-]{2,16}$/, "Сеть: латиница, цифры или -, 2–16 символов")
  .nullable();

export const currencySettingsSchema = z
  .object({
    currencyId: z.string().trim().min(1).max(64),
    rateTicker: rateTickerField,
    network: networkField,
    exchangeCode: exchangeCodeField,
    minAmount: optionalAmount,
    maxAmount: optionalAmount,
    reserve: optionalAmount,
    /** Метки фида; неизвестные значения отбрасываются, порядок нормализуется. */
    feedParams: z.array(z.string().trim().max(20)).max(10).default([]).transform((values) => sanitizeFeedParams(values)),
    isActive: z.boolean(),
  })
  .refine((v) => v.minAmount === null || v.maxAmount === null || v.minAmount <= v.maxAmount, {
    message: "Минимальная сумма не может быть больше максимальной",
    path: ["minAmount"],
  });

export type CurrencySettingsInput = z.infer<typeof currencySettingsSchema>;

export const newCurrencySchema = z.object({
  ticker: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,20}$/, "Тикер: латиница и цифры, 2–20 символов"),
  name: z.string().trim().min(2, "Укажите название").max(80),
  assetCategory: z.enum(["CRYPTO", "CASH", "PAYMENT"]),
  rateTicker: rateTickerField,
  network: networkField,
  exchangeCode: exchangeCodeField,
  /** Иконка и цвет копируются с этой валюты (например, для USDT ERC20 берём USDT TRC20). */
  copyIconFromId: z.string().trim().min(1).max(64).nullable(),
});

export const cityCodeSchema = z.object({
  cityId: z.string().trim().min(1).max(64),
  exchangeCode: exchangeCodeField,
});
