"use server";

import { getServerRates } from "@/lib/rates/rate-service";

export async function getExchangeRates() {
  try {
    return (await getServerRates()).rates;
  } catch (error) {
    console.error("Помилка завантаження курсів", error);
    return null;
  }
}
