import "server-only";

import { redirect } from "next/navigation";
import { auth } from "@/auth";
import { db } from "@/lib/db";
import type { UserRole } from "@prisma/client";

export type CurrentStaff = {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  sessionVersion: number;
};

export type StaffAuthCheckResult =
  | { ok: true; staff: CurrentStaff }
  | { ok: false; reason: "unauthenticated" | "inactive" | "session_version_mismatch" | "forbidden" | "not_staff" };

const STAFF_ROLES: ReadonlySet<UserRole> = new Set<UserRole>(["MANAGER", "FOUNDER"]);

export async function verifyCurrentStaff(options?: { requireFounder?: boolean }): Promise<StaffAuthCheckResult> {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) {
    return { ok: false, reason: "unauthenticated" };
  }

  const user = await db.user.findUnique({
    where: { id },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      isActive: true,
      sessionVersion: true,
    },
  });

  if (!user || !user.isActive) {
    return { ok: false, reason: "inactive" };
  }

  if (user.sessionVersion !== (session.user.sessionVersion ?? -1)) {
    return { ok: false, reason: "session_version_mismatch" };
  }

  // Партнёры (role PARTNER) никогда не считаются сотрудниками CRM.
  if (!STAFF_ROLES.has(user.role)) {
    return { ok: false, reason: "not_staff" };
  }

  if (options?.requireFounder && user.role !== "FOUNDER") {
    return { ok: false, reason: "forbidden" };
  }

  return {
    ok: true,
    staff: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      sessionVersion: user.sessionVersion,
    },
  };
}

export async function requirePageStaff(): Promise<CurrentStaff> {
  const check = await verifyCurrentStaff();
  if (!check.ok) {
    if (check.reason === "not_staff") {
      redirect("/partner");
    }
    redirect("/admin/login?reason=session_expired");
  }
  return check.staff;
}

export async function requirePageFounder(): Promise<CurrentStaff> {
  const check = await verifyCurrentStaff({ requireFounder: true });
  if (!check.ok) {
    if (check.reason === "forbidden") {
      redirect("/admin");
    }
    if (check.reason === "not_staff") {
      redirect("/partner");
    }
    redirect("/admin/login?reason=session_expired");
  }
  return check.staff;
}

export async function requireStaff(): Promise<CurrentStaff> {
  const check = await verifyCurrentStaff();
  if (!check.ok) {
    throw new Error("UNAUTHORIZED");
  }
  return check.staff;
}

export async function requireFounder(): Promise<CurrentStaff> {
  const check = await verifyCurrentStaff({ requireFounder: true });
  if (!check.ok) {
    if (check.reason === "forbidden") {
      throw new Error("FORBIDDEN");
    }
    throw new Error("UNAUTHORIZED");
  }
  return check.staff;
}
