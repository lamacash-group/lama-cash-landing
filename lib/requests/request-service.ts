import "server-only";

import { db } from "@/lib/db";
import { getAttentionReasons, requiresAttention } from "@/lib/domain/policy";
import { writeAudit } from "@/lib/audit/audit-service";
import type { ExchangeRequestInput } from "@/lib/validation/exchange-request";
import { Prisma } from "@prisma/client";

export async function createExchangeRequest(input: ExchangeRequestInput, calculation: {
  getAmount: number; rateValue: number; snapshot: unknown;
}) {
  const reasons = getAttentionReasons({ phone: input.phone, email: input.email, amlStatus: "NOT_CHECKED" });
  const request = await db.exchangeRequest.create({
    data: {
      giveAmount: new Prisma.Decimal(input.giveAmount.replace(",", ".")),
      giveCurrency: input.giveCurrency,
      getAmount: new Prisma.Decimal(calculation.getAmount),
      getCurrency: input.getCurrency,
      locationCountry: input.location.country,
      locationCity: input.location.city,
      rateValue: new Prisma.Decimal(calculation.rateValue),
      rateSnapshot: calculation.snapshot as Prisma.InputJsonValue,
      rateCapturedAt: new Date((calculation.snapshot as { capturedAt: string }).capturedAt),
      telegramUsername: input.telegram,
      phone: input.phone || null,
      email: input.email || null,
      ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
      attentionReasons: reasons as unknown as Prisma.InputJsonValue,
      requiresAttention: requiresAttention(reasons),
    },
  });
  await writeAudit({ action: "REQUEST_CREATED", entityType: "ExchangeRequest", entityId: request.id, after: { status: request.status } });
  return request;
}
