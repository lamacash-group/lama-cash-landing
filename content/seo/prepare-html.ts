const SITE_HOSTS = new Set(["lama-cash.com", "www.lama-cash.com"]);

/**
 * Готовит HTML SEO-текста к выводу, не меняя сам текст:
 * - ссылки на lama-cash.com становятся относительными (на превью и в dev не уводят на прод);
 * - внешние ссылки открываются в новой вкладке (требование ТЗ к перелинковке);
 * - таблицы оборачиваются в контейнер с горизонтальной прокруткой для мобильных.
 */
export function prepareSeoHtml(html: string): string {
    return html
        .replace(/<a href="([^"]+)">/g, (_match, href: string) => {
            let url: URL;
            try {
                url = new URL(href);
            } catch {
                return `<a href="${href}">`;
            }
            if (SITE_HOSTS.has(url.hostname)) {
                return `<a href="${url.pathname}${url.search}${url.hash}">`;
            }
            return `<a href="${href}" target="_blank" rel="noopener noreferrer">`;
        })
        .replace(/<table>/g, '<div class="seo-table"><table>')
        .replace(/<\/table>/g, "</table></div>");
}
