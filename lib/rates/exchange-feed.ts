import "server-only";

import { getCalculatorConfig } from "@/lib/rates/calculator-config";
import type { CalculatorCurrencyData, CalculatorLocationData } from "@/lib/rates/calculator-types";
import { rateKeyOf, currencyLabel } from "@/lib/rates/currency-codes";
import { calculateExchangeWithFee } from "@/lib/rates/fee-calculator";
import { effectiveRate, resolvePairLimits, roundLimit } from "@/lib/rates/limits";
import { getServerRates } from "@/lib/rates/rate-service";
import { getCanonicalUrl } from "@/lib/seo";
import { significant, toInOut, type ExchangeFeed, type FeedDirection } from "@/lib/rates/feed-format";
import { directionFeedParams, sanitizeFeedParams } from "@/lib/rates/feed-params";

export { renderFeedXml, type ExchangeFeed } from "@/lib/rates/feed-format";

/**
 * Все направления, которые мы реально можем провести:
 * - обе валюты активны и имеют код Obmify;
 * - хотя бы одна сторона крипта (наличные ↔ платёжки и фиат ↔ фиат в фид не идут);
 * - есть живой курс по обоим тикерам (захардкоженные DEFAULT_RATES не публикуем);
 * - лимиты и резерв допускают обмен.
 * Направления с наличными разворачиваются по городам, у которых задан код.
 * Комиссия считается той же функцией, что и в калькуляторе, с учётом правил страны/города.
 */
export async function buildExchangeFeed(): Promise<ExchangeFeed> {
  const [{ rates, source, tickerSources }, config] = await Promise.all([getServerRates(), getCalculatorConfig()]);

  const currencies = config.currencies.filter((c): c is CalculatorCurrencyData & { exchangeCode: string } =>
    Boolean(c.exchangeCode),
  );
  const cities = config.locations.filter((l): l is CalculatorLocationData & { exchangeCode: string } =>
    Boolean(l.exchangeCode),
  );
  const ratesUrl = getCanonicalUrl("uk", "/rates");

  const directions: FeedDirection[] = [];

  for (const give of currencies) {
    for (const get of currencies) {
      if (give.ticker === get.ticker) continue;
      const giveCat = give.assetCategory ?? "CRYPTO";
      const getCat = get.assetCategory ?? "CRYPTO";
      if (giveCat !== "CRYPTO" && getCat !== "CRYPTO") continue;

      const giveKey = rateKeyOf(give);
      const getKey = rateKeyOf(get);
      const live = (key: string) => key in rates && tickerSources[key] !== "default";
      if (!live(giveKey) || !live(getKey)) continue;

      const hasCash = giveCat === "CASH" || getCat === "CASH";
      const scopes: Array<(CalculatorLocationData & { exchangeCode: string }) | null> = hasCash ? cities : [null];

      for (const city of scopes) {
        const fee = calculateExchangeWithFee({
          amount: 1,
          // В CalculatorConfig правила ключуются тикерами (как в клиентском калькуляторе), не id из БД
          giveCurrencyId: give.ticker,
          getCurrencyId: get.ticker,
          giveRateInUsd: rates[giveKey],
          getRateInUsd: rates[getKey],
          countryId: city?.countryId ?? null,
          cityId: city?.id ?? null,
          rules: config.rules,
          baseCategories: config.baseCategories,
          giveAssetCategory: giveCat,
          getAssetCategory: getCat,
        });
        const rate = effectiveRate(fee.rateValue, fee.feePercent);
        if (!(rate > 0)) continue;

        const limits = resolvePairLimits(give, get, rate);
        if (!limits.available) continue;

        const query = new URLSearchParams({ from: give.exchangeCode, to: get.exchangeCode });
        if (city) query.set("city", city.exchangeCode);

        directions.push({
          from: give.exchangeCode,
          to: get.exchangeCode,
          city: city?.exchangeCode ?? null,
          ...toInOut(rate),
          rate: significant(rate),
          feePercent: fee.feePercent,
          reserve: limits.reserve,
          minAmount: limits.minGive !== null ? roundLimit(limits.minGive, "up") : null,
          maxAmount: limits.maxGive !== null ? roundLimit(limits.maxGive, "down") : null,
          url: `${ratesUrl}?${query.toString()}`,
          params: directionFeedParams(give.feedParams, get.feedParams),
        });
      }
    }
  }

  return {
    generatedAt: new Date().toISOString(),
    ratesSource: source,
    currencies: currencies.map((c) => ({
      code: c.exchangeCode,
      ticker: c.ticker,
      symbol: rateKeyOf(c),
      label: currencyLabel(c),
      name: c.name,
      assetCategory: c.assetCategory ?? "CRYPTO",
      network: c.network ?? null,
      minAmount: c.minAmount ?? null,
      maxAmount: c.maxAmount ?? null,
      reserve: c.reserve ?? null,
      feedParams: sanitizeFeedParams(c.feedParams),
    })),
    cities: cities.map((l) => ({ code: l.exchangeCode, name: l.city, country: l.country })),
    directions,
  };
}
