"use server";

import { AuthError } from "next-auth";
import { signIn, signOut } from "@/auth";
import { isRedirectError } from "@/lib/auth/action-utils";

export type PartnerLoginState = {
  error?: string;
  success?: boolean;
};

/** Вход в ЛК партнёра. Провайдер Credentials с portal="partner" пускает только роль PARTNER. */
export async function partnerLoginAction(formData: FormData): Promise<PartnerLoginState> {
  const emailRaw = formData.get("email");
  const passwordRaw = formData.get("password");
  if (typeof emailRaw !== "string" || typeof passwordRaw !== "string" || !emailRaw.trim() || !passwordRaw) {
    return { error: "Заполните email и пароль." };
  }

  try {
    await signIn("credentials", {
      email: emailRaw.trim().toLowerCase(),
      password: passwordRaw,
      portal: "partner",
      redirect: false,
    });
    return { success: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    if (error instanceof AuthError) {
      return { error: "Неверный email или пароль, либо аккаунт партнёра неактивен." };
    }
    return { error: "Не удалось выполнить вход. Попробуйте позже." };
  }
}

export async function partnerLogoutAction() {
  await signOut({ redirect: false });
  return { ok: true };
}
