import { z } from "zod";

export const simulatePaymentSchema = z.object({
  requestId: z.string().trim().min(1).max(64),
  amount: z
    .string()
    .trim()
    .transform((value) => value.replace(",", "."))
    .refine((value) => /^\d{1,18}(\.\d{1,12})?$/.test(value) && Number(value) > 0, "Сумма: положительное число"),
  status: z.enum(["pending", "completed", "inspection"]),
  /** Продолжить существующую mock-транзакцию (pending → completed). */
  externalId: z.string().trim().regex(/^\d{1,18}$/).nullable().optional(),
});

export const reviewDepositTransactionSchema = z.object({
  id: z.string().trim().min(1).max(64),
  note: z.string().trim().max(500).nullable().transform((value) => value || null),
});

export const requestIdSchema = z.string().trim().min(1).max(64);
