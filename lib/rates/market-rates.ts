/**
 * Разбор ответов провайдеров курсов. Здесь нет сетевых вызовов и `server-only`,
 * поэтому логику можно проверять юнит-тестами.
 *
 * Все курсы считаются «в долларах за 1 единицу» (как в DEFAULT_RATES), а USDT = 1 USD:
 * биржи котируют крипту и гривну именно к USDT, так же считают конкуренты.
 */

export const WHITEBIT_TICKER_URL = "https://whitebit.com/api/v2/public/ticker";

type WhiteBitTickerRow = {
  tradingPairs?: string;
  lastPrice?: string;
  lowestAsk?: string;
  highestBid?: string;
  tradesEnabled?: boolean;
};

/** Пары WhiteBIT, из которых берём курс: тикер → (пара, true если пара котируется как USDT_XXX). */
const WHITEBIT_PAIRS: Record<string, { pair: string; inverted: boolean }> = {
  BTC: { pair: "BTC_USDT", inverted: false },
  ETH: { pair: "ETH_USDT", inverted: false },
  TRX: { pair: "TRX_USDT", inverted: false },
  // USDT_UAH: гривен за 1 USDT, поэтому курс гривны в долларах = 1 / mid
  UAH: { pair: "USDT_UAH", inverted: true },
  EUR: { pair: "USDT_EUR", inverted: true },
};

export const WHITEBIT_TICKERS = Object.keys(WHITEBIT_PAIRS);

function positive(value: unknown): number | null {
  const n = typeof value === "string" ? Number(value) : typeof value === "number" ? value : NaN;
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Середина стакана (bid+ask)/2. Если одной стороны нет, берём цену последней сделки.
 * Если спред аномальный (>3%), стакан пустой или сломан, и строку лучше пропустить,
 * чем показать клиенту курс по одинокой заявке.
 */
export function midPrice(row: WhiteBitTickerRow): number | null {
  if (row.tradesEnabled === false) return null;
  const bid = positive(row.highestBid);
  const ask = positive(row.lowestAsk);
  if (bid && ask) {
    if (ask < bid || (ask - bid) / bid > 0.03) return null;
    return (bid + ask) / 2;
  }
  return positive(row.lastPrice);
}

/** Возвращает курсы в USD за единицу для тех тикеров, что удалось разобрать. */
export function parseWhiteBitTicker(payload: unknown): Record<string, number> {
  const rows: unknown =
    payload && typeof payload === "object" && "result" in payload ? (payload as { result: unknown }).result : payload;
  if (!Array.isArray(rows)) return {};

  const byPair = new Map<string, WhiteBitTickerRow>();
  for (const row of rows as WhiteBitTickerRow[]) {
    if (row && typeof row.tradingPairs === "string") byPair.set(row.tradingPairs, row);
  }

  const rates: Record<string, number> = {};
  for (const [ticker, { pair, inverted }] of Object.entries(WHITEBIT_PAIRS)) {
    const row = byPair.get(pair);
    const mid = row ? midPrice(row) : null;
    if (mid) rates[ticker] = inverted ? 1 / mid : mid;
  }
  return rates;
}

/** CoinGecko отдаёт цены в USD; переводим их в USDT, чтобы не смешивать базы с WhiteBIT. */
export function parseCoinGeckoPrices(payload: unknown): Record<string, number> {
  if (!payload || typeof payload !== "object") return {};
  const data = payload as Record<string, { usd?: number } | undefined>;
  const tether = positive(data.tether?.usd) ?? 1;
  const rates: Record<string, number> = {};
  const ids: Record<string, string> = { BTC: "bitcoin", ETH: "ethereum", TRX: "tron" };
  for (const [ticker, id] of Object.entries(ids)) {
    const usd = positive(data[id]?.usd);
    if (usd) rates[ticker] = usd / tether;
  }
  return rates;
}
