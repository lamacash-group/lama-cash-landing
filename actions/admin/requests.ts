"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireFounder, requireStaff } from "@/lib/auth/require-staff";
import { writeAudit } from "@/lib/audit/audit-service";
import { getAmlService } from "@/lib/aml/aml-service";
import {
  getAttentionReasons,
  canCompleteRequest,
  canTransitionStatus,
  PAYMENT_CONFIRMABLE_STATUSES,
  requiresAttention,
} from "@/lib/domain/policy";
import type { RequestStatus } from "@prisma/client";
import { getRiskThreshold, asJson } from "@/lib/requests";
import { overrideReasonSchema, rejectionReasonSchema, requestIdSchema, requestNotesSchema } from "@/lib/validation/admin";
import { isRedirectError } from "@/lib/auth/action-utils";
import { calculateRequestPartnerRewardUsd } from "@/lib/referral/reward";
import { isValidAddress } from "@/lib/requests/payout-details";

function refreshRequest(id: string) {
  revalidatePath("/admin");
  revalidatePath(`/admin/requests/${id}`);
}

export async function claimRequest(rawId: string) {
  try {
    const staff = await requireStaff();
    const parsedId = requestIdSchema.safeParse(rawId);
    if (!parsedId.success) {
      throw new Error("Некорректный идентификатор заявки.");
    }
    const id = parsedId.data;

    // «Взять в работу» только назначает ответственного: статус меняет подтверждение оплаты,
    // иначе клиент увидел бы «выплату» до того, как деньги пришли.
    const openStatuses: RequestStatus[] = ["NEW", "AWAITING_PAYMENT", "PAYMENT_CHECK", "IN_PROGRESS", "EXPIRED"];
    const result = await db.exchangeRequest.updateMany({
      where: { id, assignedToId: null, status: { in: openStatuses } },
      data: { assignedToId: staff.id },
    });
    if (result.count === 0) {
      throw new Error("Заявка уже взята в работу другим сотрудником или закрыта.");
    }
    await writeAudit({
      actorUserId: staff.id,
      action: "REQUEST_CLAIMED",
      entityType: "ExchangeRequest",
      entityId: id,
      after: { assignedToId: staff.id },
    });
    refreshRequest(id);
    return { ok: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    if (error instanceof Error) {
      if (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN") {
        throw error;
      }
      throw new Error(error.message);
    }
    throw new Error("Не удалось взять заявку в работу.");
  }
}

/**
 * Оператор подтвердил, что оплата от клиента получена (крипта на адрес депозита, наличные на встрече,
 * платёж по реквизитам). Заявка переходит к выплате; если никто не назначен, назначается подтвердивший.
 */
export async function confirmPayment(rawId: string) {
  try {
    const staff = await requireStaff();
    const parsedId = requestIdSchema.safeParse(rawId);
    if (!parsedId.success) {
      throw new Error("Некорректный идентификатор заявки.");
    }
    const id = parsedId.data;

    const current = await db.exchangeRequest.findUnique({ where: { id } });
    if (!current) throw new Error("Заявка не найдена.");
    if (!PAYMENT_CONFIRMABLE_STATUSES.includes(current.status) || !canTransitionStatus(current.status, "IN_PROGRESS")) {
      throw new Error("Подтвердить оплату можно только у заявки, которая ждёт оплату.");
    }

    const updated = await db.exchangeRequest.updateMany({
      where: { id, status: current.status },
      data: {
        status: "IN_PROGRESS",
        paymentConfirmedAt: new Date(),
        assignedToId: current.assignedToId ?? staff.id,
      },
    });
    if (updated.count === 0) throw new Error("Статус заявки изменился. Обновите страницу.");

    await writeAudit({
      actorUserId: staff.id,
      action: "REQUEST_PAYMENT_CONFIRMED",
      entityType: "ExchangeRequest",
      entityId: id,
      before: { status: current.status },
      after: { status: "IN_PROGRESS", lateAfterExpiry: current.status === "EXPIRED" },
    });
    refreshRequest(id);
    return { ok: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    if (error instanceof Error) {
      if (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN") {
        throw error;
      }
      throw new Error(error.message);
    }
    throw new Error("Не удалось подтвердить оплату.");
  }
}

export async function updateRequestNotes(rawId: string, rawInput: unknown) {
  try {
    const staff = await requireStaff();
    const parsedId = requestIdSchema.safeParse(rawId);
    if (!parsedId.success) {
      throw new Error("Некорректный идентификатор заявки.");
    }
    const id = parsedId.data;

    const parsedNotes = requestNotesSchema.safeParse(rawInput);
    if (!parsedNotes.success) {
      throw new Error(parsedNotes.error.issues[0]?.message || "Проверьте введённые данные кошелька или заметок.");
    }
    const input = parsedNotes.data;

    const current = await db.exchangeRequest.findUnique({ where: { id } });
    if (!current) throw new Error("Заявка не найдена.");

    const nextWallet = input.walletAddress || null;
    const nextAsset = input.walletAsset || null;
    const nextNetwork = input.walletNetwork || null;
    // AML относится к конкретному кошельку: сменили кошелёк (или сеть) — прежний результат и согласование
    // учредителя больше не действуют, иначе «чистую» проверку можно перенести на другой адрес.
    const walletChanged =
      nextWallet !== current.walletAddress || nextAsset !== current.walletAsset || nextNetwork !== current.walletNetwork;
    if (walletChanged && (current.status === "COMPLETED" || current.status === "REJECTED" || current.status === "CANCELLED")) {
      throw new Error("Нельзя менять кошелёк у закрытой заявки.");
    }
    if (walletChanged && nextWallet && nextNetwork && !isValidAddress(nextNetwork, nextWallet)) {
      throw new Error(`Адрес не похож на адрес сети ${nextNetwork}. Проверьте адрес и сеть.`);
    }
    const amlStatus = walletChanged ? "NOT_CHECKED" : current.amlStatus;
    const reasons = getAttentionReasons({
      phone: current.phone,
      email: current.email,
      walletAddress: nextWallet,
      amlStatus,
    });

    const updated = await db.exchangeRequest.update({
      where: { id },
      data: {
        walletAddress: nextWallet,
        walletAsset: nextAsset,
        walletNetwork: nextNetwork,
        comment: input.comment || null,
        managerNotes: input.managerNotes || null,
        attentionReasons: asJson(reasons),
        requiresAttention: requiresAttention(reasons),
        ...(walletChanged
          ? {
              amlStatus: "NOT_CHECKED" as const,
              amlRiskPercent: null,
              amlProvider: null,
              amlCheckedAt: null,
              founderOverrideById: null,
              founderOverrideAt: null,
              founderOverrideReason: null,
            }
          : {}),
      },
    });

    await writeAudit({
      actorUserId: staff.id,
      action: "REQUEST_NOTES_UPDATED",
      entityType: "ExchangeRequest",
      entityId: id,
      // Смена кошелька выплаты — чувствительное действие: сохраняем оба адреса
      before: walletChanged
        ? { walletAddress: current.walletAddress, walletAsset: current.walletAsset, walletNetwork: current.walletNetwork, amlStatus: current.amlStatus }
        : undefined,
      after: {
        walletAddress: walletChanged ? updated.walletAddress : Boolean(updated.walletAddress),
        ...(walletChanged ? { walletAsset: updated.walletAsset, walletNetwork: updated.walletNetwork, amlReset: true } : {}),
        hasComment: Boolean(updated.comment),
      },
    });
    refreshRequest(id);
    return { ok: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    if (error instanceof Error) {
      if (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN") {
        throw error;
      }
      throw new Error(error.message);
    }
    throw new Error("Не удалось обновить данные заявки.");
  }
}

export async function recheckAml(rawId: string) {
  try {
    const staff = await requireStaff();
    const parsedId = requestIdSchema.safeParse(rawId);
    if (!parsedId.success) {
      throw new Error("Некорректный идентификатор заявки.");
    }
    const id = parsedId.data;

    const current = await db.exchangeRequest.findUnique({ where: { id } });
    if (!current) throw new Error("Заявка не найдена.");
    if (!current.walletAddress) throw new Error("Для проверки AML необходимо указать адрес кошелька.");

    const result = await getAmlService().checkWallet({
      address: current.walletAddress,
      asset: current.walletAsset,
      network: current.walletNetwork,
      requestId: id,
    });

    const reasons = getAttentionReasons({
      phone: current.phone,
      email: current.email,
      walletAddress: current.walletAddress,
      amlStatus: result.status,
    });

    await db.$transaction(async (tx) => {
      await tx.amlCheck.create({
        data: {
          requestId: id,
          provider: result.provider,
          status: result.status,
          riskPercent: result.riskPercent == null ? null : new Prisma.Decimal(result.riskPercent),
          walletAddress: current.walletAddress,
          asset: current.walletAsset,
          network: current.walletNetwork,
          providerReference: result.providerReference,
          rawResult: result.rawResult as Prisma.InputJsonValue | undefined,
          errorCode: result.errorCode,
          checkedById: staff.id,
        },
      });
      await tx.exchangeRequest.update({
        where: { id },
        data: {
          amlStatus: result.status,
          amlRiskPercent: result.riskPercent == null ? null : new Prisma.Decimal(result.riskPercent),
          amlProvider: result.provider,
          amlCheckedAt: new Date(),
          attentionReasons: asJson(reasons),
          requiresAttention: requiresAttention(reasons),
        },
      });
    });

    await writeAudit({
      actorUserId: staff.id,
      action: "AML_RECHECKED",
      entityType: "ExchangeRequest",
      entityId: id,
      after: { provider: result.provider, status: result.status, riskPercent: result.riskPercent },
    });
    refreshRequest(id);
    return { ok: true, ...result };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    if (error instanceof Error) {
      if (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN") {
        throw error;
      }
      throw new Error(error.message);
    }
    throw new Error("Не удалось выполнить AML-проверку.");
  }
}

export async function completeRequest(rawId: string) {
  try {
    const staff = await requireStaff();
    const parsedId = requestIdSchema.safeParse(rawId);
    if (!parsedId.success) {
      throw new Error("Некорректный идентификатор заявки.");
    }
    const id = parsedId.data;

    const current = await db.exchangeRequest.findUnique({ where: { id } });
    if (!current) throw new Error("Заявка не найдена.");
    if (!canTransitionStatus(current.status, "COMPLETED")) {
      throw new Error("Нельзя перевести заявку в статус «Выполнена» из текущего состояния.");
    }

    const threshold = await getRiskThreshold();
    if (
      !canCompleteRequest({
        role: staff.role,
        riskPercent: current.amlRiskPercent?.toNumber(),
        threshold,
        hasFounderOverride: Boolean(current.founderOverrideById),
      })
    ) {
      throw new Error("Для завершения заявки с высоким риском требуется согласование учредителя (Founder Override).");
    }

    let partnerRewardDecimal: Prisma.Decimal | null = null;
    if (current.partnerId) {
      const rewardUsd = calculateRequestPartnerRewardUsd({
        giveAmount: current.giveAmount.toNumber(),
        partnerCommissionModel: current.partnerCommissionModel,
        partnerCommissionPercent: current.partnerCommissionPercent?.toNumber(),
        rateSnapshot: current.rateSnapshot,
      });
      partnerRewardDecimal = new Prisma.Decimal(rewardUsd.toFixed(8));
    }

    await db.$transaction(async (tx) => {
      // Атомарно: завершаем только если статус не изменился параллельно (защита от двойного начисления).
      const updated = await tx.exchangeRequest.updateMany({
        where: { id, status: current.status },
        data: {
          status: "COMPLETED",
          ...(partnerRewardDecimal ? { partnerRewardAmount: partnerRewardDecimal } : {}),
        },
      });
      if (updated.count === 0) {
        throw new Error("Статус заявки изменился. Обновите страницу.");
      }

      await tx.auditLog.create({
        data: {
          actorUserId: staff.id,
          action: "REQUEST_COMPLETED",
          entityType: "ExchangeRequest",
          entityId: id,
          after: {
            status: "COMPLETED",
            ...(partnerRewardDecimal
              ? { partnerId: current.partnerId, partnerRewardUsd: partnerRewardDecimal.toString() }
              : {}),
          },
        },
      });
    });

    if (current.partnerId) revalidatePath("/partner");
    refreshRequest(id);
    return { ok: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    if (error instanceof Error) {
      if (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN") {
        throw error;
      }
      throw new Error(error.message);
    }
    throw new Error("Не удалось завершить заявку.");
  }
}

export async function rejectRequest(rawId: string, rawReason: string) {
  try {
    const staff = await requireStaff();
    const parsedId = requestIdSchema.safeParse(rawId);
    if (!parsedId.success) {
      throw new Error("Некорректный идентификатор заявки.");
    }
    const id = parsedId.data;

    const parsedReason = rejectionReasonSchema.safeParse(rawReason);
    if (!parsedReason.success) {
      throw new Error(parsedReason.error.issues[0]?.message || "Укажите причину отклонения (от 3 символов).");
    }
    const reason = parsedReason.data;

    const current = await db.exchangeRequest.findUnique({ where: { id } });
    if (!current) throw new Error("Заявка не найдена.");
    if (!canTransitionStatus(current.status, "REJECTED")) {
      throw new Error("Нельзя отклонить заявку из текущего состояния.");
    }

    const rejected = await db.exchangeRequest.updateMany({
      where: { id, status: current.status },
      data: { status: "REJECTED", rejectionReason: reason },
    });
    if (rejected.count === 0) throw new Error("Статус заявки изменился. Обновите страницу.");
    await writeAudit({
      actorUserId: staff.id,
      action: "REQUEST_REJECTED",
      entityType: "ExchangeRequest",
      entityId: id,
      after: { status: "REJECTED", reason },
    });
    refreshRequest(id);
    return { ok: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    if (error instanceof Error) {
      if (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN") {
        throw error;
      }
      throw new Error(error.message);
    }
    throw new Error("Не удалось отклонить заявку.");
  }
}

export async function overrideHighRisk(rawId: string, rawReason: string) {
  try {
    const staff = await requireFounder();
    const parsedId = requestIdSchema.safeParse(rawId);
    if (!parsedId.success) {
      throw new Error("Некорректный идентификатор заявки.");
    }
    const id = parsedId.data;

    const parsedReason = overrideReasonSchema.safeParse(rawReason);
    if (!parsedReason.success) {
      throw new Error(parsedReason.error.issues[0]?.message || "Укажите обоснование согласования (от 3 символов).");
    }
    const reason = parsedReason.data;

    const current = await db.exchangeRequest.findUnique({ where: { id } });
    if (!current) throw new Error("Заявка не найдена.");

    const threshold = await getRiskThreshold();
    if (current.amlRiskPercent == null || current.amlRiskPercent.toNumber() <= threshold) {
      throw new Error("Согласование учредителя требуется только для заявок с превышением порога риска.");
    }

    await db.exchangeRequest.update({
      where: { id },
      data: {
        founderOverrideById: staff.id,
        founderOverrideAt: new Date(),
        founderOverrideReason: reason,
      },
    });

    await writeAudit({
      actorUserId: staff.id,
      action: "HIGH_RISK_OVERRIDE",
      entityType: "ExchangeRequest",
      entityId: id,
      after: { founderOverrideById: staff.id, reason },
    });
    refreshRequest(id);
    return { ok: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    if (error instanceof Error) {
      if (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN") {
        throw error;
      }
      throw new Error(error.message);
    }
    throw new Error("Не удалось согласовать заявку с высоким риском.");
  }
}
