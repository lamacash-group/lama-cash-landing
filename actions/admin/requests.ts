"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireFounder, requireStaff } from "@/lib/auth/require-staff";
import { writeAudit } from "@/lib/audit/audit-service";
import { getAmlService } from "@/lib/aml/aml-service";
import { getAttentionReasons, canCompleteRequest, canTransitionStatus, requiresAttention } from "@/lib/domain/policy";
import { getRiskThreshold, asJson } from "@/lib/requests";
import { overrideReasonSchema, rejectionReasonSchema, requestIdSchema, requestNotesSchema } from "@/lib/validation/admin";
import { Prisma } from "@prisma/client";

function refreshRequest(id: string) {
  revalidatePath("/admin");
  revalidatePath(`/admin/requests/${id}`);
}

export async function claimRequest(rawId: string) {
  const staff = await requireStaff();
  const id = requestIdSchema.parse(rawId);
  const result = await db.exchangeRequest.updateMany({
    where: { id, status: "NEW", assignedToId: null },
    data: { status: "IN_PROGRESS", assignedToId: staff.id },
  });
  if (result.count === 0) throw new Error("REQUEST_ALREADY_ASSIGNED_OR_NOT_NEW");
  await writeAudit({ actorUserId: staff.id, action: "REQUEST_CLAIMED", entityType: "ExchangeRequest", entityId: id, after: { assignedToId: staff.id, status: "IN_PROGRESS" } });
  refreshRequest(id);
  return { ok: true };
}

export async function updateRequestNotes(rawId: string, rawInput: unknown) {
  const staff = await requireStaff();
  const id = requestIdSchema.parse(rawId);
  const input = requestNotesSchema.parse(rawInput);
  const current = await db.exchangeRequest.findUnique({ where: { id } });
  if (!current) throw new Error("REQUEST_NOT_FOUND");
  const amlStatus = current.amlStatus;
  const reasons = getAttentionReasons({ phone: current.phone, email: current.email, walletAddress: input.walletAddress, amlStatus });
  const updated = await db.exchangeRequest.update({
    where: { id },
    data: {
      walletAddress: input.walletAddress || null,
      walletAsset: input.walletAsset || null,
      walletNetwork: input.walletNetwork || null,
      comment: input.comment || null,
      managerNotes: input.managerNotes || null,
      attentionReasons: asJson(reasons),
      requiresAttention: requiresAttention(reasons),
    },
  });
  await writeAudit({ actorUserId: staff.id, action: "REQUEST_NOTES_UPDATED", entityType: "ExchangeRequest", entityId: id, after: { walletAddress: Boolean(updated.walletAddress), hasComment: Boolean(updated.comment) } });
  refreshRequest(id);
  return { ok: true };
}

export async function recheckAml(rawId: string) {
  const staff = await requireStaff();
  const id = requestIdSchema.parse(rawId);
  const current = await db.exchangeRequest.findUnique({ where: { id } });
  if (!current) throw new Error("REQUEST_NOT_FOUND");
  if (!current.walletAddress) throw new Error("WALLET_REQUIRED_FOR_AML");
  const result = await getAmlService().checkWallet({ address: current.walletAddress, asset: current.walletAsset, network: current.walletNetwork, requestId: id });
  const reasons = getAttentionReasons({ phone: current.phone, email: current.email, walletAddress: current.walletAddress, amlStatus: result.status });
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
  await writeAudit({ actorUserId: staff.id, action: "AML_RECHECKED", entityType: "ExchangeRequest", entityId: id, after: { provider: result.provider, status: result.status, riskPercent: result.riskPercent } });
  refreshRequest(id);
  return { ok: true, ...result };
}

export async function completeRequest(rawId: string) {
  const staff = await requireStaff();
  const id = requestIdSchema.parse(rawId);
  const current = await db.exchangeRequest.findUnique({ where: { id } });
  if (!current) throw new Error("REQUEST_NOT_FOUND");
  if (!canTransitionStatus(current.status, "COMPLETED")) throw new Error("INVALID_STATUS_TRANSITION");
  const threshold = await getRiskThreshold();
  if (!canCompleteRequest({ role: staff.role, riskPercent: current.amlRiskPercent?.toNumber(), threshold, hasFounderOverride: Boolean(current.founderOverrideById) })) throw new Error("FOUNDER_APPROVAL_REQUIRED");
  await db.exchangeRequest.update({ where: { id }, data: { status: "COMPLETED" } });
  await writeAudit({ actorUserId: staff.id, action: "REQUEST_COMPLETED", entityType: "ExchangeRequest", entityId: id, after: { status: "COMPLETED" } });
  refreshRequest(id);
  return { ok: true };
}

export async function rejectRequest(rawId: string, rawReason: string) {
  const staff = await requireStaff();
  const id = requestIdSchema.parse(rawId);
  const reason = rejectionReasonSchema.parse(rawReason);
  const current = await db.exchangeRequest.findUnique({ where: { id } });
  if (!current) throw new Error("REQUEST_NOT_FOUND");
  if (!canTransitionStatus(current.status, "REJECTED")) throw new Error("INVALID_STATUS_TRANSITION");
  await db.exchangeRequest.update({ where: { id }, data: { status: "REJECTED", rejectionReason: reason } });
  await writeAudit({ actorUserId: staff.id, action: "REQUEST_REJECTED", entityType: "ExchangeRequest", entityId: id, after: { status: "REJECTED", reason } });
  refreshRequest(id);
  return { ok: true };
}

export async function overrideHighRisk(rawId: string, rawReason: string) {
  const staff = await requireFounder();
  const id = requestIdSchema.parse(rawId);
  const reason = overrideReasonSchema.parse(rawReason);
  const current = await db.exchangeRequest.findUnique({ where: { id } });
  if (!current) throw new Error("REQUEST_NOT_FOUND");
  const threshold = await getRiskThreshold();
  if (current.amlRiskPercent == null || current.amlRiskPercent.toNumber() <= threshold) throw new Error("OVERRIDE_ONLY_FOR_HIGH_RISK");
  await db.exchangeRequest.update({ where: { id }, data: { founderOverrideById: staff.id, founderOverrideAt: new Date(), founderOverrideReason: reason } });
  await writeAudit({ actorUserId: staff.id, action: "HIGH_RISK_OVERRIDE", entityType: "ExchangeRequest", entityId: id, after: { founderOverrideById: staff.id, reason } });
  refreshRequest(id);
  return { ok: true };
}
