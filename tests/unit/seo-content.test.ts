import test from "node:test";
import assert from "node:assert/strict";
import { cashTransferSeoPage, exchangeSeoPages, homeSeoPage, type SeoLocale, type SeoPage } from "@/content/seo";
import { prepareSeoHtml } from "@/content/seo/prepare-html";
import { getAllExchangeSlugs } from "@/config/exchange-directions";

const LOCALES: SeoLocale[] = ["uk", "ru", "en"];
const pages: Array<[string, SeoPage]> = [
  ["home", homeSeoPage],
  ["cash-transfer", cashTransferSeoPage],
  ...Object.entries(exchangeSeoPages).map(([slug, page]): [string, SeoPage] => [`exchange/${slug}`, page]),
];

test("seo texts exist for every locale with meta within TZ limits", () => {
  for (const [name, page] of pages) {
    for (const locale of LOCALES) {
      const content = page[locale];
      assert.ok(content, `${name}/${locale}: no text`);
      assert.ok(content.metaTitle.length > 0 && content.metaTitle.length <= 60, `${name}/${locale}: title ${content.metaTitle.length} > 60`);
      assert.ok(content.metaDescription.length > 0 && content.metaDescription.length <= 160, `${name}/${locale}: description ${content.metaDescription.length} > 160`);
      assert.ok(content.h1.length > 0, `${name}/${locale}: empty H1`);
    }
  }
});

test("seo html is a list of sections without H1 and without the FAQ block", () => {
  for (const [name, page] of pages) {
    for (const locale of LOCALES) {
      const html = page[locale]!.html.trim();
      assert.ok(html.startsWith("<section>") && html.endsWith("</section>"), `${name}/${locale}: not sections`);
      assert.equal(html.match(/<section>/g)?.length, html.match(/<\/section>/g)?.length, `${name}/${locale}: unbalanced sections`);
      assert.doesNotMatch(html, /<h1[\s>]/, `${name}/${locale}: H1 inside html`);
      assert.doesNotMatch(html, /<h2>[^<]*(вопрос|питан|questions)/i, `${name}/${locale}: FAQ left in html`);
    }
  }
});

test("seo faq is filled and has plain-text answers", () => {
  for (const [name, page] of pages) {
    for (const locale of LOCALES) {
      const faqs = page[locale]!.faqs;
      assert.ok(faqs.length >= 3, `${name}/${locale}: only ${faqs.length} FAQ items`);
      for (const faq of faqs) {
        assert.ok(faq.question.trim() && faq.answer.trim(), `${name}/${locale}: empty FAQ item`);
        assert.doesNotMatch(faq.answer, /</, `${name}/${locale}: HTML in FAQ answer`);
      }
    }
  }
});

test("internal links in seo texts point to the same locale", () => {
  for (const [name, page] of pages) {
    for (const locale of LOCALES) {
      const hrefs = [...page[locale]!.html.matchAll(/href="https:\/\/lama-cash\.com([^"]*)"/g)].map((m) => m[1]);
      for (const path of hrefs) {
        if (locale === "uk") assert.doesNotMatch(path, /^\/(ru|en)(\/|$)/, `${name}/uk: ${path}`);
        else assert.match(path, new RegExp(`^/${locale}(/|$)`), `${name}/${locale}: ${path}`);
      }
    }
  }
});

test("seo exchange pages exist in the exchange directions config", () => {
  const slugs = new Set(getAllExchangeSlugs());
  for (const slug of Object.keys(exchangeSeoPages)) {
    assert.ok(slugs.has(slug), `unknown exchange slug ${slug}`);
  }
});

test("prepareSeoHtml makes site links relative, opens external links in a new tab and wraps tables", () => {
  const html = prepareSeoHtml(
    '<p><a href="https://lama-cash.com/ru/verify-manager">a</a> <a href="https://t.me/lama_cash">b</a></p><table><tr><td>x</td></tr></table>',
  );
  assert.match(html, /<a href="\/ru\/verify-manager">a<\/a>/);
  assert.match(html, /<a href="https:\/\/t\.me\/lama_cash" target="_blank" rel="noopener noreferrer">b<\/a>/);
  assert.match(html, /<div class="seo-table"><table>.*<\/table><\/div>/);
});
