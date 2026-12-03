import { createHash, timingSafeEqual } from "node:crypto";

/**
 * Разбор и проверка IPN WestWallet. Подписи у IPN нет, поэтому три уровня защиты:
 * 1) секретный token в ipn_url; 2) IP отправителя из белого списка; 3) данные IPN не используются
 * напрямую: транзакция перечитывается через API (POST /wallet/transaction), см. lib/payments/westwallet/sync.ts.
 */

export type WestWalletIpn = {
  id: string;
  amount: string | null;
  address: string | null;
  destTag: string | null;
  label: string | null;
  currency: string | null;
  status: string | null;
  confirmations: number | null;
  txHash: string | null;
};

function field(params: URLSearchParams | Record<string, unknown>, key: string): string | null {
  const raw = params instanceof URLSearchParams ? params.get(key) : params[key];
  if (raw === null || raw === undefined) return null;
  const value = String(raw).trim();
  return value ? value : null;
}

/** Тело IPN: application/x-www-form-urlencoded (по документации), на всякий случай понимаем и JSON. */
export function parseIpnBody(body: string, contentType: string | null): WestWalletIpn | null {
  let params: URLSearchParams | Record<string, unknown>;
  if (contentType?.includes("application/json")) {
    try {
      const parsed: unknown = JSON.parse(body);
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) return null;
      params = parsed as Record<string, unknown>;
    } catch {
      return null;
    }
  } else {
    params = new URLSearchParams(body);
  }

  const id = field(params, "id");
  if (!id || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null;
  const confirmations = field(params, "blockchain_confirmations");
  return {
    id,
    amount: field(params, "amount"),
    address: field(params, "address"),
    destTag: field(params, "dest_tag"),
    label: field(params, "label"),
    currency: field(params, "currency")?.toUpperCase() ?? null,
    status: field(params, "status")?.toLowerCase() ?? null,
    confirmations: confirmations !== null && /^\d+$/.test(confirmations) ? Number(confirmations) : null,
    txHash: field(params, "blockchain_hash"),
  };
}

/**
 * IP клиента. На Vercel x-forwarded-for выставляет платформа (клиентское значение перезаписывается),
 * первый адрес — исходный. x-real-ip как запасной вариант.
 */
export function clientIpFromHeaders(headers: Headers): string | null {
  const forwarded = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = forwarded || headers.get("x-real-ip")?.trim() || null;
  if (!ip) return null;
  // IPv4-mapped IPv6 (::ffff:45.155.121.88) → IPv4
  return ip.startsWith("::ffff:") ? ip.slice(7) : ip;
}

export function isIpAllowed(ip: string | null, allowed: string[] | "any"): boolean {
  if (allowed === "any") return true;
  return ip !== null && allowed.includes(ip);
}

function digest(value: string): Buffer {
  return createHash("sha256").update(value, "utf8").digest();
}

/** Сравнение за постоянное время: хешируем, чтобы длины совпадали. */
export function isIpnTokenValid(token: string | null, secrets: string[]): boolean {
  if (!token || secrets.length === 0) return false;
  const provided = digest(token);
  let ok = false;
  for (const secret of secrets) {
    if (timingSafeEqual(provided, digest(secret))) ok = true;
  }
  return ok;
}
