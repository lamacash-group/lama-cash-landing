import "server-only";

import { db } from "@/lib/db";
import { minDepositFor } from "@/lib/payments/westwallet/client";
import { applyMinDepositFloor } from "@/lib/payments/westwallet/min-deposit";
import { currencies as fallbackCurrencies, locations as fallbackLocations } from "@/lib/data/calculator-mocks";
import type { CalculatorConfig } from "@/lib/rates/calculator-types";
import type { Currency, Location } from "@/lib/data/calculator-mocks";
import {
  DEFAULT_BASE_CATEGORIES,
  type BaseCategoriesConfig,
  type AssetCategory,
} from "@/lib/rates/fee-calculator";
import { sortCitiesForDisplay } from "@/lib/rates/location-names";

export type { CalculatorConfig } from "@/lib/rates/calculator-types";

function mapFallbackAssetCategory(ticker: string, category: string): AssetCategory {
  const t = ticker.toUpperCase();
  if (["USD", "EUR", "UAH", "PLN", "GBP", "CZK"].includes(t)) return "CASH";
  if (["WISE", "REVOLUT", "PAYPAL", "PAYONEER", "SEPA", "ZEN", "MONOBANK"].includes(t)) return "PAYMENT";
  if (category === "Банки" || category === "Платіжні системи") return "PAYMENT";
  return "CRYPTO";
}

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
      exchangeCode: location.exchangeCode,
    };
  });

  return {
    currencies: fallbackCurrencies.map((c) => ({
      ...c,
      assetCategory: mapFallbackAssetCategory(c.ticker, c.category),
    })),
    locations,
    rules: [],
    baseCategories: { ...DEFAULT_BASE_CATEGORIES },
  };
}

export async function getCalculatorBaseCategories(): Promise<BaseCategoriesConfig> {
  try {
    const categoriesSetting = await db.systemSetting.findUnique({
      where: { key: "calculator_base_categories" },
    });

    let baseCategories: BaseCategoriesConfig = { ...DEFAULT_BASE_CATEGORIES };
    if (categoriesSetting?.value && typeof categoriesSetting.value === "object") {
      const v = categoriesSetting.value as Partial<BaseCategoriesConfig>;
      const pick = (key: keyof BaseCategoriesConfig, fallback: number) =>
        typeof v[key] === "number" ? Math.max(0, v[key]) : fallback;
      const cryptoPayment = pick("CRYPTO_PAYMENT", DEFAULT_BASE_CATEGORIES.CRYPTO_PAYMENT);
      baseCategories = {
        CRYPTO_TO_CASH: pick("CRYPTO_TO_CASH", DEFAULT_BASE_CATEGORIES.CRYPTO_TO_CASH),
        CASH_TO_CRYPTO: pick("CASH_TO_CRYPTO", DEFAULT_BASE_CATEGORIES.CASH_TO_CRYPTO),
        CRYPTO_PAYMENT: cryptoPayment,
        // Настройка сохранена до разделения категорий: оставляем прежнюю общую ставку,
        // чтобы цены не поменялись молча. Founder меняет её в /admin/calculator.
        PAYMENT_TO_CRYPTO: pick("PAYMENT_TO_CRYPTO", cryptoPayment),
        CRYPTO_TO_CRYPTO: pick("CRYPTO_TO_CRYPTO", DEFAULT_BASE_CATEGORIES.CRYPTO_TO_CRYPTO),
      };
    }

    return baseCategories;
  } catch {
    return { ...DEFAULT_BASE_CATEGORIES };
  }
}

export async function getCalculatorConfig(): Promise<CalculatorConfig> {
  try {
    const [currencies, locations, rules, baseCategories] = await Promise.all([
      db.calculatorCurrency.findMany({ where: { isActive: true }, orderBy: { ticker: "asc" } }),
      db.calculatorCity.findMany({
        where: { isActive: true, country: { isActive: true } },
        include: { country: true },
      }),
      db.commissionRule.findMany({ where: { isActive: true }, orderBy: { updatedAt: "desc" } }),
      getCalculatorBaseCategories(),
    ]);

    if (!currencies.length || !locations.length) return fallbackCalculatorConfig();
    const tickerById = new Map(currencies.map((currency) => [currency.id, currency.ticker]));

    return {
      currencies: currencies.map((currency) => ({
        id: currency.id,
        ticker: currency.ticker,
        name: currency.name,
        category: currency.category as Currency["category"],
        assetCategory: currency.assetCategory,
        iconPlaceholderColor: currency.iconPlaceholderColor,
        iconPath: currency.iconPath ?? undefined,
        rateTicker: currency.rateTicker ?? undefined,
        network: currency.network ?? undefined,
        exchangeCode: currency.exchangeCode ?? undefined,
        // Не ниже минимального депозита WestWallet, даже если в БД стоит меньше или пусто
        minAmount: applyMinDepositFloor(currency.minAmount?.toNumber() ?? null, minDepositFor(currency)),
        maxAmount: currency.maxAmount?.toNumber() ?? null,
        reserve: currency.reserve?.toNumber() ?? null,
        feedParams: currency.feedParams,
      })),
      locations: sortCitiesForDisplay(locations.map((l) => ({ ...l, countryName: l.country.name }))).map((location) => ({
        id: location.id,
        city: location.name,
        cityRu: location.nameRu ?? undefined,
        cityEn: location.nameEn ?? undefined,
        country: location.country.name,
        countryRu: location.country.nameRu ?? undefined,
        countryEn: location.country.nameEn ?? undefined,
        sortOrder: location.sortOrder,
        countryId: location.countryId,
        countrySlug: location.country.slug,
        category: location.country.category as Location["category"],
        iconPlaceholderColor: location.country.iconPlaceholderColor,
        iconPath: location.country.iconPath ?? undefined,
        exchangeCode: location.exchangeCode ?? undefined,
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
      baseCategories,
    };
  } catch (error) {
    console.warn("Calculator config unavailable; using static fallback", error instanceof Error ? error.message : "unknown");
    return fallbackCalculatorConfig();
  }
}

export async function getCalculatorAdminData() {
  const [currencies, countries, cities, rules, baseCategories] = await Promise.all([
    db.calculatorCurrency.findMany({ orderBy: { ticker: "asc" } }),
    db.calculatorCountry.findMany({ orderBy: { name: "asc" } }),
    db.calculatorCity.findMany({
      include: { country: true },
      orderBy: [{ country: { name: "asc" } }, { name: "asc" }],
    }),
    db.commissionRule.findMany({
      include: {
        currency: true,
        country: true,
        city: true,
        giveCurrency: true,
        getCurrency: true,
      },
      orderBy: { updatedAt: "desc" },
    }),
    getCalculatorBaseCategories(),
  ]);

  return { currencies, countries, cities, rules, baseCategories };
}
