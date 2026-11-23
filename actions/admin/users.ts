"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireFounder } from "@/lib/auth/require-staff";
import { hashPassword } from "@/lib/auth/password";
import { writeAudit } from "@/lib/audit/audit-service";
import { createUserSchema, requestIdSchema } from "@/lib/validation/admin";

export async function createManager(rawInput: unknown) {
  const founder = await requireFounder();
  const input = createUserSchema.parse(rawInput);
  const email = input.email.toLowerCase();
  const user = await db.user.create({ data: { name: input.name, email, passwordHash: await hashPassword(input.password), role: "MANAGER" } });
  await writeAudit({ actorUserId: founder.id, action: "MANAGER_CREATED", entityType: "User", entityId: user.id, after: { email: user.email, role: user.role } });
  revalidatePath("/admin/team");
  return { ok: true, userId: user.id };
}

export async function toggleUserActive(rawId: string) {
  const founder = await requireFounder();
  const id = requestIdSchema.parse(rawId);
  const user = await db.user.findUnique({ where: { id } });
  if (!user) throw new Error("USER_NOT_FOUND");
  if (user.id === founder.id) throw new Error("CANNOT_TOGGLE_CURRENT_FOUNDER");
  const updated = await db.user.update({ where: { id }, data: { isActive: !user.isActive, blockedAt: user.isActive ? new Date() : null, sessionVersion: { increment: 1 } } });
  await writeAudit({ actorUserId: founder.id, action: updated.isActive ? "USER_ACTIVATED" : "USER_BLOCKED", entityType: "User", entityId: id, before: { isActive: user.isActive }, after: { isActive: updated.isActive } });
  revalidatePath("/admin/team");
  return { ok: true, isActive: updated.isActive };
}
