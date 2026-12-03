/**
 * Коды валют и городов (стандарт Obmify/BestChange) и разбор GET-параметров калькулятора.
 * Чистые функции: используются страницей /rates (server) и фидом.
 */

type CodedCurrency = {
  ticker: string;
  rateTicker?: string | null;
  network?: string | null;
  exchangeCode?: string | null;
};

type CodedLocation = {
  id: string;
  city: string;
  exchangeCode?: string | null;
};

/** Ключ в таблице курсов: USDT для USDTTRC20 и USDTERC20. */
export function rateKeyOf(currency: CodedCurrency): string {
  return (currency.rateTicker || currency.ticker).toUpperCase();
}

/** Подпись в UI: «USDT TRC20», «BTC». */
export function currencyLabel(currency: CodedCurrency): string {
  const base = currency.rateTicker || currency.ticker;
  return currency.network ? `${base} ${currency.network}` : base;
}

/**
 * Пересчёт суммы в другую валюту с сохранением стоимости в USD (курсы — цена 1 единицы в USD).
 * 1000 USDT → BTC даст ~0.018, а не 1000 BTC. null, если курса нет. Округление для поля ввода.
 */
export function convertAmountKeepingUsd(amount: number, fromUsd: number | undefined, toUsd: number | undefined): string | null {
  if (!(amount > 0) || !fromUsd || !toUsd || fromUsd <= 0 || toUsd <= 0) return null;
  const converted = (amount * fromUsd) / toUsd;
  return String(converted >= 100 ? Math.round(converted) : Number(converted.toPrecision(4)));
}

function norm(value: string): string {
  return value.trim().toUpperCase().replace(/[\s_-]+/g, "");
}

/**
 * Ищет валюту по коду Obmify (USDTTRC20), внутреннему тикеру или базовому тикеру (USDT → первая сеть).
 */
export function findCurrencyByCode<T extends CodedCurrency>(code: string | null | undefined, currencies: T[]): T | undefined {
  if (!code) return undefined;
  const wanted = norm(code);
  if (!wanted) return undefined;
  return (
    currencies.find((c) => c.exchangeCode && norm(c.exchangeCode) === wanted) ??
    currencies.find((c) => norm(c.ticker) === wanted) ??
    currencies.find((c) => norm(`${c.rateTicker || c.ticker}${c.network ?? ""}`) === wanted) ??
    pickDefaultNetwork(currencies.filter((c) => norm(rateKeyOf(c)) === wanted))
  );
}

/** «USDT» без сети: позиция без сети, иначе TRC20 (самая ходовая и дешёвая), иначе первая. */
function pickDefaultNetwork<T extends CodedCurrency>(candidates: T[]): T | undefined {
  return (
    candidates.find((c) => !c.network) ??
    candidates.find((c) => c.network?.toUpperCase() === "TRC20") ??
    candidates[0]
  );
}

export function findLocationByCode<T extends CodedLocation>(code: string | null | undefined, locations: T[]): T | undefined {
  if (!code) return undefined;
  const wanted = norm(code);
  if (!wanted) return undefined;
  return (
    locations.find((l) => l.exchangeCode && norm(l.exchangeCode) === wanted) ??
    locations.find((l) => norm(l.id) === wanted) ??
    locations.find((l) => norm(l.city) === wanted)
  );
}

/** Obmify передаёт наличные с городом в коде: CASHUSD_C_KIEV → { code: CASHUSD, city: KIEV }. */
export function splitCityCode(raw: string): { code: string; city: string | null } {
  const match = /^(.+?)_C_([A-Za-z0-9-]+)$/i.exec(raw.trim());
  return match ? { code: match[1], city: match[2] } : { code: raw.trim(), city: null };
}

export type CalculatorPreset = {
  giveTicker?: string;
  getTicker?: string;
  locationId?: string;
  amount?: string;
};

type SearchValue = string | string[] | undefined;

function first(value: SearchValue): string | undefined {
  const v = Array.isArray(value) ? value[0] : value;
  return typeof v === "string" && v.length <= 64 ? v : undefined;
}

/**
 * ?from=USDTTRC20&to=CASHUSD_C_KIEV&amount=1000 (город также можно передать как ?city=KIEV).
 * Неизвестные коды молча игнорируются: калькулятор откроется со значениями по умолчанию.
 */
export function resolveCalculatorPreset<C extends CodedCurrency, L extends CodedLocation>(
  params: Record<string, SearchValue>,
  currencies: C[],
  locations: L[],
): CalculatorPreset {
  const preset: CalculatorPreset = {};
  let cityCode = first(params.city) ?? null;

  const from = first(params.from) ?? first(params.cur_from);
  const to = first(params.to) ?? first(params.cur_to);

  if (from) {
    const parsed = splitCityCode(from);
    cityCode ??= parsed.city;
    preset.giveTicker = findCurrencyByCode(parsed.code, currencies)?.ticker;
  }
  if (to) {
    const parsed = splitCityCode(to);
    cityCode ??= parsed.city;
    preset.getTicker = findCurrencyByCode(parsed.code, currencies)?.ticker;
  }
  if (preset.giveTicker && preset.giveTicker === preset.getTicker) delete preset.getTicker;

  preset.locationId = findLocationByCode(cityCode, locations)?.id;

  const amount = first(params.amount)?.replace(",", ".");
  if (amount && /^\d{1,15}(?:\.\d{1,12})?$/.test(amount) && Number(amount) > 0) preset.amount = amount;

  return Object.fromEntries(Object.entries(preset).filter(([, v]) => v !== undefined)) as CalculatorPreset;
}
