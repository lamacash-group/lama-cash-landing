import { Prisma } from "@prisma/client";
import type { OrderStatus } from "@/lib/requests/order-flow";

/**
 * Решение по входящей транзакции: чистая функция без БД (тесты: tests/unit/westwallet.test.ts).
 * Вызывается из applyIncomingTransaction() (lib/payments/deposit-transactions.ts).
 *
 * Автоматически двигаем заявку только в одном случае: транзакция подтверждена процессингом,
 * обнаружена до конца срока, а сумма всех подтверждённых транзакций заявки в пределах допуска.
 * Тогда AWAITING_PAYMENT → PAYMENT_CHECK (дальше AML и менеджер). Всё остальное помечаем
 * и отдаём менеджеру: в IN_PROGRESS автоматически не переводим.
 */

export type DepositMatch =
  | "PENDING"
  | "MATCHED"
  | "UNDERPAID"
  | "OVERPAID"
  | "LATE"
  | "UNKNOWN_ADDRESS"
  | "INSPECTION";

/** Результаты, которые требуют разбора менеджером. */
export const REVIEW_MATCH_RESULTS: readonly DepositMatch[] = ["UNDERPAID", "OVERPAID", "LATE", "UNKNOWN_ADDRESS", "INSPECTION"];

export function needsReview(match: DepositMatch): boolean {
  return REVIEW_MATCH_RESULTS.includes(match);
}

export type DepositDecisionInput = {
  /** Статус процессинга: pending | completed | inspection | … */
  txStatus: string;
  request: {
    status: OrderStatus;
    giveAmount: string;
    expiresAt: Date | null;
    paymentConfirmedAt: Date | null;
  } | null;
  /** Результат этой же транзакции с прошлой обработки. */
  previousMatch: DepositMatch | null;
  firstSeenAt: Date;
  /** Сумма подтверждённых транзакций заявки, включая эту (если она подтверждена). */
  completedTotal: string;
  tolerancePercent: string;
};

export type DepositDecision = {
  match: DepositMatch;
  /** Перевести заявку в PAYMENT_CHECK и отметить paymentConfirmedAt. */
  confirmPayment: boolean;
};

/** Статусы, в которых мы ждём оплату по адресу. PAYMENT_CHECK — клиент уже нажал «Я оплатил». */
const WAITING: readonly OrderStatus[] = ["AWAITING_PAYMENT", "PAYMENT_CHECK"];

export function isCompletedStatus(txStatus: string): boolean {
  return txStatus === "completed";
}

export function amountWithinTolerance(total: string, expected: string, tolerancePercent: string): "UNDER" | "OK" | "OVER" {
  const sum = new Prisma.Decimal(total);
  const want = new Prisma.Decimal(expected);
  const tolerance = want.mul(new Prisma.Decimal(tolerancePercent)).div(100);
  if (sum.lt(want.sub(tolerance))) return "UNDER";
  if (sum.gt(want.add(tolerance))) return "OVER";
  return "OK";
}

export function decideDeposit(input: DepositDecisionInput): DepositDecision {
  const { request } = input;
  if (!request) return { match: "UNKNOWN_ADDRESS", confirmPayment: false };
  if (input.txStatus === "inspection") return { match: "INSPECTION", confirmPayment: false };

  // Транзакция уже засчитана: повторная обработка ничего не меняет
  if (input.previousMatch === "MATCHED") return { match: "MATCHED", confirmPayment: false };

  const alreadyPaid = Boolean(request.paymentConfirmedAt) || request.status === "IN_PROGRESS" || request.status === "COMPLETED";
  const waiting = WAITING.includes(request.status) && !alreadyPaid;
  const onTime = !request.expiresAt || input.firstSeenAt <= request.expiresAt;

  // Менеджер подтвердил оплату вручную, пока эта транзакция ждала подтверждений: это тот же платёж
  if (alreadyPaid && input.previousMatch === "PENDING") {
    return { match: isCompletedStatus(input.txStatus) ? "MATCHED" : "PENDING", confirmPayment: false };
  }
  // Оплата по заявке уже подтверждена, а пришла ещё одна транзакция
  if (alreadyPaid) return { match: "OVERPAID", confirmPayment: false };
  // Заявка не ждёт оплату (истекла, отменена, закрыта) или платёж обнаружен после срока
  if (!waiting || !onTime) return { match: "LATE", confirmPayment: false };
  // Ждём подтверждений сети: статус заявки не трогаем, клиент видит «платёж обнаружен»
  if (!isCompletedStatus(input.txStatus)) return { match: "PENDING", confirmPayment: false };

  const fit = amountWithinTolerance(input.completedTotal, request.giveAmount, input.tolerancePercent);
  if (fit === "UNDER") return { match: "UNDERPAID", confirmPayment: false };
  if (fit === "OVER") return { match: "OVERPAID", confirmPayment: false };
  return { match: "MATCHED", confirmPayment: true };
}
