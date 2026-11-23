import type { DefaultSession } from "next-auth";
import type { UserRole } from "@prisma/client";

declare module "@auth/core/types" {
  interface User {
    id?: string;
    role?: UserRole;
    sessionVersion?: number;
  }

  interface Session {
    user: {
      id?: string;
      role?: UserRole;
      sessionVersion?: number;
    } & DefaultSession["user"];
  }
}

declare module "@auth/core/jwt" {
  interface JWT {
    id?: string;
    role?: UserRole;
    sessionVersion?: number;
  }
}

declare module "next-auth" {
  interface User {
    id?: string;
    role?: UserRole;
    sessionVersion?: number;
  }

  interface Session {
    user: {
      id?: string;
      role?: string;
    } & DefaultSession["user"];
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id?: string;
    role?: UserRole;
    sessionVersion?: number;
  }
}
