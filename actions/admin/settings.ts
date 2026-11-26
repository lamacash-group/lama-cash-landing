"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireFounder } from "@/lib/auth/require-staff";
import { writeAudit } from "@/lib/audit/audit-service";
import { thresholdSchema } from "@/lib/validation/admin";
import { isRedirectError } from "@/lib/auth/action-utils";

export async function updateRiskThreshold(rawValue: number) {
  try {
    const staff = await requireFounder();
    const parsed = thresholdSchema.safeParse(rawValue);
    if (!parsed.success) {
      throw new Error("Порог риска должен быть числом от 0 до 100.");
    }
    const value = parsed.data;

    const current = await db.systemSetting.findUnique({ where: { key: "risk_threshold_percent" } });
    await db.systemSetting.upsert({
      where: { key: "risk_threshold_percent" },
      update: { value, updatedById: staff.id },
      create: { key: "risk_threshold_percent", value, updatedById: staff.id },
    });

    await writeAudit({
      actorUserId: staff.id,
      action: "RISK_THRESHOLD_UPDATED",
      entityType: "SystemSetting",
      entityId: "risk_threshold_percent",
      before: current?.value,
      after: value,
    });

    revalidatePath("/admin");
    revalidatePath("/admin/settings");
    return { ok: true, value };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    if (error instanceof Error) {
      if (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN") {
        throw error;
      }
      throw new Error(error.message);
    }
    throw new Error("Не удалось обновить порог риска.");
  }
}
