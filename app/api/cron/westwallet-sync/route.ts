import { NextResponse } from "next/server";
import { getEnv } from "@/lib/config/env";
import { isIpnTokenValid } from "@/lib/payments/westwallet/ipn";
import { runWestWalletCron } from "@/lib/payments/westwallet/cron";

/**
 * Сверка WestWallet по расписанию Vercel (vercel.json → crons): входящие транзакции, просрочка заявок,
 * пополнение пула адресов. Vercel шлёт `Authorization: Bearer ${CRON_SECRET}`.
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
    const summary = await runWestWalletCron();
    if (summary.sync.error) console.warn("[WestWallet cron] sync error:", summary.sync.error);
    return NextResponse.json(summary, { headers: { "cache-control": "no-store" } });
  } catch (error) {
    console.error("[WestWallet cron] failed", error);
    return NextResponse.json({ error: "internal" }, { status: 500 });
  }
}

export const GET = handle;
export const POST = handle;
