"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireFounder } from "@/lib/auth/require-staff";
import { hashPassword } from "@/lib/auth/password";
import { writeAudit } from "@/lib/audit/audit-service";
import { formatActionError, isRedirectError } from "@/lib/auth/action-utils";
import { requestIdSchema } from "@/lib/validation/admin";
import { createPartnerSchema, partnerAccountSchema, updatePartnerSchema } from "@/lib/validation/partner";
import type { ActionResponse } from "@/actions/admin/users";

function authErrorResponse(error: unknown): { ok: false; error: string } | null {
  if (error instanceof Error && (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN")) {
    return { ok: false, error: error.message };
  }
  return null;
}

function refreshPartners() {
  revalidatePath("/admin/partners");
  revalidatePath("/partner");
}

/** Создаёт партнёра вместе с учётной записью для входа в ЛК (/partner). */
export async function createPartner(rawInput: unknown): Promise<ActionResponse<{ partnerId: string }>> {
  try {
    const founder = await requireFounder();
    const parsed = createPartnerSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message || "Проверьте правильность заполнения полей." };
    }
    const input = parsed.data;

    const [existingUser, existingPartner] = await Promise.all([
      db.user.findUnique({ where: { email: input.email }, select: { id: true } }),
      db.partner.findUnique({ where: { code: input.code }, select: { id: true } }),
    ]);
    if (existingUser) return { ok: false, error: "Пользователь с таким email уже существует." };
    if (existingPartner) {
      return {
        ok: false,
        error: "Партнёр с таким кодом уже существует. Если у него нет доступа в ЛК — нажмите «Выдать доступ» в таблице.",
      };
    }

    const passwordHash = await hashPassword(input.password);
    const partner = await db.$transaction(async (tx) => {
      const user = await tx.user.create({
        data: { name: input.name, email: input.email, passwordHash, role: "PARTNER" },
      });
      return tx.partner.create({
        data: {
          name: input.name,
          code: input.code,
          commissionModel: input.commissionModel,
          commissionPercent: new Prisma.Decimal(input.commissionPercent.toFixed(2)),
          userId: user.id,
        },
      });
    });

    await writeAudit({
      actorUserId: founder.id,
      action: "PARTNER_CREATED",
      entityType: "Partner",
      entityId: partner.id,
      after: {
        code: partner.code,
        email: input.email,
        commissionModel: partner.commissionModel,
        commissionPercent: partner.commissionPercent.toString(),
      },
    });

    refreshPartners();
    return { ok: true, partnerId: partner.id };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    const authError = authErrorResponse(error);
    if (authError) return authError;
    return { ok: false, error: formatActionError(error, "Не удалось создать партнёра.") };
  }
}

/** Выдаёт доступ в ЛК существующему партнёру без учётной записи (например, засиженному Obmify). */
export async function createPartnerAccess(rawPartnerId: string, rawInput: unknown): Promise<ActionResponse> {
  try {
    const founder = await requireFounder();
    const parsedId = requestIdSchema.safeParse(rawPartnerId);
    if (!parsedId.success) return { ok: false, error: "Некорректный идентификатор партнёра." };
    const parsed = partnerAccountSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message || "Проверьте email и пароль." };
    }
    const { email, password } = parsed.data;

    const partner = await db.partner.findUnique({ where: { id: parsedId.data }, select: { id: true, name: true, userId: true } });
    if (!partner) return { ok: false, error: "Партнёр не найден." };
    if (partner.userId) return { ok: false, error: "У партнёра уже есть доступ в ЛК." };

    const existingUser = await db.user.findUnique({ where: { email }, select: { id: true } });
    if (existingUser) return { ok: false, error: "Пользователь с таким email уже существует." };

    const passwordHash = await hashPassword(password);
    await db.$transaction(async (tx) => {
      const user = await tx.user.create({ data: { name: partner.name, email, passwordHash, role: "PARTNER" } });
      const linked = await tx.partner.updateMany({ where: { id: partner.id, userId: null }, data: { userId: user.id } });
      if (linked.count === 0) throw new Error("У партнёра уже есть доступ в ЛК.");
    });

    await writeAudit({
      actorUserId: founder.id,
      action: "PARTNER_ACCESS_CREATED",
      entityType: "Partner",
      entityId: partner.id,
      after: { email },
    });

    refreshPartners();
    return { ok: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    const authError = authErrorResponse(error);
    if (authError) return authError;
    return { ok: false, error: formatActionError(error, "Не удалось выдать доступ.") };
  }
}

/**
 * Меняет название и условия вознаграждения. Реф-код не меняется — ссылки уже розданы.
 * Новые условия применяются только к новым заявкам: у существующих % зафиксирован при создании.
 */
export async function updatePartner(rawPartnerId: string, rawInput: unknown): Promise<ActionResponse> {
  try {
    const founder = await requireFounder();
    const parsedId = requestIdSchema.safeParse(rawPartnerId);
    if (!parsedId.success) return { ok: false, error: "Некорректный идентификатор партнёра." };
    const parsed = updatePartnerSchema.safeParse(rawInput);
    if (!parsed.success) {
      return { ok: false, error: parsed.error.issues[0]?.message || "Проверьте правильность заполнения полей." };
    }
    const input = parsed.data;

    const before = await db.partner.findUnique({ where: { id: parsedId.data } });
    if (!before) return { ok: false, error: "Партнёр не найден." };

    const updated = await db.partner.update({
      where: { id: before.id },
      data: {
        name: input.name,
        commissionModel: input.commissionModel,
        commissionPercent: new Prisma.Decimal(input.commissionPercent.toFixed(2)),
      },
    });

    await writeAudit({
      actorUserId: founder.id,
      action: "PARTNER_UPDATED",
      entityType: "Partner",
      entityId: updated.id,
      before: {
        name: before.name,
        commissionModel: before.commissionModel,
        commissionPercent: before.commissionPercent.toString(),
      },
      after: {
        name: updated.name,
        commissionModel: updated.commissionModel,
        commissionPercent: updated.commissionPercent.toString(),
      },
    });

    refreshPartners();
    return { ok: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    const authError = authErrorResponse(error);
    if (authError) return authError;
    return { ok: false, error: formatActionError(error, "Не удалось обновить партнёра.") };
  }
}

/**
 * Блокировка/активация партнёра. Блокировка отключает реф-ссылку (клики и заявки
 * перестают привязываться) и мгновенно разлогинивает его из ЛК через sessionVersion.
 */
export async function togglePartnerActive(rawPartnerId: string): Promise<ActionResponse<{ isActive: boolean }>> {
  try {
    const founder = await requireFounder();
    const parsedId = requestIdSchema.safeParse(rawPartnerId);
    if (!parsedId.success) return { ok: false, error: "Некорректный идентификатор партнёра." };

    const partner = await db.partner.findUnique({ where: { id: parsedId.data }, select: { id: true, isActive: true, userId: true } });
    if (!partner) return { ok: false, error: "Партнёр не найден." };
    const nextActive = !partner.isActive;

    await db.$transaction(async (tx) => {
      await tx.partner.update({ where: { id: partner.id }, data: { isActive: nextActive } });
      if (partner.userId) {
        await tx.user.update({
          where: { id: partner.userId },
          data: {
            isActive: nextActive,
            blockedAt: nextActive ? null : new Date(),
            sessionVersion: { increment: 1 },
          },
        });
      }
    });

    await writeAudit({
      actorUserId: founder.id,
      action: nextActive ? "PARTNER_ACTIVATED" : "PARTNER_BLOCKED",
      entityType: "Partner",
      entityId: partner.id,
      before: { isActive: partner.isActive },
      after: { isActive: nextActive },
    });

    refreshPartners();
    return { ok: true, isActive: nextActive };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    const authError = authErrorResponse(error);
    if (authError) return authError;
    return { ok: false, error: formatActionError(error, "Не удалось изменить статус партнёра.") };
  }
}
