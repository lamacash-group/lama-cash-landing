import { z } from "zod";

export function normalizeTelegramUsername(value: string): string {
  return value.trim().replace(/^@+/, "@");
}

export const exchangeRequestSchema = z.object({
  giveAmount: z.string().trim().regex(/^\d+(?:[.,]\d{1,12})?$/, "Invalid amount").max(40),
  giveCurrency: z.string().trim().min(2).max(20).transform((value) => value.toUpperCase()),
  getCurrency: z.string().trim().min(2).max(20).transform((value) => value.toUpperCase()),
  location: z.object({
    country: z.string().trim().min(1).max(80),
    city: z.string().trim().min(1).max(80),
    countryId: z.string().trim().min(1).max(64).optional(),
    cityId: z.string().trim().min(1).max(64).optional(),
  }),
  telegram: z.string().trim().min(3).max(33).regex(/^@?[A-Za-z0-9_]{3,32}$/, "Invalid Telegram username").transform(normalizeTelegramUsername),
  phone: z.string().trim().regex(/^\d{6,15}$/, "Номер телефону має містити лише від 6 до 15 цифр").optional().or(z.literal("")),
  email: z.string().trim().email().max(254).optional().or(z.literal("")),
  idempotencyKey: z.string().trim().min(16).max(128).optional(),
  expectedGetAmount: z.number().finite().positive().optional(),
  expectedFeePercent: z.number().finite().min(0).max(100).optional(),
  amlOption: z.enum(["passed", "not_passed"], {
    message: "Оберіть один із варіантів попередньої AML-перевірки",
  }),
  /** Реквизиты получения. Какие из них обязательны, решает validatePayoutDetails() по категории валюты «получаю». */
  walletAddress: z.string().trim().max(128).optional(),
  walletMemo: z.string().trim().max(64).optional(),
  recipientAccount: z.string().trim().max(80).optional(),
  recipientName: z.string().trim().max(80).optional(),
  comment: z.string().trim().max(500).optional(),
  termsAccepted: z.literal(true, {
    message: "Необхідно підтвердити згоду з Правилами сервісу та Політикою KYC/AML",
  }),
});

export type ExchangeRequestInput = z.infer<typeof exchangeRequestSchema>;
