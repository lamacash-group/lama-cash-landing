"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireFounder } from "@/lib/auth/require-staff";
import { writeAudit } from "@/lib/audit/audit-service";
import { formatActionError, isRedirectError } from "@/lib/auth/action-utils";
import { createDepositAddressSchema, depositAddressIdSchema } from "@/lib/validation/deposit-address";

/**
 * Пул адресов приёма крипты (FOUNDER). Выдачу адресов заявкам делает lib/payments/deposit-address.ts.
 */

type Result = { ok: true } | { ok: false; error: string };

function refresh() {
  revalidatePath("/admin/deposit-addresses");
}

export async function createDepositAddress(rawInput: unknown): Promise<Result> {
  try {
    const staff = await requireFounder();
    const parsed = createDepositAddressSchema.safeParse(rawInput);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Проверьте адрес." };
    const input = parsed.data;

    const created = await db.depositAddress.create({ data: input });
    await writeAudit({
      actorUserId: staff.id,
      action: "DEPOSIT_ADDRESS_CREATED",
      entityType: "DepositAddress",
      entityId: created.id,
      after: { network: created.network, address: created.address, isReusable: created.isReusable },
    });
    refresh();
    return { ok: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false, error: "Этот адрес уже есть в пуле для этой сети." };
    }
    return { ok: false, error: formatActionError(error, "Не удалось добавить адрес.") };
  }
}

export async function toggleDepositAddress(rawId: string): Promise<Result> {
  try {
    const staff = await requireFounder();
    const parsed = depositAddressIdSchema.safeParse(rawId);
    if (!parsed.success) return { ok: false, error: "Некорректный идентификатор." };

    const current = await db.depositAddress.findUnique({ where: { id: parsed.data } });
    if (!current) return { ok: false, error: "Адрес не найден." };
    const updated = await db.depositAddress.update({ where: { id: current.id }, data: { isActive: !current.isActive } });
    await writeAudit({
      actorUserId: staff.id,
      action: "DEPOSIT_ADDRESS_TOGGLED",
      entityType: "DepositAddress",
      entityId: current.id,
      before: { isActive: current.isActive },
      after: { isActive: updated.isActive },
    });
    refresh();
    return { ok: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return { ok: false, error: formatActionError(error, "Не удалось изменить адрес.") };
  }
}

/**
 * Вернуть одноразовый адрес в пул. Только вручную: поздний платёж прошлого клиента на этот адрес
 * попадёт в чужую заявку, поэтому сначала убедитесь, что по прошлой заявке денег не будет.
 */
export async function releaseDepositAddress(rawId: string): Promise<Result> {
  try {
    const staff = await requireFounder();
    const parsed = depositAddressIdSchema.safeParse(rawId);
    if (!parsed.success) return { ok: false, error: "Некорректный идентификатор." };

    const current = await db.depositAddress.findUnique({ where: { id: parsed.data } });
    if (!current) return { ok: false, error: "Адрес не найден." };
    if (current.isReusable) return { ok: false, error: "Общий адрес не закрепляется за заявкой." };

    if (current.lockedByRequestId) {
      const request = await db.exchangeRequest.findUnique({ where: { id: current.lockedByRequestId }, select: { status: true, number: true } });
      if (request && !["COMPLETED", "REJECTED", "CANCELLED", "EXPIRED"].includes(request.status)) {
        return { ok: false, error: `Заявка #${request.number} ещё открыта. Закройте её, прежде чем освобождать адрес.` };
      }
    }

    await db.depositAddress.update({ where: { id: current.id }, data: { lockedByRequestId: null, timesAssigned: 0 } });
    await writeAudit({
      actorUserId: staff.id,
      action: "DEPOSIT_ADDRESS_RELEASED",
      entityType: "DepositAddress",
      entityId: current.id,
      before: { lockedByRequestId: current.lockedByRequestId, timesAssigned: current.timesAssigned },
    });
    refresh();
    return { ok: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return { ok: false, error: formatActionError(error, "Не удалось освободить адрес.") };
  }
}
