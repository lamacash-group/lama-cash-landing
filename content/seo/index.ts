import type {SeoLocale, SeoPage, SeoPageContent} from "./types";
import home from "./pages/home";
import usdtToUsdCash from "./pages/exchange-usdt-to-usd-cash";
import usdCashToUsdt from "./pages/exchange-usd-cash-to-usdt";
import paypalToUsdt from "./pages/exchange-paypal-to-usdt";
import payoneerToUsdt from "./pages/exchange-payoneer-to-usdt";
import revolutTopUp from "./pages/exchange-revolut";
import wiseTopUp from "./pages/exchange-wise";
import cashTransfer from "./pages/cash-transfer";

export type {SeoFaqItem, SeoLocale, SeoPage, SeoPageContent} from "./types";

/** Тексты страниц /exchange/[slug] по slug из config/exchange-directions.ts. */
export const exchangeSeoPages: Record<string, SeoPage> = {
    "usdt-to-usd-cash": usdtToUsdCash,
    "usd-cash-to-usdt": usdCashToUsdt,
    "paypal-to-usdt": paypalToUsdt,
    "payoneer-to-usdt": payoneerToUsdt,
    revolut: revolutTopUp,
    wise: wiseTopUp,
};

export const homeSeoPage: SeoPage = home;

/** Отдельная страница /cash-transfer (перестановка наличных), без калькулятора. */
export const cashTransferSeoPage: SeoPage = cashTransfer;

function pick(page: SeoPage | undefined, locale: string): SeoPageContent | undefined {
    return page?.[locale as SeoLocale];
}

export function getExchangeSeo(slug: string, locale: string): SeoPageContent | undefined {
    return pick(exchangeSeoPages[slug], locale);
}

export function getHomeSeo(locale: string): SeoPageContent | undefined {
    return pick(homeSeoPage, locale);
}

export function getCashTransferSeo(locale: string): SeoPageContent | undefined {
    return pick(cashTransferSeoPage, locale);
}
