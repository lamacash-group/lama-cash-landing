import RatesHero from "@/components/Rates/RatesHero";
import {routing} from "@/app/i18n/routing";
import {Metadata} from "next";
import {setRequestLocale} from "next-intl/server";
import {getCanonicalUrl, getAlternateLanguages} from "@/lib/seo";
import {getCalculatorConfig} from "@/lib/rates/calculator-config";
import {resolveCalculatorPreset} from "@/lib/rates/currency-codes";

export const dynamic = "force-dynamic";

type Props = {
    params: Promise<{ locale: string }>;
    searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export function generateStaticParams() {
    return routing.locales.map((locale) => ({locale}));
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
    const resolvedParams = await params;
    const locale = resolvedParams.locale;
    setRequestLocale(locale);

    const titles: Record<string, string> = {
        uk: 'Калькулятор обміну валют LAMA CASH - актуальні курси',
        ru: 'Калькулятор обмена валют LAMA CASH - актуальные курсы',
        en: 'LAMA CASH Currency Exchange Calculator - Current Rates'
    };

    const descriptions: Record<string, string> = {
        uk: 'Розрахуйте вигоду обміну USDT, BTC, ETH на готівку або сервіси Wise, Revolut, PayPal. Швидкий та зручний калькулятор LAMA CASH.',
        ru: 'Рассчитайте выгоду обмена USDT, BTC, ETH на наличные или сервисы Wise, Revolut, PayPal. Быстрый и удобный калькулятор LAMA CASH.',
        en: 'Calculate the benefit of exchanging USDT, BTC, ETH for cash or services like Wise, Revolut, PayPal. Fast and convenient LAMA CASH calculator.'
    };

    const title = titles[locale] || titles['uk'];
    const description = descriptions[locale] || descriptions['uk'];
    const canonical = getCanonicalUrl(locale, '/rates');

    return {
        title,
        description,
        alternates: {
            canonical,
            languages: getAlternateLanguages('/rates'),
        },
        openGraph: {
            title,
            description,
            url: canonical,
            siteName: "LAMA CASH",
            type: "website",
            locale: locale === "ru" ? "ru_RU" : locale === "en" ? "en_US" : "uk_UA",
            images: [
                {
                    url: "/og/og-image.png",
                    width: 1200,
                    height: 630,
                    alt: title,
                },
            ],
        },
        twitter: {
            card: "summary_large_image",
            title,
            description,
            images: ["/og/og-image.png"],
        },
    };
}

export default async function CalculatorPage({params, searchParams}: Props) {
    const {locale} = await params;
    setRequestLocale(locale);
    const [calculatorConfig, query] = await Promise.all([getCalculatorConfig(), searchParams]);

    // Переход с Obmify: ?from=USDTTRC20&to=CASHUSD_C_KIEV&amount=1000&ref=obmify
    // (ref обрабатывают proxy.ts и ReferralTracker, здесь только направление, город и сумма).
    const preset = resolveCalculatorPreset(query, calculatorConfig.currencies, calculatorConfig.locations);

    return (
        <RatesHero
            calculatorConfig={calculatorConfig}
            initialGiveTicker={preset.giveTicker}
            initialGetTicker={preset.getTicker}
            initialLocationId={preset.locationId}
            initialAmount={preset.amount}
        />
    );
}
