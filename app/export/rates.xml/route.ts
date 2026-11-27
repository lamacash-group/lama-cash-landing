import { buildExchangeFeed, renderFeedXml } from "@/lib/rates/exchange-feed";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Живой XML-фид курсов для Obmify/BestChange: курсы с биржи, комиссии из матрицы v2
 * (с правилами страны/города), резервы и лимиты из /admin/calculator.
 */
export async function GET() {
  try {
    const xml = renderFeedXml(await buildExchangeFeed());
    return new Response(xml, {
      status: 200,
      headers: {
        "Content-Type": "application/xml; charset=utf-8",
        "Cache-Control": "public, max-age=0, s-maxage=30, stale-while-revalidate=30",
        "X-Robots-Tag": "noindex",
      },
    });
  } catch (error) {
    console.error("rates.xml generation failed", error);
    return new Response('<?xml version="1.0" encoding="UTF-8"?>\n<rates></rates>\n', {
      status: 503,
      headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "no-store" },
    });
  }
}
