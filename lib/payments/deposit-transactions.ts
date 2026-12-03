import "server-only";

import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit/audit-service";
import { canTransitionStatus } from "@/lib/domain/policy";
import { dispatchNewRequestNotification } from "@/lib/notifications/notification-dispatcher";
import { decideDeposit, isCompletedStatus, needsReview, type DepositMatch } from "@/lib/payments/deposit-matching";
import { DEPOSIT_MATCH_LABELS } from "@/lib/payments/deposit-labels";
import { getWestWalletConfig, sourceOfProvider } from "@/lib/payments/westwallet/client";
import type { WestWalletProvider, WestWalletTransaction } from "@/lib/payments/westwallet/types";
import type { OrderStatus } from "@/lib/requests/order-flow";

/**
 * Единая точка учёта входящих транзакций: IPN, сверка по расписанию, ленивая проверка со страницы
 * заявки и имитация платежа в mock-режиме. Идемпотентна: строка на транзакцию (provider + externalId),
 * повторная обработка тех же данных ничего не меняет и не шлёт повторных уведомлений.
 *
 * Обработка транзакций одного адреса сериализуется advisory-локом в транзакции БД: вебхук и сверка,
 * пришедшие одновременно, не задвоят запись и не посчитают сумму дважды.
 */

export type ApplySource = "ipn" | "sync" | "lazy" | "simulate";

export type ApplyResult =
  | { status: "ignored"; reason: string }
  | { status: "unchanged" | "updated"; transactionId: string; match: DepositMatch; requestId: string | null; paymentConfirmed: boolean };

const SYSTEM_ACTOR = "system/westwallet";

type RequestSnapshot = {
  id: string;
  number: number;
  status: OrderStatus;
  giveAmount: Prisma.Decimal;
  giveCurrency: string;
  expiresAt: Date | null;
  paymentConfirmedAt: Date | null;
  clientTxHash: string | null;
};

export async function applyIncomingTransaction(
  tx: WestWalletTransaction,
  provider: WestWalletProvider,
  source: ApplySource,
): Promise<ApplyResult> {
  if (!tx.id || !tx.address) return { status: "ignored", reason: "empty transaction" };
  if (tx.type && tx.type !== "receive") return { status: "ignored", reason: `type ${tx.type}` };
  if (!/^\d+(\.\d+)?$/.test(tx.amount)) return { status: "ignored", reason: "bad amount" };

  const config = getWestWalletConfig();
  const addressSource = sourceOfProvider(provider);
  const now = new Date();

  const outcome = await db.$transaction(
    async (t) => {
      await t.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${`deposit:${tx.address}`}))`;

      const byLabel = tx.label ? await t.depositAddress.findUnique({ where: { externalLabel: tx.label } }) : null;
      const depositAddress =
        (byLabel && byLabel.source === addressSource ? byLabel : null) ??
        (await t.depositAddress.findFirst({
          where: { address: tx.address, source: addressSource, ...(tx.destTag ? { memo: tx.destTag } : {}) },
        }));

      const existing = await t.depositTransaction.findUnique({ where: { provider_externalId: { provider, externalId: tx.id } } });
      // Уже записанная транзакция остаётся за своей заявкой: если адрес освободили и выдали новому клиенту,
      // перечитывание старого платежа не должно перенести его (и его сумму) в чужую заявку.
      // Транзакцию, увиденную до выдачи адреса текущей заявке, к ней тоже не привязываем.
      const seenBeforeAssignment = Boolean(existing && depositAddress?.lastAssignedAt && existing.firstSeenAt < depositAddress.lastAssignedAt);
      const lockedRequestId = seenBeforeAssignment ? null : (depositAddress?.lockedByRequestId ?? null);
      const requestId = existing?.requestId ?? lockedRequestId;
      const request: RequestSnapshot | null = requestId
        ? ((await t.exchangeRequest.findUnique({
            where: { id: requestId },
            select: { id: true, number: true, status: true, giveAmount: true, giveCurrency: true, expiresAt: true, paymentConfirmedAt: true, clientTxHash: true },
          })) as RequestSnapshot | null)
        : null;

      const completed = isCompletedStatus(tx.status);
      const others = request
        ? await t.depositTransaction.findMany({
            where: { requestId: request.id, status: "completed", NOT: { AND: [{ provider }, { externalId: tx.id }] } },
            select: { amount: true },
          })
        : [];
      const completedTotal = others
        .reduce((sum, row) => sum.add(row.amount), new Prisma.Decimal(0))
        .add(completed ? new Prisma.Decimal(tx.amount) : 0);
      const firstSeenAt = existing?.firstSeenAt ?? now;

      const decision = decideDeposit({
        txStatus: tx.status,
        request: request
          ? { status: request.status, giveAmount: request.giveAmount.toString(), expiresAt: request.expiresAt, paymentConfirmedAt: request.paymentConfirmedAt }
          : null,
        previousMatch: (existing?.matchResult as DepositMatch | undefined) ?? null,
        firstSeenAt,
        completedTotal: completedTotal.toString(),
        tolerancePercent: config.tolerancePercent,
      });

      const unchanged =
        existing !== null &&
        !decision.confirmPayment &&
        existing.status === tx.status &&
        existing.confirmations === tx.confirmations &&
        existing.matchResult === decision.match &&
        existing.amount.eq(tx.amount) &&
        existing.txHash === tx.txHash &&
        existing.requestId === (request?.id ?? null);
      if (unchanged) {
        return { saved: existing, existing, request, decision, paymentConfirmed: false, completedTotal, changed: false };
      }

      const data = {
        requestId: request?.id ?? null,
        depositAddressId: depositAddress?.id ?? existing?.depositAddressId ?? null,
        address: tx.address,
        memo: tx.destTag,
        currency: tx.currency,
        amount: new Prisma.Decimal(tx.amount),
        fee: tx.fee !== null && /^\d+(\.\d+)?$/.test(tx.fee) ? new Prisma.Decimal(tx.fee) : null,
        status: tx.status,
        confirmations: tx.confirmations,
        txHash: tx.txHash,
        matchResult: decision.match,
        raw: tx.raw as Prisma.InputJsonValue,
        completedAt: completed ? (existing?.completedAt ?? now) : null,
        // Результат сменился на проблемный: разбор нужен заново
        ...(existing && existing.matchResult !== decision.match ? { reviewedAt: null, reviewedById: null } : {}),
      };
      const saved = existing
        ? await t.depositTransaction.update({ where: { id: existing.id }, data })
        : await t.depositTransaction.create({ data: { ...data, provider, externalId: tx.id, firstSeenAt: now } });

      let paymentConfirmed = false;
      if (decision.confirmPayment && request) {
        const clientTxHash = request.clientTxHash ?? tx.txHash;
        if (request.status === "AWAITING_PAYMENT" && canTransitionStatus("AWAITING_PAYMENT", "PAYMENT_CHECK")) {
          const updated = await t.exchangeRequest.updateMany({
            where: { id: request.id, status: "AWAITING_PAYMENT", paymentConfirmedAt: null },
            data: { status: "PAYMENT_CHECK", paymentConfirmedAt: now, clientTxHash },
          });
          paymentConfirmed = updated.count > 0;
        } else if (request.status === "PAYMENT_CHECK") {
          // Клиент уже нажал «Я оплатил»: статус тот же, фиксируем факт поступления
          const updated = await t.exchangeRequest.updateMany({
            where: { id: request.id, status: "PAYMENT_CHECK", paymentConfirmedAt: null },
            data: { paymentConfirmedAt: now, clientTxHash },
          });
          paymentConfirmed = updated.count > 0;
        }
        if (paymentConfirmed) {
          // Доплата закрыла недоплату: все подтверждённые транзакции заявки засчитаны
          await t.depositTransaction.updateMany({
            where: { requestId: request.id, status: "completed", matchResult: "UNDERPAID" },
            data: { matchResult: "MATCHED" },
          });
        } else if (saved.matchResult === "MATCHED") {
          // Статус заявки успели поменять параллельно (отмена, ручное подтверждение): пусть смотрит менеджер
          await t.depositTransaction.update({ where: { id: saved.id }, data: { matchResult: "LATE" } });
          saved.matchResult = "LATE";
        }
      }

      return { saved, existing, request, decision, paymentConfirmed, completedTotal, changed: true };
    },
    { timeout: 15_000, maxWait: 10_000 },
  );

  const { saved, existing, request, paymentConfirmed, completedTotal } = outcome;
  const match = saved.matchResult as DepositMatch;
  if (!outcome.changed) {
    return { status: "unchanged", transactionId: saved.id, match, requestId: saved.requestId, paymentConfirmed: false };
  }

  await writeAudit({
    action: existing ? "DEPOSIT_TX_UPDATED" : "DEPOSIT_TX_RECORDED",
    entityType: "DepositTransaction",
    entityId: saved.id,
    before: existing ? { status: existing.status, confirmations: existing.confirmations, matchResult: existing.matchResult } : undefined,
    after: { status: saved.status, confirmations: saved.confirmations, matchResult: match, amount: saved.amount.toString(), currency: saved.currency },
    metadata: { actor: SYSTEM_ACTOR, source, provider, externalId: tx.id, requestId: saved.requestId },
  });

  if (paymentConfirmed && request) {
    await writeAudit({
      action: "REQUEST_PAYMENT_DETECTED",
      entityType: "ExchangeRequest",
      entityId: request.id,
      before: { status: request.status, paymentConfirmedAt: null },
      after: { status: "PAYMENT_CHECK", paymentConfirmed: true },
      metadata: { actor: SYSTEM_ACTOR, source, depositTransactionId: saved.id, txHash: tx.txHash, total: completedTotal.toString() },
    });
  }

  const matchChanged = !existing || existing.matchResult !== match;
  if (matchChanged || paymentConfirmed) {
    await notifyManagers({ tx, match, request, paymentConfirmed, completedTotal, provider });
  }

  return { status: "updated", transactionId: saved.id, match, requestId: saved.requestId, paymentConfirmed };
}

async function notifyManagers(input: {
  tx: WestWalletTransaction;
  match: DepositMatch;
  request: RequestSnapshot | null;
  paymentConfirmed: boolean;
  completedTotal: Prisma.Decimal;
  provider: WestWalletProvider;
}) {
  const { tx, match, request } = input;
  // Пишем менеджерам о новом платеже, о принятой оплате и обо всём, что требует разбора
  if (!needsReview(match) && match !== "PENDING" && !input.paymentConfirmed) return;
  const mock = input.provider === "westwallet_mock" ? " [MOCK]" : "";
  const title = request ? `Заявка #${request.number}` : "Платёж без заявки";
  const amountLine = `${tx.amount} ${tx.currency} → ${tx.address}${tx.destTag ? ` (tag ${tx.destTag})` : ""}`;
  const hashLine = tx.txHash ? `TX: ${tx.txHash}` : null;
  let headline: string;
  let action: string | null = null;

  if (input.paymentConfirmed) {
    headline = `✅ ${title}: оплата получена${mock}`;
    action = "Статус: «Проверка оплаты». Проверьте AML и запустите выплату.";
  } else if (match === "PENDING") {
    headline = `🔎 ${title}: обнаружен входящий платёж, ждём подтверждений сети${mock}`;
  } else {
    headline = `⚠️ ${title}: ${DEPOSIT_MATCH_LABELS[match].toLowerCase()}${mock}`;
    action = request
      ? match === "UNDERPAID"
        ? `Получено ${input.completedTotal.toString()} из ${request.giveAmount.toString()} ${request.giveCurrency}. Заявка не переведена автоматически, разберите в CRM.`
        : "Заявка не переведена автоматически, разберите в CRM (раздел «Платежи»)."
      : "Адрес не связан ни с одной заявкой. Разберите в CRM (раздел «Платежи»).";
  }

  try {
    const result = await dispatchNewRequestNotification({
      requestId: request?.id ?? `deposit-tx-${tx.id}`,
      subject: headline.replace(/^[^\p{L}#]+/u, ""),
      text: [headline, amountLine, hashLine, `Подтверждений: ${tx.confirmations}, статус WestWallet: ${tx.status}`, action].filter(Boolean).join("\n"),
    });
    if (request) {
      await writeAudit({
        action: "REQUEST_NOTIFICATION_DISPATCHED",
        entityType: "ExchangeRequest",
        entityId: request.id,
        metadata: { event: `deposit_${match.toLowerCase()}`, ...result },
      });
    }
  } catch (error) {
    console.warn("[WestWallet] notification failed", error instanceof Error ? error.message : error);
  }
}
