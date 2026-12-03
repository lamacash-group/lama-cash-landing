import "server-only";

import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";

type DbClient = Prisma.TransactionClient | typeof db;

const SITE_URL = "https://lama-cash.com";

export function getPartnerReferralLink(code: string): string {
  return `${SITE_URL}/?ref=${encodeURIComponent(code)}`;
}

export type PartnerBalance = {
  /** Начислено по выполненным заявкам. */
  earned: Prisma.Decimal;
  /** Выплачено (PAID). */
  paid: Prisma.Decimal;
  /** Зарезервировано под ожидающие запросы (PENDING). */
  pending: Prisma.Decimal;
  /** Доступно к выводу: earned − paid − pending. */
  available: Prisma.Decimal;
};

/** Баланс партнёра в USD. Принимает tx, чтобы считать внутри транзакции с блокировкой. */
export async function getPartnerBalance(partnerId: string, client: DbClient = db): Promise<PartnerBalance> {
  const [earnedAgg, payoutGroups] = await Promise.all([
    client.exchangeRequest.aggregate({
      where: { partnerId, status: "COMPLETED" },
      _sum: { partnerRewardAmount: true },
    }),
    client.partnerPayout.groupBy({
      by: ["status"],
      where: { partnerId, status: { in: ["PENDING", "PAID"] } },
      _sum: { amount: true },
    }),
  ]);

  const zero = new Prisma.Decimal(0);
  const earned = earnedAgg._sum.partnerRewardAmount ?? zero;
  const paid = payoutGroups.find((group) => group.status === "PAID")?._sum.amount ?? zero;
  const pending = payoutGroups.find((group) => group.status === "PENDING")?._sum.amount ?? zero;
  const available = earned.minus(paid).minus(pending);

  return { earned, paid, pending, available: available.isNegative() ? zero : available };
}

export function serializeBalance(balance: PartnerBalance) {
  return {
    earned: balance.earned.toFixed(2),
    paid: balance.paid.toFixed(2),
    pending: balance.pending.toFixed(2),
    available: balance.available.toFixed(2),
  };
}

export type SerializedBalance = ReturnType<typeof serializeBalance>;

/** Данные дашборда ЛК партнёра. Контакты клиентов наружу не отдаются. */
export async function getPartnerDashboard(partnerId: string) {
  const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

  const [partner, clicksTotal, clicks30d, requestGroups, requests, payouts, balance] = await Promise.all([
    db.partner.findUniqueOrThrow({
      where: { id: partnerId },
      select: { id: true, name: true, code: true, commissionModel: true, commissionPercent: true },
    }),
    db.referralClick.count({ where: { partnerId } }),
    db.referralClick.count({ where: { partnerId, createdAt: { gte: since30d } } }),
    db.exchangeRequest.groupBy({ by: ["status"], where: { partnerId }, _count: { _all: true } }),
    db.exchangeRequest.findMany({
      where: { partnerId },
      select: {
        id: true,
        createdAt: true,
        status: true,
        giveAmount: true,
        giveCurrency: true,
        getAmount: true,
        getCurrency: true,
        locationCity: true,
        partnerRewardAmount: true,
      },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      take: 100,
    }),
    db.partnerPayout.findMany({
      where: { partnerId },
      select: {
        id: true,
        createdAt: true,
        amount: true,
        status: true,
        payoutDetails: true,
        adminComment: true,
        processedAt: true,
      },
      orderBy: { createdAt: "desc" },
      take: 50,
    }),
    getPartnerBalance(partnerId),
  ]);

  const countByStatus = Object.fromEntries(requestGroups.map((group) => [group.status, group._count._all]));
  const requestsTotal = requestGroups.reduce((sum, group) => sum + group._count._all, 0);

  return {
    partner: {
      name: partner.name,
      code: partner.code,
      commissionModel: partner.commissionModel,
      commissionPercent: partner.commissionPercent.toString(),
      referralLink: getPartnerReferralLink(partner.code),
    },
    stats: {
      clicksTotal,
      clicks30d,
      requestsTotal,
      requestsCompleted: countByStatus.COMPLETED ?? 0,
      requestsInWork:
        (countByStatus.NEW ?? 0) +
        (countByStatus.AWAITING_PAYMENT ?? 0) +
        (countByStatus.PAYMENT_CHECK ?? 0) +
        (countByStatus.IN_PROGRESS ?? 0),
      // «Не состоялись»: отклонённые оператором, отменённые клиентом и неоплаченные в срок
      requestsRejected: (countByStatus.REJECTED ?? 0) + (countByStatus.CANCELLED ?? 0) + (countByStatus.EXPIRED ?? 0),
    },
    balance: serializeBalance(balance),
    hasPendingPayout: payouts.some((payout) => payout.status === "PENDING"),
    requests: requests.map((request) => ({
      // Короткий публичный идентификатор вместо полного id.
      shortId: request.id.slice(-8).toUpperCase(),
      createdAt: request.createdAt.toISOString(),
      status: request.status,
      giveAmount: request.giveAmount.toString(),
      giveCurrency: request.giveCurrency,
      getAmount: request.getAmount.toString(),
      getCurrency: request.getCurrency,
      city: request.locationCity,
      reward: request.status === "COMPLETED" ? request.partnerRewardAmount?.toFixed(2) ?? "0.00" : null,
    })),
    payouts: payouts.map((payout) => ({
      id: payout.id,
      createdAt: payout.createdAt.toISOString(),
      amount: payout.amount.toFixed(2),
      status: payout.status,
      payoutDetails: payout.payoutDetails,
      adminComment: payout.adminComment,
      processedAt: payout.processedAt?.toISOString() ?? null,
    })),
  };
}

export type PartnerDashboardData = Awaited<ReturnType<typeof getPartnerDashboard>>;

/** Список партнёров для /admin/partners со статистикой и балансом. */
export async function getPartnersAdminList() {
  const partners = await db.partner.findMany({
    include: {
      user: { select: { id: true, email: true, isActive: true } },
      _count: { select: { clicks: true, requests: true } },
    },
    orderBy: { createdAt: "asc" },
  });

  return Promise.all(
    partners.map(async (partner) => {
      const [balance, completed] = await Promise.all([
        getPartnerBalance(partner.id),
        db.exchangeRequest.count({ where: { partnerId: partner.id, status: "COMPLETED" } }),
      ]);
      return {
        id: partner.id,
        name: partner.name,
        code: partner.code,
        referralLink: getPartnerReferralLink(partner.code),
        commissionModel: partner.commissionModel,
        commissionPercent: partner.commissionPercent.toString(),
        isActive: partner.isActive,
        account: partner.user ? { email: partner.user.email, isActive: partner.user.isActive } : null,
        clicks: partner._count.clicks,
        requests: partner._count.requests,
        completed,
        balance: serializeBalance(balance),
        createdAt: partner.createdAt.toISOString(),
      };
    }),
  );
}

export type PartnerAdminRow = Awaited<ReturnType<typeof getPartnersAdminList>>[number];

/** Лог всех запросов на вывод для /admin/payouts. */
export async function getPayoutsAdminList(status?: "PENDING" | "PAID" | "REJECTED") {
  const payouts = await db.partnerPayout.findMany({
    where: status ? { status } : {},
    include: {
      partner: { select: { id: true, name: true, code: true } },
      processedBy: { select: { name: true, email: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 200,
  });

  return payouts.map((payout) => ({
    id: payout.id,
    createdAt: payout.createdAt.toISOString(),
    amount: payout.amount.toFixed(2),
    status: payout.status,
    payoutDetails: payout.payoutDetails,
    partnerComment: payout.partnerComment,
    adminComment: payout.adminComment,
    processedAt: payout.processedAt?.toISOString() ?? null,
    processedBy: payout.processedBy?.name ?? payout.processedBy?.email ?? null,
    partner: payout.partner,
  }));
}

export type PayoutAdminRow = Awaited<ReturnType<typeof getPayoutsAdminList>>[number];

export function countPendingPayouts() {
  return db.partnerPayout.count({ where: { status: "PENDING" } });
}

/**
 * Блокирует строку партнёра до конца транзакции (SELECT ... FOR UPDATE),
 * чтобы параллельные запросы на вывод не превысили доступный баланс.
 */
export async function lockPartnerRow(tx: Prisma.TransactionClient, partnerId: string) {
  await tx.$queryRaw`SELECT id FROM "partners" WHERE id = ${partnerId} FOR UPDATE`;
}
