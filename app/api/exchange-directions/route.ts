import { NextResponse } from "next/server";
import { buildExchangeFeed } from "@/lib/rates/exchange-feed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Публичный справочник: валюты (коды Obmify, сети, лимиты, резервы), города с кодами
 * и все доступные направления с курсом, комиссией и границами суммы.
 * Те же данные, что в /export/rates.xml, но в JSON.
 */
export async function GET() {
  try {
    const feed = await buildExchangeFeed();
    return NextResponse.json(feed, {
      headers: { "Cache-Control": "public, max-age=0, s-maxage=30, stale-while-revalidate=30" },
    });
  } catch (error) {
    console.error("exchange-directions failed", error);
    return NextResponse.json(
      { error: { code: "INTERNAL_ERROR", message: "Не удалось получить направления обмена" } },
      { status: 500 },
    );
  }
}
