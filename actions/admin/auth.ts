"use server";

import { AuthError } from "next-auth";
import { signIn, signOut } from "@/auth";

export type LoginActionState = {
  error?: string;
  success?: boolean;
};

export async function loginWithCredentialsAction(
  _prevState: LoginActionState | null,
  formData: FormData
): Promise<LoginActionState> {
  const emailRaw = formData.get("email");
  const passwordRaw = formData.get("password");

  if (typeof emailRaw !== "string" || typeof passwordRaw !== "string") {
    return { error: "Заполните email и пароль." };
  }

  const email = emailRaw.trim().toLowerCase();
  const password = passwordRaw;

  if (!email || !password) {
    return { error: "Заполните email и пароль." };
  }

  try {
    await signIn("credentials", {
      email,
      password,
      portal: "admin",
      redirect: false,
    });
    return { success: true };
  } catch (error) {
    if (error instanceof AuthError) {
      if (error.type === "CredentialsSignin") {
        return { error: "Invalid email or password." };
      }
      return { error: "Access denied: invalid or inactive staff account." };
    }
    // In NextAuth v5 some redirect signals or internal errors should be rethrown if they are redirects
    const maybeDigest = (error as { digest?: string })?.digest;
    if (typeof maybeDigest === "string" && maybeDigest.startsWith("NEXT_REDIRECT")) {
      throw error;
    }
    return { error: "Invalid email or password." };
  }
}

export async function adminLogoutAction() {
  await signOut({ redirect: false });
  return { ok: true };
}
