import { z } from "zod";
import { luhnValid, normalizeAccount } from "@/lib/requests/payout-details";

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Не длиннее ${max} символов`)
    .nullable()
    .optional()
    .transform((value) => value || null);

/** Реквизиты приёма фиата: номер карты, IBAN, email или @tag. Номер карты проверяется по Луну. */
export const paymentRequisiteSchema = z.object({
  currencyId: z.string().trim().min(1, "Выберите валюту").max(64),
  account: z
    .string()
    .transform(normalizeAccount)
    .pipe(z.string().min(3, "Укажите карту, IBAN, email или @tag").max(128, "Слишком длинные реквизиты"))
    .refine((value) => !/^\d{13,19}$/.test(value) || luhnValid(value), "Номер карты с ошибкой (не проходит проверку)"),
  holderName: optionalText(80),
  instructions: optionalText(500),
  label: optionalText(80),
});

export type PaymentRequisiteInput = z.infer<typeof paymentRequisiteSchema>;

export const paymentRequisiteIdSchema = z.string().trim().min(1).max(64);
