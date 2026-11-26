"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requirePartner } from "@/lib/auth/require-partner";
import { writeAudit } from "@/lib/audit/audit-service";
import { formatActionError, isRedirectError } from "@/lib/auth/action-utils";
import { payoutRequestSchema } from "@/lib/validation/partner";
import { getPartnerBalance, lockPartnerRow } from "@/lib/partners/partner-service";
import type { ActionResponse } from "@/actions/admin/users";

/** Запрос партнёра на вывод заработанного баланса. Одновременно допускается один ожидающий запрос. */
export async function requestPayout(rawInput: unknown): Promise<ActionResponse<{ payoutId: string }>> {
  try {
    const current = await requirePartner();
    const parsed = payoutRequestSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message || "Проверьте введённые данные." };
    }
    const input = parsed.data;
    const amount = new Prisma.Decimal(input.amount.toFixed(2));

    const payout = await db.$transaction(async (tx) => {
      await lockPartnerRow(tx, current.partnerId);

      const pendingCount = await tx.partnerPayout.count({
        where: { partnerId: current.partnerId, status: "PENDING" },
      });
      if (pendingCount > 0) {
        throw new Error("У вас уже есть запрос на вывод в обработке. Дождитесь решения по нему.");
      }

      const balance = await getPartnerBalance(current.partnerId, tx);
      if (amount.greaterThan(balance.available)) {
        throw new Error(`Сумма превышает доступный баланс (${balance.available.toFixed(2)} USD).`);
      }

      return tx.partnerPayout.create({
        data: {
          partnerId: current.partnerId,
          amount,
          payoutDetails: input.payoutDetails,
          partnerComment: input.partnerComment || null,
        },
      });
    });

    await writeAudit({
      actorUserId: current.userId,
      action: "PAYOUT_REQUESTED",
      entityType: "PartnerPayout",
      entityId: payout.id,
      after: { partnerId: current.partnerId, amountUsd: payout.amount.toString() },
    });

    revalidatePath("/partner");
    revalidatePath("/admin/payouts");
    return { ok: true, payoutId: payout.id };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    if (error instanceof Error && error.message === "UNAUTHORIZED") {
      return { ok: false, error: "UNAUTHORIZED" };
    }
    return { ok: false, error: formatActionError(error, "Не удалось создать запрос на вывод.") };
  }
}
