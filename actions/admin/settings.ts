"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireFounder } from "@/lib/auth/require-staff";
import { writeAudit } from "@/lib/audit/audit-service";
import { thresholdSchema } from "@/lib/validation/admin";

export async function updateRiskThreshold(rawValue: number) {
  const staff = await requireFounder();
  const value = thresholdSchema.parse(rawValue);
  const current = await db.systemSetting.findUnique({ where: { key: "risk_threshold_percent" } });
  await db.systemSetting.upsert({
    where: { key: "risk_threshold_percent" },
    update: { value, updatedById: staff.id },
    create: { key: "risk_threshold_percent", value, updatedById: staff.id },
  });
  await writeAudit({ actorUserId: staff.id, action: "RISK_THRESHOLD_UPDATED", entityType: "SystemSetting", entityId: "risk_threshold_percent", before: current?.value, after: value });
  revalidatePath("/admin");
  revalidatePath("/admin/settings");
  return { ok: true, value };
}
