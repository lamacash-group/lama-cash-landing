import type {SeoLocale, SeoPage, SeoPageContent} from "./types";
import home from "./pages/home";
import usdtToUsdCash from "./pages/exchange-usdt-to-usd-cash";
import usdCashToUsdt from "./pages/exchange-usd-cash-to-usdt";
import paypalToUsdt from "./pages/exchange-paypal-to-usdt";
import payoneerToUsdt from "./pages/exchange-payoneer-to-usdt";

export type {SeoFaqItem, SeoLocale, SeoPage, SeoPageContent} from "./types";

/** Тексты страниц /exchange/[slug] по slug из config/exchange-directions.ts. */
export const exchangeSeoPages: Record<string, SeoPage> = {
    "usdt-to-usd-cash": usdtToUsdCash,
    "usd-cash-to-usdt": usdCashToUsdt,
    "paypal-to-usdt": paypalToUsdt,
    "payoneer-to-usdt": payoneerToUsdt,
};

export const homeSeoPage: SeoPage = home;

function pick(page: SeoPage | undefined, locale: string): SeoPageContent | undefined {
    return page?.[locale as SeoLocale];
}

export function getExchangeSeo(slug: string, locale: string): SeoPageContent | undefined {
    return pick(exchangeSeoPages[slug], locale);
}

export function getHomeSeo(locale: string): SeoPageContent | undefined {
    return pick(homeSeoPage, locale);
}
