import "server-only";

import type { Prisma } from "@prisma/client";

/**
 * Выдача реквизитов для оплаты фиатом (Wise, Revolut, PayPal, Payoneer…): аналог deposit-address.ts для крипты.
 *
 * Реквизиты добавляет менеджер в /admin/payment-requisites для конкретной валюты категории PAYMENT.
 * Они общие: одна карта или аккаунт принимает платежи многих заявок, поэтому выдаём по очереди
 * (давно не выдававшиеся первыми), чтобы нагрузка на аккаунты распределялась равномерно.
 * Платёж оператор сверяет вручную: по сумме, отправителю и номеру заявки в комментарии.
 *
 * Нет активных реквизитов для валюты → заявка создаётся NEW, клиенту показываются детали заявки,
 * реквизиты оператор пришлёт в Telegram.
 */

export type AllocatedPaymentRequisite = {
  id: string;
  account: string;
  holderName: string | null;
  instructions: string | null;
};

export async function allocatePaymentRequisite(
  tx: Prisma.TransactionClient,
  currencyTicker: string,
): Promise<AllocatedPaymentRequisite | null> {
  const next = await tx.paymentRequisite.findFirst({
    where: { isActive: true, currency: { ticker: currencyTicker, isActive: true } },
    orderBy: [{ lastAssignedAt: { sort: "asc", nulls: "first" } }, { createdAt: "asc" }],
  });
  if (!next) return null;
  await tx.paymentRequisite.update({
    where: { id: next.id },
    data: { timesAssigned: { increment: 1 }, lastAssignedAt: new Date() },
  });
  return { id: next.id, account: next.account, holderName: next.holderName, instructions: next.instructions };
}
