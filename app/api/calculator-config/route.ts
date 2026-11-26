import { NextResponse } from "next/server";
import { getCalculatorConfig } from "@/lib/rates/calculator-config";
import { getServerRates } from "@/lib/rates/rate-service";

export const dynamic = "force-dynamic";

export async function GET() {
  const [ratesData, config] = await Promise.all([
    getServerRates(),
    getCalculatorConfig(),
  ]);

  return NextResponse.json(
    {
      rates: ratesData.rates,
      ratesSource: ratesData.source,
      config,
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        Pragma: "no-cache",
      },
    }
  );
}
