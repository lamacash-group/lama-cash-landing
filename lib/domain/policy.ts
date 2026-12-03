import type { AmlStatus, RequestStatus, UserRole } from "@prisma/client";
import type { AttentionReason, RiskColor } from "./crm-types";

export function getRiskColor(riskPercent: number | null | undefined, threshold: number): RiskColor {
  if (riskPercent == null) return "yellow";
  if (riskPercent > threshold) return "red";
  if (riskPercent <= threshold * 0.5) return "green";
  return "yellow";
}

export function getAttentionReasons(input: {
  phone?: string | null;
  email?: string | null;
  walletAddress?: string | null;
  amlStatus: AmlStatus;
}): AttentionReason[] {
  const reasons: AttentionReason[] = [];
  if (!input.walletAddress?.trim()) reasons.push("MISSING_WALLET");
  if (!input.phone?.trim()) reasons.push("MISSING_PHONE");
  if (!input.email?.trim()) reasons.push("MISSING_EMAIL");
  if (input.amlStatus === "REVIEW") reasons.push("AML_REVIEW");
  if (input.amlStatus === "HIGH_RISK") reasons.push("AML_HIGH_RISK");
  if (input.amlStatus === "ERROR") reasons.push("AML_ERROR");
  return reasons;
}

export function requiresAttention(reasons: AttentionReason[]): boolean {
  return (reasons.includes("MISSING_PHONE") && reasons.includes("MISSING_EMAIL")) ||
    reasons.includes("AML_REVIEW") || reasons.includes("AML_HIGH_RISK") || reasons.includes("AML_ERROR");
}

export function canCompleteRequest(input: {
  role: UserRole;
  riskPercent?: number | null;
  threshold: number;
  hasFounderOverride: boolean;
}): boolean {
  if (input.riskPercent == null || input.riskPercent <= input.threshold) return true;
  return input.hasFounderOverride;
}

/**
 * Матрица переходов. Клиентские переходы (оплатил, отменил, истёк срок) описаны в lib/requests/order-flow.ts,
 * здесь же они перечислены, чтобы матрица оставалась полной.
 * EXPIRED → IN_PROGRESS: платёж пришёл после срока, оператор подтверждает его вручную.
 */
const transitions: Record<RequestStatus, RequestStatus[]> = {
  NEW: ["IN_PROGRESS", "REJECTED", "CANCELLED"],
  AWAITING_PAYMENT: ["PAYMENT_CHECK", "IN_PROGRESS", "REJECTED", "CANCELLED", "EXPIRED"],
  PAYMENT_CHECK: ["IN_PROGRESS", "REJECTED"],
  IN_PROGRESS: ["COMPLETED", "REJECTED"],
  EXPIRED: ["IN_PROGRESS", "REJECTED"],
  COMPLETED: [],
  REJECTED: [],
  CANCELLED: [],
};

/** Статусы, из которых оператор подтверждает получение оплаты (→ IN_PROGRESS). */
export const PAYMENT_CONFIRMABLE_STATUSES: RequestStatus[] = ["NEW", "AWAITING_PAYMENT", "PAYMENT_CHECK", "EXPIRED"];

export function isFinalStatus(status: RequestStatus): boolean {
  return transitions[status].length === 0;
}

export function canTransitionStatus(from: RequestStatus, to: RequestStatus): boolean {
  return transitions[from].includes(to);
}

export function canManageTeam(role: UserRole): boolean {
  return role === "FOUNDER";
}
