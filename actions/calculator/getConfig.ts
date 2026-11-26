import "server-only";

import { getCalculatorConfig } from "@/lib/rates/calculator-config";
import type { CalculatorConfig } from "@/lib/rates/calculator-types";

export async function fetchLiveCalculatorConfig(): Promise<CalculatorConfig> {
  return await getCalculatorConfig();
}
