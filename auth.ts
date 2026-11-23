import NextAuth from "next-auth";
import type { Provider } from "next-auth/providers";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import { db } from "@/lib/db";
import { normalizeEmail } from "@/lib/auth/admin-whitelist";
import { verifyPassword } from "@/lib/auth/password";
import { getEnv } from "@/lib/config/env";

const env = getEnv();

const providers: Provider[] = [
  Credentials({
    name: "Credentials",
    credentials: {
      email: { label: "Email", type: "email" },
      password: { label: "Password", type: "password" },
    },
    authorize: async (credentials) => {
      if (typeof credentials?.email !== "string" || typeof credentials?.password !== "string") return null;
      const email = normalizeEmail(credentials.email);
      const user = await db.user.findUnique({ where: { email } });
      if (!user?.isActive || !(await verifyPassword(credentials.password, user.passwordHash))) return null;
      await db.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date() } });
      return {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        sessionVersion: user.sessionVersion,
      };
    },
  }),
];

if (env.AUTH_GOOGLE_ID && env.AUTH_GOOGLE_SECRET) {
  providers.push(Google({ clientId: env.AUTH_GOOGLE_ID, clientSecret: env.AUTH_GOOGLE_SECRET }));
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: {
    strategy: "jwt",
    maxAge: env.CRM_SESSION_MAX_AGE_SECONDS ?? 8 * 60 * 60,
  },
  pages: { signIn: "/admin/login" },
  providers,
  callbacks: {
    jwt: async ({ token, user }) => {
      if (user) {
        token.id = user.id;
        token.role = user.role;
        token.sessionVersion = user.sessionVersion;
      }
      return token;
    },
    session: async ({ session, token }) => {
      if (session.user) {
        session.user.id = (token.id as string) ?? token.sub;
        session.user.role = token.role;
        session.user.sessionVersion = token.sessionVersion as number | undefined;
      }
      return session;
    },
  },
  secret: env.AUTH_SECRET ?? env.NEXTAUTH_SECRET,
});
