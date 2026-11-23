import "server-only";

import { db } from "@/lib/db";
import { currencies as fallbackCurrencies, locations as fallbackLocations } from "@/lib/data/calculator-mocks";
import type { CalculatorConfig } from "@/lib/rates/calculator-types";
import type { Currency, Location } from "@/lib/data/calculator-mocks";
export type { CalculatorConfig } from "@/lib/rates/calculator-types";

export function fallbackCalculatorConfig(): CalculatorConfig {
  const countryIds = new Map<string, string>();
  const locations = fallbackLocations.map((location) => {
    const countryId = countryIds.get(location.country) ?? `fallback-country-${location.country}`;
    countryIds.set(location.country, countryId);
    return {
      id: location.id,
      city: location.city,
      country: location.country,
      countryId,
      countrySlug: location.country.toLowerCase().replace(/\s+/g, "-"),
      category: location.category,
      iconPlaceholderColor: location.iconPlaceholderColor,
      iconPath: location.iconPath,
    };
  });
  return {
    currencies: fallbackCurrencies,
    locations,
    rules: [],
  };
}

export async function getCalculatorConfig(): Promise<CalculatorConfig> {
  try {
    const [currencies, locations, rules] = await Promise.all([
      db.calculatorCurrency.findMany({ where: { isActive: true }, orderBy: { ticker: "asc" } }),
      db.calculatorCity.findMany({ where: { isActive: true, country: { isActive: true } }, include: { country: true }, orderBy: [{ country: { name: "asc" } }, { name: "asc" }] }),
      db.commissionRule.findMany({ where: { isActive: true }, orderBy: { updatedAt: "desc" } }),
    ]);
    if (!currencies.length || !locations.length) return fallbackCalculatorConfig();
    const tickerById = new Map(currencies.map((currency) => [currency.id, currency.ticker]));
    return {
      currencies: currencies.map((currency) => ({ id: currency.id, ticker: currency.ticker, name: currency.name, category: currency.category as Currency["category"], iconPlaceholderColor: currency.iconPlaceholderColor, iconPath: currency.iconPath ?? undefined })),
      locations: locations.map((location) => ({
        id: location.id,
        city: location.name,
        country: location.country.name,
        countryId: location.countryId,
        countrySlug: location.country.slug,
        category: location.country.category as Location["category"],
        iconPlaceholderColor: location.country.iconPlaceholderColor,
        iconPath: location.country.iconPath ?? undefined,
      })),
      rules: rules.map((rule) => ({
        id: rule.id,
        currencyId: tickerById.get(rule.currencyId) ?? rule.currencyId,
        countryId: rule.countryId,
        cityId: rule.cityId,
        side: rule.side,
        giveCurrencyId: rule.giveCurrencyId ? tickerById.get(rule.giveCurrencyId) ?? rule.giveCurrencyId : null,
        getCurrencyId: rule.getCurrencyId ? tickerById.get(rule.getCurrencyId) ?? rule.getCurrencyId : null,
        feePercent: rule.feePercent.toNumber(),
        isActive: rule.isActive,
      })),
    };
  } catch (error) {
    console.warn("Calculator config unavailable; using static fallback", error instanceof Error ? error.message : "unknown");
    return fallbackCalculatorConfig();
  }
}

export async function getCalculatorAdminData() {
  const [currencies, countries, cities, rules] = await Promise.all([
    db.calculatorCurrency.findMany({ orderBy: { ticker: "asc" } }),
    db.calculatorCountry.findMany({ orderBy: { name: "asc" } }),
    db.calculatorCity.findMany({ include: { country: true }, orderBy: [{ country: { name: "asc" } }, { name: "asc" }] }),
    db.commissionRule.findMany({ include: { currency: true, country: true, city: true, giveCurrency: true, getCurrency: true }, orderBy: { updatedAt: "desc" } }),
  ]);
  return { currencies, countries, cities, rules };
}
