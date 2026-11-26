import { z } from "zod";
import { MIN_PAYOUT_USD } from "@/lib/referral/reward";

const commissionModelSchema = z.enum(["PERCENT_OF_VOLUME", "PERCENT_OF_PROFIT"], {
  message: "Выберите модель вознаграждения.",
});

const commissionPercentSchema = z.coerce
  .number({ message: "Укажите процент вознаграждения." })
  .finite()
  .min(0, "Процент не может быть меньше 0.")
  .max(100, "Процент не может быть больше 100.");

/** Реф-код совпадает с правилами normalizeRefCode: a-z, 0-9, _ и -, 2–40 символов. */
export const partnerCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_-]{2,40}$/, "Код: 2–40 символов, только латиница, цифры, «-» и «_».");

export const partnerAccountSchema = z.object({
  email: z.string().trim().toLowerCase().email("Некорректный email.").max(254),
  password: z.string().min(12, "Пароль должен быть не короче 12 символов.").max(128),
});

export const createPartnerSchema = partnerAccountSchema.extend({
  name: z.string().trim().min(1, "Укажите название партнёра.").max(120),
  code: partnerCodeSchema,
  commissionModel: commissionModelSchema,
  commissionPercent: commissionPercentSchema,
});

export const updatePartnerSchema = z.object({
  name: z.string().trim().min(1, "Укажите название партнёра.").max(120),
  commissionModel: commissionModelSchema,
  commissionPercent: commissionPercentSchema,
});

export const payoutRequestSchema = z.object({
  amount: z.coerce
    .number({ message: "Укажите сумму." })
    .finite()
    .min(MIN_PAYOUT_USD, `Минимальная сумма вывода — ${MIN_PAYOUT_USD} USD.`)
    .max(1_000_000_000),
  payoutDetails: z
    .string()
    .trim()
    .min(5, "Укажите реквизиты для выплаты (кошелёк и сеть).")
    .max(500),
  partnerComment: z.string().trim().max(1000).optional().or(z.literal("")),
});

export const payoutDecisionSchema = z.object({
  payoutId: z.string().trim().min(1).max(64),
  comment: z.string().trim().max(1000).optional().or(z.literal("")),
});

export const payoutRejectSchema = z.object({
  payoutId: z.string().trim().min(1).max(64),
  comment: z.string().trim().min(3, "Укажите причину отклонения (от 3 символов).").max(1000),
});
