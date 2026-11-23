import "server-only";

import nodemailer from "nodemailer";
import { getEnv } from "@/lib/config/env";

type Alert = { requestId: string; text: string; subject?: string };

async function sendTelegram(alert: Alert): Promise<boolean> {
  const env = getEnv();
  const ids = env.TELEGRAM_MANAGER_CHAT_IDS?.split(",").map((id) => id.trim()).filter(Boolean) ?? [];
  if (!env.TELEGRAM_BOT_TOKEN || ids.length === 0) {
    console.info(`[CRM notification] Telegram skipped for ${alert.requestId}: optional credentials are not configured`);
    return false;
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), env.TELEGRAM_API_TIMEOUT_MS ?? 5000);
  try {
    const results = await Promise.all(ids.map(async (chatId) => {
      const response = await fetch(`https://api.telegram.org/bot${env.TELEGRAM_BOT_TOKEN}/sendMessage`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ chat_id: chatId, text: alert.text, disable_web_page_preview: true }),
        signal: controller.signal,
      });
      return response.ok;
    }));
    return results.some(Boolean);
  } catch (error) {
    console.warn(`[CRM notification] Telegram failed for ${alert.requestId}`, error instanceof Error ? error.message : "unknown");
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

async function sendEmail(alert: Alert): Promise<boolean> {
  const env = getEnv();
  const recipients = env.CRM_ALERT_EMAIL_TO?.split(",").map((email) => email.trim()).filter(Boolean) ?? [];
  if (!env.SMTP_HOST || !env.SMTP_USER || !env.SMTP_PASSWORD || !env.SMTP_FROM || recipients.length === 0) {
    console.info(`[CRM notification] Email skipped for ${alert.requestId}: optional SMTP credentials are not configured`);
    return false;
  }
  try {
    const transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT ?? 587,
      secure: env.SMTP_SECURE === "true",
      auth: { user: env.SMTP_USER, pass: env.SMTP_PASSWORD },
    });
    await transporter.sendMail({ from: env.SMTP_FROM, to: recipients, subject: alert.subject ?? "Новая заявка Lama Cash", text: alert.text });
    return true;
  } catch (error) {
    console.warn(`[CRM notification] Email failed for ${alert.requestId}`, error instanceof Error ? error.message : "unknown");
    return false;
  }
}

export async function dispatchNewRequestNotification(alert: Alert): Promise<{ telegram: boolean; email: boolean }> {
  const telegram = await sendTelegram(alert);
  const email = telegram ? false : await sendEmail(alert);
  return { telegram, email };
}
