import "server-only";

import { db } from "@/lib/db";
import { getRiskColor } from "@/lib/domain/policy";
import { Prisma, type RequestStatus } from "@prisma/client";
import { expireOverdueRequests } from "@/lib/requests/order-service";
import { checkRequestDepositsLazily } from "@/lib/payments/westwallet/sync";

export type RequestFilters = {
  status?: RequestStatus;
  attention?: boolean;
  search?: string;
};


export async function getRequests(filters: RequestFilters = {}) {
  await expireOverdueRequests();
  const thresholdSetting = await db.systemSetting.findUnique({ where: { key: "risk_threshold_percent" } });
  const threshold = typeof thresholdSetting?.value === "number" ? thresholdSetting.value : 50;
  const search = filters.search?.trim();
  const requests = await db.exchangeRequest.findMany({
    where: {
      ...(filters.status ? { status: filters.status } : {}),
      ...(filters.attention !== undefined ? { requiresAttention: filters.attention } : {}),
      ...(search ? {
        OR: [
          { id: { contains: search, mode: "insensitive" } },
          ...(/^\d{1,9}$/.test(search) ? [{ number: Number(search) }] : []),
          { depositAddress: { contains: search, mode: "insensitive" } },
          { clientTxHash: { contains: search, mode: "insensitive" } },
          { telegramUsername: { contains: search, mode: "insensitive" } },
          { email: { contains: search, mode: "insensitive" } },
          { phone: { contains: search, mode: "insensitive" } },
          { walletAddress: { contains: search, mode: "insensitive" } },
        ],
      } : {}),
    },
    include: { assignedTo: { select: { id: true, name: true, email: true } } },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 100,
  });

  return requests.map((request) => ({
    ...request,
    giveAmount: request.giveAmount.toString(),
    getAmount: request.getAmount.toString(),
    rateValue: request.rateValue.toString(),
    amlRiskPercent: request.amlRiskPercent?.toString() ?? null,
    partnerCommissionPercent: request.partnerCommissionPercent?.toString() ?? null,
    partnerRewardAmount: request.partnerRewardAmount?.toString() ?? null,
    riskColor: getRiskColor(request.amlRiskPercent?.toNumber(), threshold),
    threshold,
  }));
}

export async function getRequestById(id: string) {
  // Ленивая проверка входящих по адресу заявки (троттлинг 30 с), до просрочки
  const current = await db.exchangeRequest.findUnique({ where: { id }, select: { status: true, paymentConfirmedAt: true, depositAddressId: true } });
  if (current?.depositAddressId && (current.status === "AWAITING_PAYMENT" || (current.status === "PAYMENT_CHECK" && !current.paymentConfirmedAt))) {
    await checkRequestDepositsLazily(id);
  }
  await expireOverdueRequests();
  const threshold = await getRiskThreshold();
  const request = await db.exchangeRequest.findUnique({
    where: { id },
    include: {
      assignedTo: { select: { id: true, name: true, email: true } },
      founderOverrideBy: { select: { id: true, name: true, email: true } },
      partner: { select: { id: true, name: true, code: true } },
      amlChecks: { orderBy: { createdAt: "desc" }, take: 20, include: { checkedBy: { select: { name: true, email: true } } } },
    },
  });
  if (!request) return null;
  return {
    ...request,
    giveAmount: request.giveAmount.toString(),
    getAmount: request.getAmount.toString(),
    rateValue: request.rateValue.toString(),
    amlRiskPercent: request.amlRiskPercent?.toString() ?? null,
    partnerCommissionPercent: request.partnerCommissionPercent?.toString() ?? null,
    partnerRewardAmount: request.partnerRewardAmount?.toString() ?? null,
    threshold,
    amlChecks: request.amlChecks.map((check) => ({ ...check, riskPercent: check.riskPercent?.toString() ?? null })),
  };
}

export async function getRiskThreshold(): Promise<number> {
  const setting = await db.systemSetting.findUnique({ where: { key: "risk_threshold_percent" } });
  if (typeof setting?.value === "number") return setting.value;
  if (setting?.value && typeof setting.value === "object" && "value" in setting.value) {
    const value = (setting.value as { value?: unknown }).value;
    if (typeof value === "number") return value;
  }
  return 50;
}

export function asJson(value: unknown): Prisma.InputJsonValue {
  return value as Prisma.InputJsonValue;
}
