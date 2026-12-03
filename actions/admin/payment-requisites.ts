"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth/require-staff";
import { writeAudit } from "@/lib/audit/audit-service";
import { formatActionError, isRedirectError } from "@/lib/auth/action-utils";
import { maskAccount } from "@/lib/requests/payout-details";
import { paymentRequisiteIdSchema, paymentRequisiteSchema, type PaymentRequisiteInput } from "@/lib/validation/payment-requisite";

/**
 * Реквизиты приёма фиата (MANAGER и FOUNDER). Выдачу реквизитов заявкам делает lib/payments/payment-requisites.ts.
 * Заявка хранит копию реквизитов, поэтому правка и удаление не меняют то, что уже показано клиентам.
 */

type Result = { ok: true } | { ok: false; error: string };

function refresh() {
  revalidatePath("/admin/payment-requisites");
}

function auditView(row: { currencyId: string; account: string; holderName: string | null; label: string | null; isActive: boolean }) {
  return { currencyId: row.currencyId, account: maskAccount(row.account), holderName: row.holderName, label: row.label, isActive: row.isActive };
}

async function parseInput(rawInput: unknown): Promise<{ ok: true; value: PaymentRequisiteInput } | { ok: false; error: string }> {
  const parsed = paymentRequisiteSchema.safeParse(rawInput);
  if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Проверьте реквизиты." };
  const currency = await db.calculatorCurrency.findUnique({ where: { id: parsed.data.currencyId }, select: { assetCategory: true, ticker: true } });
  if (!currency) return { ok: false, error: "Валюта не найдена." };
  if (currency.assetCategory !== "PAYMENT") {
    return { ok: false, error: `${currency.ticker} не платёжная система: реквизиты добавляются только валютам категории «Платёжка».` };
  }
  return { ok: true, value: parsed.data };
}

export async function createPaymentRequisite(rawInput: unknown): Promise<Result> {
  try {
    const staff = await requireStaff();
    const input = await parseInput(rawInput);
    if (!input.ok) return input;

    const created = await db.paymentRequisite.create({ data: input.value });
    await writeAudit({
      actorUserId: staff.id,
      action: "PAYMENT_REQUISITE_CREATED",
      entityType: "PaymentRequisite",
      entityId: created.id,
      after: auditView(created),
    });
    refresh();
    return { ok: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return { ok: false, error: formatActionError(error, "Не удалось добавить реквизиты.") };
  }
}

export async function updatePaymentRequisite(rawId: string, rawInput: unknown): Promise<Result> {
  try {
    const staff = await requireStaff();
    const id = paymentRequisiteIdSchema.safeParse(rawId);
    if (!id.success) return { ok: false, error: "Некорректный идентификатор." };
    const input = await parseInput(rawInput);
    if (!input.ok) return input;

    const current = await db.paymentRequisite.findUnique({ where: { id: id.data } });
    if (!current) return { ok: false, error: "Реквизиты не найдены." };
    const updated = await db.paymentRequisite.update({ where: { id: current.id }, data: input.value });
    await writeAudit({
      actorUserId: staff.id,
      action: "PAYMENT_REQUISITE_UPDATED",
      entityType: "PaymentRequisite",
      entityId: current.id,
      before: auditView(current),
      after: auditView(updated),
    });
    refresh();
    return { ok: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return { ok: false, error: formatActionError(error, "Не удалось сохранить реквизиты.") };
  }
}

export async function togglePaymentRequisite(rawId: string): Promise<Result> {
  try {
    const staff = await requireStaff();
    const id = paymentRequisiteIdSchema.safeParse(rawId);
    if (!id.success) return { ok: false, error: "Некорректный идентификатор." };

    const current = await db.paymentRequisite.findUnique({ where: { id: id.data } });
    if (!current) return { ok: false, error: "Реквизиты не найдены." };
    const updated = await db.paymentRequisite.update({ where: { id: current.id }, data: { isActive: !current.isActive } });
    await writeAudit({
      actorUserId: staff.id,
      action: "PAYMENT_REQUISITE_TOGGLED",
      entityType: "PaymentRequisite",
      entityId: current.id,
      before: { isActive: current.isActive },
      after: { isActive: updated.isActive },
    });
    refresh();
    return { ok: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return { ok: false, error: formatActionError(error, "Не удалось изменить реквизиты.") };
  }
}

/** Удаление безопасно для старых заявок: у них остаётся копия реквизитов, ссылка обнуляется (onDelete: SetNull). */
export async function deletePaymentRequisite(rawId: string): Promise<Result> {
  try {
    const staff = await requireStaff();
    const id = paymentRequisiteIdSchema.safeParse(rawId);
    if (!id.success) return { ok: false, error: "Некорректный идентификатор." };

    const current = await db.paymentRequisite.findUnique({ where: { id: id.data } });
    if (!current) return { ok: false, error: "Реквизиты не найдены." };
    await db.paymentRequisite.delete({ where: { id: current.id } });
    await writeAudit({
      actorUserId: staff.id,
      action: "PAYMENT_REQUISITE_DELETED",
      entityType: "PaymentRequisite",
      entityId: current.id,
      before: auditView(current),
    });
    refresh();
    return { ok: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return { ok: false, error: formatActionError(error, "Не удалось удалить реквизиты.") };
  }
}
