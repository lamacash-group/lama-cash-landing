"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireFounder } from "@/lib/auth/require-staff";
import { writeAudit } from "@/lib/audit/audit-service";
import { formatActionError, isRedirectError } from "@/lib/auth/action-utils";
import { payoutDecisionSchema, payoutRejectSchema } from "@/lib/validation/partner";
import type { ActionResponse } from "@/actions/admin/users";

function refreshPayouts() {
  revalidatePath("/admin/payouts");
  revalidatePath("/admin/partners");
  revalidatePath("/partner");
}

async function decidePayout(
  rawInput: unknown,
  decision: "PAID" | "REJECTED",
): Promise<ActionResponse> {
  try {
    const founder = await requireFounder();
    const parsed = (decision === "PAID" ? payoutDecisionSchema : payoutRejectSchema).safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message || "Проверьте введённые данные." };
    }
    const { payoutId, comment } = parsed.data;

    // Атомарно: решение принимается только по запросу в статусе PENDING.
    const result = await db.partnerPayout.updateMany({
      where: { id: payoutId, status: "PENDING" },
      data: {
        status: decision,
        adminComment: comment || null,
        processedById: founder.id,
        processedAt: new Date(),
      },
    });
    if (result.count === 0) {
      return { ok: false, error: "Запрос уже обработан или не найден. Обновите страницу." };
    }

    const payout = await db.partnerPayout.findUnique({
      where: { id: payoutId },
      select: { partnerId: true, amount: true },
    });

    await writeAudit({
      actorUserId: founder.id,
      action: decision === "PAID" ? "PAYOUT_PAID" : "PAYOUT_REJECTED",
      entityType: "PartnerPayout",
      entityId: payoutId,
      before: { status: "PENDING" },
      after: { status: decision, comment: comment || null },
      metadata: payout ? { partnerId: payout.partnerId, amountUsd: payout.amount.toString() } : undefined,
    });

    refreshPayouts();
    return { ok: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    if (error instanceof Error && (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN")) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: formatActionError(error, "Не удалось обработать запрос на вывод.") };
  }
}

/** Подтвердить выплату: деньги отправлены партнёру. */
export async function markPayoutPaid(rawInput: unknown) {
  return decidePayout(rawInput, "PAID");
}

/** Отклонить запрос на вывод: сумма возвращается в доступный баланс партнёра. */
export async function rejectPayout(rawInput: unknown) {
  return decidePayout(rawInput, "REJECTED");
}
