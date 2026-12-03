import "server-only";

import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { REVIEW_MATCH_RESULTS } from "@/lib/payments/deposit-matching";

/** Чтение входящих транзакций для CRM: сериализованные строки для клиентских компонентов. */

export type DepositTransactionRow = {
  id: string;
  provider: string;
  externalId: string;
  address: string;
  memo: string | null;
  currency: string;
  amount: string;
  status: string;
  confirmations: number;
  txHash: string | null;
  matchResult: string;
  firstSeenAt: string;
  completedAt: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  reviewNote: string | null;
  request: { id: string; number: number; status: string; giveAmount: string; giveCurrency: string } | null;
};

const include = {
  request: { select: { id: true, number: true, status: true, giveAmount: true, giveCurrency: true } },
  reviewedBy: { select: { name: true, email: true } },
} satisfies Prisma.DepositTransactionInclude;

type RowWithInclude = Prisma.DepositTransactionGetPayload<{ include: typeof include }>;

function serialize(row: RowWithInclude): DepositTransactionRow {
  return {
    id: row.id,
    provider: row.provider,
    externalId: row.externalId,
    address: row.address,
    memo: row.memo,
    currency: row.currency,
    amount: row.amount.toString(),
    status: row.status,
    confirmations: row.confirmations,
    txHash: row.txHash,
    matchResult: row.matchResult,
    firstSeenAt: row.firstSeenAt.toISOString(),
    completedAt: row.completedAt?.toISOString() ?? null,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    reviewedBy: row.reviewedBy ? row.reviewedBy.name || row.reviewedBy.email : null,
    reviewNote: row.reviewNote,
    request: row.request
      ? { id: row.request.id, number: row.request.number, status: row.request.status, giveAmount: row.request.giveAmount.toString(), giveCurrency: row.request.giveCurrency }
      : null,
  };
}

const toReviewWhere: Prisma.DepositTransactionWhereInput = { matchResult: { in: [...REVIEW_MATCH_RESULTS] }, reviewedAt: null };

export function countDepositTransactionsToReview(): Promise<number> {
  return db.depositTransaction.count({ where: toReviewWhere });
}

export async function listDepositTransactions(filter: "review" | "all"): Promise<DepositTransactionRow[]> {
  const rows = await db.depositTransaction.findMany({
    where: filter === "review" ? toReviewWhere : {},
    include,
    orderBy: { firstSeenAt: "desc" },
    take: 200,
  });
  return rows.map(serialize);
}

export async function getRequestDepositTransactions(requestId: string): Promise<DepositTransactionRow[]> {
  const rows = await db.depositTransaction.findMany({ where: { requestId }, include, orderBy: { firstSeenAt: "asc" } });
  return rows.map(serialize);
}
