/**
 * SEO-тексты посадочных страниц из ТЗ сеошника (таблица «lama-cash.com - OnPage»).
 *
 * Тексты приходят готовым HTML («HTML для CMS») и вставляются как есть.
 * FAQ из текста вынесен в `faqs`: его рисует аккордеон страницы и разметка FAQPage,
 * поэтому в `html` секции FAQ нет. H1 тоже отдельно, в `html` его нет.
 */
export type SeoLocale = "uk" | "ru" | "en";

export interface SeoFaqItem {
    question: string;
    answer: string;
}

export interface SeoPageContent {
    /** Полный <title>, уже с брендом: в metadata отдаётся как `title.absolute`. */
    metaTitle: string;
    metaDescription: string;
    h1: string;
    /** Тело текста: `<section>`-блоки с h2/h3, p, ul/ol, table, a, strong. */
    html: string;
    faqs: SeoFaqItem[];
}

/** Локаль без текста = страница работает по-старому. */
export type SeoPage = Partial<Record<SeoLocale, SeoPageContent>>;
