import { NextResponse, after } from "next/server";
import { getEnv } from "@/lib/config/env";
import { isIpnTokenValid } from "@/lib/payments/westwallet/ipn";
import { runWestWalletPoolTopUp, runWestWalletSync } from "@/lib/payments/westwallet/cron";

/**
 * Сверка WestWallet: входящие транзакции, просрочка заявок, пополнение пула адресов.
 * Страховка на случай потерянного IPN, когда клиент уже закрыл страницу заявки.
 *
 * Кто вызывает (оба шлют `Authorization: Bearer ${CRON_SECRET}`):
 * - cron-job.org раз в 2–5 минут — основной планировщик, Vercel Hobby чаще раза в сутки не разрешает;
 * - Vercel Cron раз в сутки (vercel.json) — запасной.
 *
 * Ответ: 200 — сверка прошла; 502 — нет связи с WestWallet (прокси, ключ, белый список IP), чтобы
 * cron-job.org прислал оповещение о сбое. Пул пополняется после ответа (after): у cron-job.org таймаут 30 с.
 * Локально: curl -H "Authorization: Bearer <CRON_SECRET>" http://localhost:3000/api/cron/westwallet-sync
 * (без CRON_SECRET в dev маршрут открыт, в production — закрыт).
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

function authorized(request: Request): boolean {
  const secret = getEnv().CRON_SECRET;
  if (!secret) return process.env.NODE_ENV !== "production";
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : null;
  return isIpnTokenValid(token, [secret]);
}

async function handle(request: Request) {
  if (!authorized(request)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  try {
    const summary = await runWestWalletSync();
    after(async () => {
      const pool = await runWestWalletPoolTopUp();
      if ("error" in pool) console.warn("[WestWallet cron] pool:", pool.error);
    });
    if (summary.sync.error) {
      console.warn("[WestWallet cron] sync error:", summary.sync.error);
      return NextResponse.json(
        { ...summary, error: "westwallet_unreachable" },
        { status: 502, headers: { "cache-control": "no-store" } },
      );
    }
    return NextResponse.json({ ...summary, pool: "scheduled" }, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("[WestWallet cron] failed", error);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
