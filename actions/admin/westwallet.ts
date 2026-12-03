"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireFounder, requireStaff } from "@/lib/auth/require-staff";
import { writeAudit } from "@/lib/audit/audit-service";
import { formatActionError, isRedirectError } from "@/lib/auth/action-utils";
import { needsReview, type DepositMatch } from "@/lib/payments/deposit-matching";
import { getWestWalletConfig } from "@/lib/payments/westwallet/client";
import { simulateMockIncoming } from "@/lib/payments/westwallet/mock";
import { topUpWestWalletPool } from "@/lib/payments/westwallet/pool";
import { checkRequestDepositsLazily, processWestWalletIpn, syncRecentWestWalletTransactions } from "@/lib/payments/westwallet/sync";
import { expireOverdueRequests } from "@/lib/requests/order-service";
import { requestIdSchema, reviewDepositTransactionSchema, simulatePaymentSchema } from "@/lib/validation/westwallet";

/**
 * Действия CRM по WestWallet: пополнение пула, ручная сверка, разбор проблемных платежей
 * и имитация платежа (только mock-режим вне production).
 */

type Result = { ok: true; message?: string } | { ok: false; error: string };

function refreshPayments(requestId?: string | null) {
  revalidatePath("/admin/payments");
  revalidatePath("/admin/deposit-addresses");
  revalidatePath("/admin");
  if (requestId) revalidatePath(`/admin/requests/${requestId}`);
}

export async function topUpWestWalletPoolAction(): Promise<Result> {
  try {
    const staff = await requireFounder();
    const result = await topUpWestWalletPool({ force: true, actorUserId: staff.id });
    if (!result.enabled) return { ok: false, error: "WestWallet выключен или не настроен (WESTWALLET_MODE и ключи)." };
    refreshPayments();
    const generated = result.generated.reduce((sum, item) => sum + item.count, 0);
    const errors = result.errors.map((item) => `${item.ticker}: ${item.error}`).join("; ");
    if (generated === 0 && errors) return { ok: false, error: `Адреса не сгенерированы. ${errors}` };
    return {
      ok: true,
      message: [
        generated > 0 ? `Сгенерировано адресов: ${generated}` : "Пул уже заполнен до целевого размера",
        errors ? `Ошибки: ${errors}` : null,
        result.stopped,
      ].filter(Boolean).join(". "),
    };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return { ok: false, error: formatActionError(error, "Не удалось пополнить пул.") };
  }
}

export async function syncWestWalletNowAction(): Promise<Result> {
  try {
    const staff = await requireFounder();
    const sync = await syncRecentWestWalletTransactions();
    if (!sync.enabled) return { ok: false, error: "WestWallet выключен или не настроен." };
    const expired = await expireOverdueRequests();
    await writeAudit({ actorUserId: staff.id, action: "WESTWALLET_SYNC_MANUAL", entityType: "DepositTransaction", metadata: { ...sync, expired } });
    refreshPayments();
    if (sync.error) return { ok: false, error: `Сверка прервалась: ${sync.error}` };
    return { ok: true, message: `Получено транзакций: ${sync.fetched}, обновлено: ${sync.updated}, оплат подтверждено: ${sync.confirmed}` };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return { ok: false, error: formatActionError(error, "Не удалось выполнить сверку.") };
  }
}

export async function checkRequestPaymentAction(rawRequestId: string): Promise<Result> {
  try {
    await requireStaff();
    const parsed = requestIdSchema.safeParse(rawRequestId);
    if (!parsed.success) return { ok: false, error: "Некорректный идентификатор." };
    const changed = await checkRequestDepositsLazily(parsed.data, { force: true });
    refreshPayments(parsed.data);
    return { ok: true, message: changed ? "Найдены новые данные по платежу" : "Новых транзакций нет" };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return { ok: false, error: formatActionError(error, "Не удалось проверить платёж.") };
  }
}

export async function reviewDepositTransactionAction(rawInput: unknown): Promise<Result> {
  try {
    const staff = await requireStaff();
    const parsed = reviewDepositTransactionSchema.safeParse(rawInput);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Проверьте данные." };

    const current = await db.depositTransaction.findUnique({ where: { id: parsed.data.id } });
    if (!current) return { ok: false, error: "Транзакция не найдена." };
    if (!needsReview(current.matchResult as DepositMatch)) return { ok: false, error: "Эта транзакция не требует разбора." };
    if (current.reviewedAt) return { ok: false, error: "Транзакция уже разобрана." };

    await db.depositTransaction.update({
      where: { id: current.id },
      data: { reviewedAt: new Date(), reviewedById: staff.id, reviewNote: parsed.data.note },
    });
    await writeAudit({
      actorUserId: staff.id,
      action: "DEPOSIT_TX_REVIEWED",
      entityType: "DepositTransaction",
      entityId: current.id,
      after: { matchResult: current.matchResult, note: parsed.data.note },
      metadata: { requestId: current.requestId },
    });
    refreshPayments(current.requestId);
    return { ok: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return { ok: false, error: formatActionError(error, "Не удалось отметить транзакцию.") };
  }
}

/**
 * Имитация входящего платежа: mock-процессинг создаёт транзакцию, дальше она идёт тем же путём,
 * что и настоящий IPN (перечитывание через клиент → applyIncomingTransaction).
 */
export async function simulateWestWalletPaymentAction(rawInput: unknown): Promise<Result> {
  try {
    const staff = await requireStaff();
    if (process.env.NODE_ENV === "production" || getWestWalletConfig().mode !== "mock") {
      return { ok: false, error: "Имитация платежа доступна только в mock-режиме WestWallet." };
    }
    const parsed = simulatePaymentSchema.safeParse(rawInput);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Проверьте данные." };
    const input = parsed.data;

    const request = await db.exchangeRequest.findUnique({
      where: { id: input.requestId },
      select: { id: true, depositAddressRef: { select: { address: true, memo: true, externalLabel: true, externalCurrency: true, source: true } } },
    });
    const address = request?.depositAddressRef;
    if (!address || address.source !== "WESTWALLET_MOCK" || !address.externalCurrency) {
      return { ok: false, error: "У заявки нет mock-адреса WestWallet." };
    }

    const tx = simulateMockIncoming({
      id: input.externalId ?? undefined,
      address: address.address,
      destTag: address.memo,
      label: address.externalLabel,
      currency: address.externalCurrency,
      amount: input.amount,
      status: input.status,
    });
    const result = await processWestWalletIpn({
      id: tx.id,
      amount: tx.amount,
      address: tx.address,
      destTag: tx.destTag,
      label: tx.label,
      currency: tx.currency,
      status: tx.status,
      confirmations: tx.confirmations,
      txHash: tx.txHash,
    });
    await writeAudit({
      actorUserId: staff.id,
      action: "WESTWALLET_MOCK_PAYMENT_SIMULATED",
      entityType: "ExchangeRequest",
      entityId: request.id,
      metadata: { externalId: tx.id, amount: tx.amount, status: tx.status, result: result.status },
    });
    refreshPayments(request.id);
    return { ok: true, message: result.status === "ignored" ? `Проигнорировано: ${result.reason}` : `Транзакция #${tx.id}: ${result.match}` };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return { ok: false, error: formatActionError(error, "Не удалось сымитировать платёж.") };
  }
}
