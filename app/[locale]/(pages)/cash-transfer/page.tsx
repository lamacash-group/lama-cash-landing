import type {Metadata} from "next";
import {notFound} from "next/navigation";
import {getTranslations, setRequestLocale} from "next-intl/server";
import {MapPin} from "lucide-react";
import {Link} from "@/app/i18n/navigation";
import {routing} from "@/app/i18n/routing";
import {ClockIcon, ShieldIcon, TelegramIcon} from "@/components/shared/Icons";
import {SectionHeading} from "@/components/shared/SectionHeading";
import {SeoArticle} from "@/components/SeoArticle";
import {getCashTransferSeo} from "@/content/seo";
import {getAlternateLanguages, getCanonicalUrl} from "@/lib/seo";

type Props = {
    params: Promise<{ locale: string }>;
};

const PATH = "/cash-transfer";

export function generateStaticParams() {
    return routing.locales.map((locale) => ({locale}));
}

export async function generateMetadata({params}: Props): Promise<Metadata> {
    const {locale} = await params;
    setRequestLocale(locale);
    const seo = getCashTransferSeo(locale);
    if (!seo) return {};

    const canonicalUrl = getCanonicalUrl(locale, PATH);

    return {
        title: {absolute: seo.metaTitle},
        description: seo.metaDescription,
        alternates: {
            canonical: canonicalUrl,
            languages: getAlternateLanguages(PATH),
        },
        openGraph: {
            title: seo.metaTitle,
            description: seo.metaDescription,
            url: canonicalUrl,
            siteName: "LAMA CASH",
            type: "website",
            locale: locale === "ru" ? "ru_RU" : locale === "en" ? "en_US" : "uk_UA",
            images: [{url: "/og/og-image.png", width: 1200, height: 630, alt: seo.metaTitle}],
        },
        twitter: {
            card: "summary_large_image",
            title: seo.metaTitle,
            description: seo.metaDescription,
            images: ["/og/og-image.png"],
        },
    };
}

/** Перестановка наличных (ТЗ №8): SEO-текст из content/seo/pages/cash-transfer.ts, без калькулятора. */
export default async function CashTransferPage({params}: Props) {
    const {locale} = await params;
    setRequestLocale(locale);

    const seo = getCashTransferSeo(locale);
    if (!seo) notFound();

    const t = await getTranslations({locale, namespace: "CashTransfer"});
    const tx = await getTranslations({locale, namespace: "ExchangeTemplate"});

    const canonicalUrl = getCanonicalUrl(locale, PATH);
    const homeUrl = getCanonicalUrl(locale, "/");

    const jsonLdData = {
        "@context": "https://schema.org",
        "@graph": [
            {
                "@type": "BreadcrumbList",
                itemListElement: [
                    {"@type": "ListItem", position: 1, name: "LAMA CASH", item: homeUrl},
                    {"@type": "ListItem", position: 2, name: seo.h1, item: canonicalUrl},
                ],
            },
            {
                "@type": "Service",
                name: seo.h1,
                serviceType: "Cash transfer",
                description: seo.metaDescription,
                provider: {"@type": "Organization", name: "LAMA CASH", url: "https://lama-cash.com"},
                areaServed: "UA",
            },
            {
                "@type": "FAQPage",
                mainEntity: seo.faqs.map((faq) => ({
                    "@type": "Question",
                    name: faq.question,
                    acceptedAnswer: {"@type": "Answer", text: faq.answer},
                })),
            },
        ],
    };

    return (
        <div className="min-h-screen overflow-hidden bg-[#e6e6e6] text-[#171717]">
            <script
                type="application/ld+json"
                dangerouslySetInnerHTML={{__html: JSON.stringify(jsonLdData)}}
            />

            <main>
                {/* Hero */}
                <div className="relative overflow-hidden bg-[linear-gradient(10.25deg,#3c157f_-9.46%,#7134c2_40.87%,#171717_93.06%)] text-white">
                    <div className="pointer-events-none absolute inset-0 opacity-40 bg-[radial-gradient(circle_at_15%_20%,rgba(199,167,255,.35),transparent_28%),radial-gradient(circle_at_85%_70%,rgba(65,180,242,.18),transparent_22%)]"/>

                    <section className="relative mx-auto max-w-7xl px-5 pb-16 pt-8 md:px-8 md:pb-24 md:pt-12">
                        <div className="mb-10 flex items-center gap-2 text-xs text-white/45">
                            <Link className="transition hover:text-white" href="/">
                                {tx("home")}
                            </Link>
                            <span>/</span>
                            <span className="text-white/75">{t("breadcrumb")}</span>
                        </div>

                        <div className="relative z-10 max-w-4xl">
                            <div className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-2 text-xs font-medium backdrop-blur-md">
                                <span className="size-2 rounded-full bg-[#5ff6ba] shadow-[0_0_16px_#5ff6ba]"/>
                                {t("badge")}
                            </div>
                            <h1 className="font-display text-[2.6rem] font-black uppercase leading-[.98] tracking-[-0.045em] sm:text-6xl md:text-7xl">
                                {seo.h1}
                            </h1>
                            <p className="mt-6 max-w-2xl text-base leading-relaxed text-white/65 md:text-lg">
                                {seo.metaDescription}
                            </p>
                            <div className="mt-8 flex flex-wrap gap-2.5">
                                <span className="flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-2.5 text-xs font-semibold backdrop-blur">
                                    <ClockIcon className="size-4 text-[#5ff6ba]"/> {t("chipUkraine")}
                                </span>
                                <span className="flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-2.5 text-xs font-semibold backdrop-blur">
                                    <ClockIcon className="size-4 text-[#b3e2ff]"/> {t("chipAbroad")}
                                </span>
                                <span className="flex items-center gap-2 rounded-full border border-white/15 bg-white/10 px-4 py-2.5 text-xs font-semibold backdrop-blur">
                                    <MapPin className="size-4 text-[#c7a7ff]"/> {t("chipCities")}
                                </span>
                            </div>
                            <a
                                className="font-display mt-10 inline-flex items-center gap-3 rounded-full bg-white px-6 py-4 text-xs font-black uppercase tracking-wider text-[#171717] transition hover:-translate-y-1 hover:shadow-xl"
                                href="https://t.me/lama_cash_manager"
                                rel="noreferrer"
                                target="_blank"
                            >
                                {tx("ctaButton")} <TelegramIcon className="size-5 text-[#41b4f2]"/>
                            </a>
                        </div>
                    </section>
                </div>

                {/* SEO Article */}
                <section className="bg-white py-20 md:py-28">
                    <div className="mx-auto grid max-w-7xl gap-12 px-5 md:px-8 lg:grid-cols-[.72fr_1.28fr] lg:gap-20">
                        <div>
                            <div className="sticky top-8">
                                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#7134c2]">
                                    {t("guideEyebrow")}
                                </p>
                                {/* Не заголовок: дублировал бы H1 страницы. */}
                                <p className="font-display mt-3 text-3xl font-black uppercase leading-[1.1] md:text-5xl">
                                    {seo.h1}
                                </p>
                                <div className="mt-8 rounded-3xl bg-[#171717] p-6 text-white">
                                    <ShieldIcon className="size-8 text-[#5ff6ba]"/>
                                    <p className="font-display mt-5 text-lg font-black uppercase">
                                        {tx("safetyCardTitle")}
                                    </p>
                                    <p className="mt-3 text-sm leading-relaxed text-white/55">
                                        {t("safetyCardText")}
                                    </p>
                                </div>
                            </div>
                        </div>

                        {/* min-w-0: иначе колонка сетки растягивается под широкую таблицу и та не скроллится */}
                        <article className="prose-lama min-w-0">
                            <SeoArticle html={seo.html}/>
                        </article>
                    </div>
                </section>

                {/* FAQ */}
                <section
                    className="bg-[linear-gradient(180deg,#472672_0%,#171717_55%)] py-20 text-white md:py-28"
                    id="faq"
                >
                    <div className="mx-auto grid max-w-7xl gap-12 px-5 md:px-8 lg:grid-cols-[.72fr_1.28fr] lg:gap-20">
                        <SectionHeading eyebrow={tx("faqEyebrow")} title={tx("faqTitle")} light/>
                        <div className="space-y-3">
                            {seo.faqs.map((faq, index) => (
                                <details
                                    className="group rounded-3xl border border-white/10 bg-white/6 p-5 backdrop-blur-md open:bg-white open:text-[#171717] md:p-6"
                                    key={faq.question}
                                    open={index === 0}
                                >
                                    <summary className="flex cursor-pointer list-none items-center justify-between gap-5 font-medium">
                                        <span>{faq.question}</span>
                                        <span className="grid size-9 shrink-0 place-items-center rounded-full border border-current/15 transition group-open:rotate-45">
                                            +
                                        </span>
                                    </summary>
                                    <p className="max-w-2xl pt-4 text-sm leading-relaxed opacity-60">
                                        {faq.answer}
                                    </p>
                                </details>
                            ))}
                        </div>
                    </div>
                </section>

                {/* Final CTA to Telegram */}
                <section className="bg-[#171717] px-5 pb-16 md:px-8 md:pb-24">
                    <div className="relative mx-auto max-w-7xl overflow-hidden rounded-[2rem] bg-[#c7a7ff] px-6 py-12 md:px-12 md:py-16">
                        <div className="absolute -right-16 -top-28 size-80 rounded-full border-[3rem] border-white/20"/>
                        <div className="relative z-10 flex flex-col items-start justify-between gap-8 lg:flex-row lg:items-end">
                            <div>
                                <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#3c157f]">
                                    {tx("ctaEyebrow")}
                                </p>
                                <h2 className="font-display mt-3 max-w-3xl text-3xl font-black uppercase leading-[1.08] md:text-5xl">
                                    {tx("ctaTitle")}
                                </h2>
                            </div>
                            <a
                                className="font-display flex shrink-0 items-center gap-3 rounded-full bg-[#171717] px-6 py-4 text-xs font-black uppercase tracking-wider text-white transition hover:-translate-y-1 hover:shadow-xl"
                                href="https://t.me/lama_cash_manager"
                                rel="noreferrer"
                                target="_blank"
                            >
                                {tx("ctaButton")} <TelegramIcon className="size-5 text-[#41b4f2]"/>
                            </a>
                        </div>
                    </div>
                </section>
            </main>
        </div>
    );
}
