import "server-only";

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

export async function requireStaff(): Promise<CurrentStaff> {
  const session = await auth();
  const id = session?.user?.id;
  if (!id) throw new Error("UNAUTHORIZED");

  const user = await db.user.findUnique({ where: { id } });
  if (!user || !user.isActive || user.sessionVersion !== (session.user.sessionVersion ?? -1)) {
    throw new Error("UNAUTHORIZED");
  }
  return { id: user.id, email: user.email, name: user.name, role: user.role, sessionVersion: user.sessionVersion };
}

export async function requireFounder(): Promise<CurrentStaff> {
  const user = await requireStaff();
  if (user.role !== "FOUNDER") throw new Error("FORBIDDEN");
  return user;
}
