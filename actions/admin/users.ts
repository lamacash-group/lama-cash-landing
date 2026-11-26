"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireFounder } from "@/lib/auth/require-staff";
import { hashPassword } from "@/lib/auth/password";
import { writeAudit } from "@/lib/audit/audit-service";
import { createUserSchema, requestIdSchema } from "@/lib/validation/admin";
import { isRedirectError } from "@/lib/auth/action-utils";

export type ActionResponse<T = Record<string, unknown>> =
  | ({ ok: true } & T)
  | { ok: false; error: string; code?: string };

export async function createManager(rawInput: unknown): Promise<ActionResponse<{ userId: string }>> {
  try {
    const founder = await requireFounder();

    const parsed = createUserSchema.safeParse(rawInput);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      return { ok: false, error: issue?.message || "Проверьте правильность заполнения полей." };
    }

    const { name, password } = parsed.data;
    const email = parsed.data.email.trim().toLowerCase();

    // Check for existing user before attempting create
    const existingUser = await db.user.findUnique({
      where: { email },
      select: { id: true, isActive: true },
    });

    if (existingUser) {
      if (existingUser.isActive) {
        return { ok: false, error: "Сотрудник с таким email уже существует." };
      }
      return {
        ok: false,
        error: "Сотрудник с таким email уже есть в списке (заблокирован). Нажмите «Активировать» в таблице ниже.",
      };
    }

    const user = await db.user.create({
      data: {
        name,
        email,
        passwordHash: await hashPassword(password),
        role: "MANAGER",
      },
    });

    await writeAudit({
      actorUserId: founder.id,
      action: "MANAGER_CREATED",
      entityType: "User",
      entityId: user.id,
      after: { email: user.email, role: user.role },
    });

    revalidatePath("/admin/team");
    return { ok: true, userId: user.id };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    if (error instanceof Error && (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN")) {
      return { ok: false, error: error.message };
    }
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false, error: "Сотрудник с таким email уже существует." };
    }
    return { ok: false, error: "Не удалось создать сотрудника. Попробуйте позже." };
  }
}

export async function toggleUserActive(rawId: string): Promise<ActionResponse<{ isActive: boolean }>> {
  try {
    const founder = await requireFounder();

    const parsedId = requestIdSchema.safeParse(rawId);
    if (!parsedId.success) {
      return { ok: false, error: "Некорректный идентификатор пользователя." };
    }
    const id = parsedId.data;

    if (id === founder.id) {
      return { ok: false, error: "Нельзя заблокировать самого себя." };
    }

    const targetUser = await db.user.findUnique({
      where: { id },
      select: { id: true, role: true, isActive: true },
    });

    if (!targetUser) {
      return { ok: false, error: "Пользователь не найден." };
    }

    if (targetUser.role === "PARTNER") {
      return { ok: false, error: "Партнёры управляются в разделе «Партнёры»." };
    }

    // Protection: do not allow deactivating the last active founder
    if (targetUser.role === "FOUNDER" && targetUser.isActive) {
      const activeFoundersCount = await db.user.count({
        where: { role: "FOUNDER", isActive: true },
      });
      if (activeFoundersCount <= 1) {
        return { ok: false, error: "Нельзя заблокировать единственного активного учредителя." };
      }
    }

    const updated = await db.user.update({
      where: { id },
      data: {
        isActive: !targetUser.isActive,
        blockedAt: targetUser.isActive ? new Date() : null,
        sessionVersion: { increment: 1 },
      },
    });

    await writeAudit({
      actorUserId: founder.id,
      action: updated.isActive ? "USER_ACTIVATED" : "USER_BLOCKED",
      entityType: "User",
      entityId: id,
      before: { isActive: targetUser.isActive },
      after: { isActive: updated.isActive },
    });

    revalidatePath("/admin/team");
    return { ok: true, isActive: updated.isActive };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    if (error instanceof Error && (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN")) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: "Не удалось изменить статус пользователя." };
  }
}
