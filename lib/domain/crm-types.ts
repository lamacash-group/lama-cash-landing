import type { AmlStatus, RequestStatus, UserRole } from "@prisma/client";

export type RiskColor = "green" | "yellow" | "red";
export type AttentionReason = "MISSING_WALLET" | "MISSING_PHONE" | "MISSING_EMAIL" | "AML_REVIEW" | "AML_HIGH_RISK" | "AML_ERROR";

export type StaffRole = UserRole;
export type DomainRequestStatus = RequestStatus;
export type DomainAmlStatus = AmlStatus;
