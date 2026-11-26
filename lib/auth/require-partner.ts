import "server-only";

import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { db } from "@/lib/db";

export type CurrentPartner = {
  userId: string;
  partnerId: string;
  email: string;
  name: string;
  code: string;
};

export type PartnerAuthCheckResult =
  | { ok: true; partner: CurrentPartner }
  | { ok: false; reason: "unauthenticated" | "inactive" | "session_version_mismatch" | "not_partner" };

/**
 * Проверка сессии ЛК партнёра: пользователь активен, sessionVersion совпадает с БД,
 * роль PARTNER и привязанный Partner активен. Сотрудники CRM сюда не проходят.
 */
export async function verifyCurrentPartner(): Promise<PartnerAuthCheckResult> {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) return { ok: false, reason: "unauthenticated" };

  const user = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
      sessionVersion: true,
      partner: { select: { id: true, code: true, isActive: true } },
    },
  });

  if (!user || !user.isActive) return { ok: false, reason: "inactive" };
  if (user.sessionVersion !== (session.user.sessionVersion ?? -1)) {
    return { ok: false, reason: "session_version_mismatch" };
  }
  if (user.role !== "PARTNER") return { ok: false, reason: "not_partner" };
  if (!user.partner || !user.partner.isActive) return { ok: false, reason: "inactive" };

  return {
    ok: true,
    partner: {
      userId: user.id,
      partnerId: user.partner.id,
      email: user.email,
      name: user.name,
      code: user.partner.code,
    },
  };
}

/** Для страниц и layout ЛК партнёра: при сбое — чистый redirect. */
export async function requirePagePartner(): Promise<CurrentPartner> {
  const check = await verifyCurrentPartner();
  if (!check.ok) {
    if (check.reason === "not_partner") redirect("/admin");
    redirect("/partner/login?reason=session_expired");
  }
  return check.partner;
}

/** Для Server Actions ЛК партнёра: при сбое бросает UNAUTHORIZED. */
export async function requirePartner(): Promise<CurrentPartner> {
  const check = await verifyCurrentPartner();
  if (!check.ok) throw new Error("UNAUTHORIZED");
  return check.partner;
}
