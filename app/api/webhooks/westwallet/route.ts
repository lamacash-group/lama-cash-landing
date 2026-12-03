import { NextResponse } from "next/server";
import { getWestWalletConfig } from "@/lib/payments/westwallet/client";
import { clientIpFromHeaders, isIpAllowed, isIpnTokenValid, parseIpnBody } from "@/lib/payments/westwallet/ipn";
import { IpnRejectedError, processWestWalletIpn } from "@/lib/payments/westwallet/sync";
import { describeWestWalletError, WestWalletApiError } from "@/lib/payments/westwallet/types";

/**
 * IPN WestWallet о входящих транзакциях. Адрес вида
 *   ${SITE_URL}/api/webhooks/westwallet?token=${WESTWALLET_IPN_SECRET}
 * зашивается в адрес при генерации (lib/payments/westwallet/pool.ts).
 *
 * Ответы: 200 — обработано (или осознанно проигнорировано), 401/403 — чужой запрос,
 * 500 — ошибка API WestWallet при перепроверке: пусть повторят, а если нет — подберёт сверка по расписанию.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 30;

function text(body: string, status: number) {
  return new NextResponse(body, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });
}

export async function POST(request: Request) {
  const config = getWestWalletConfig();
  if (!config.ready) return text("disabled", 503);

  const url = new URL(request.url);
  if (!isIpnTokenValid(url.searchParams.get("token"), config.ipnSecrets)) return text("unauthorized", 401);

  const ip = clientIpFromHeaders(request.headers);
  if (!isIpAllowed(ip, config.ipnAllowedIps)) {
    console.warn(`[WestWallet] IPN from not allowed IP ${ip ?? "unknown"}`);
    return text("forbidden", 403);
  }

  const raw = await request.text();
  if (raw.length > 16_384) return text("payload too large", 413);
  const ipn = parseIpnBody(raw, request.headers.get("content-type"));
  if (!ipn) return text("bad request", 400);

  try {
    const result = await processWestWalletIpn(ipn);
    return NextResponse.json({ ok: true, status: result.status, ...(result.status !== "ignored" ? { match: result.match } : {}) });
  } catch (error) {
    if (error instanceof IpnRejectedError) {
      console.warn(`[WestWallet] IPN ${ipn.id} rejected: ${error.reason}`);
      // Транзакции нет в API: тело IPN поддельное или устаревшее, повторять бессмысленно
      return text("rejected", 400);
    }
    const reason = describeWestWalletError(error);
    console.error(`[WestWallet] IPN ${ipn.id} failed: ${reason}`, error instanceof WestWalletApiError ? "" : error);
    return text("retry later", 500);
  }
}

export function GET() {
  return text("method not allowed", 405);
}
