/**
 * Типы и форматирование фида направлений (JSON и XML BestChange/Obmify). Чистый модуль без БД.
 */

export type FeedCurrency = {
  code: string;
  ticker: string;
  /** Базовый тикер для сумм в фиде: USDT для USDTTRC20. */
  symbol: string;
  label: string;
  name: string;
  assetCategory: string;
  network: string | null;
  minAmount: number | null;
  maxAmount: number | null;
  reserve: number | null;
  /** Метки фида валюты (verifying, cardverify, delivery…). */
  feedParams: string[];
};

export type FeedCity = { code: string; name: string; country: string };

export type FeedDirection = {
  from: string;
  to: string;
  /** Код города для направлений с наличными. */
  city: string | null;
  /** Курс в нотации BestChange: in единиц from = out единиц to; меньшая сторона равна 1. */
  in: number;
  out: number;
  /** Сколько to за 1 from, после комиссии. */
  rate: number;
  feePercent: number;
  /** Резерв валюты to. */
  reserve: number | null;
  /** Границы суммы в валюте from. */
  minAmount: number | null;
  maxAmount: number | null;
  /** Ссылка на калькулятор с подставленным направлением. */
  url: string;
  /** Метки <param>: manual + метки валют направления (lib/rates/feed-params.ts). */
  params: string[];
};

export type ExchangeFeed = {
  generatedAt: string;
  ratesSource: string;
  currencies: FeedCurrency[];
  cities: FeedCity[];
  directions: FeedDirection[];
};

export function significant(value: number, digits = 8): number {
  if (!Number.isFinite(value) || value === 0) return 0;
  return Number(value.toPrecision(digits));
}

/** BestChange: если за 1 from дают меньше 1 to, курс записывается как «N from = 1 to». */
export function toInOut(rate: number): { in: number; out: number } {
  if (rate >= 1) return { in: 1, out: significant(rate) };
  return { in: significant(1 / rate), out: 1 };
}

function escapeXml(value: string): string {
  return value.replace(/[<>&'"]/g, (ch) => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", "'": "&apos;", '"': "&quot;" })[ch]!);
}

/** Формат XML-экспорта курсов BestChange/Obmify. */
export function renderFeedXml(feed: ExchangeFeed): string {
  const symbolByCode = new Map(feed.currencies.map((c) => [c.code, c.symbol]));
  const items = feed.directions.map((d) => {
    const symbol = escapeXml(symbolByCode.get(d.from) ?? d.from);
    const lines = [
      `    <from>${escapeXml(d.from)}</from>`,
      `    <to>${escapeXml(d.to)}</to>`,
      `    <in>${d.in}</in>`,
      `    <out>${d.out}</out>`,
    ];
    if (d.reserve !== null) lines.push(`    <amount>${d.reserve}</amount>`);
    if (d.minAmount !== null) lines.push(`    <minamount>${d.minAmount} ${symbol}</minamount>`);
    if (d.maxAmount !== null) lines.push(`    <maxamount>${d.maxAmount} ${symbol}</maxamount>`);
    const params = d.params.length ? d.params : ["manual"];
    lines.push(`    <param>${escapeXml(params.join(", "))}</param>`);
    if (d.city) lines.push(`    <city>${escapeXml(d.city)}</city>`);
    return `  <item>\n${lines.join("\n")}\n  </item>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<rates>\n${items.join("\n")}\n</rates>\n`;
}
