/**
 * Лимиты суммы обмена и резервы. Чистые функции без зависимостей: одна и та же логика
 * работает в калькуляторе /rates, в POST /api/exchange-requests и в XML-фиде.
 *
 * Модель:
 * - minAmount/maxAmount задаются в единицах самой валюты и действуют на обе стороны:
 *   когда клиент её отдаёт (ограничение на сумму «отдаю») и когда получает (на сумму «получаю»);
 * - reserve: сколько этой валюты мы можем выдать, ограничивает сумму «получаю».
 * Итоговые границы направления выражаются в валюте «отдаю».
 */

export type CurrencyLimits = {
  minAmount?: number | null;
  maxAmount?: number | null;
  reserve?: number | null;
};

export type PairLimits = {
  /** Минимум в валюте «отдаю»; null = без ограничения. */
  minGive: number | null;
  /** Максимум в валюте «отдаю»; null = без ограничения. */
  maxGive: number | null;
  /** Резерв валюты «получаю»; null = не задан. */
  reserve: number | null;
  /** false, если направление сейчас невозможно (резерв 0 или минимум больше максимума). */
  available: boolean;
};

export type AmountLimitViolation =
  | { code: "BELOW_MIN"; limit: number }
  | { code: "ABOVE_MAX"; limit: number }
  | { code: "UNAVAILABLE" };

function positiveOrNull(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : null;
}

/**
 * @param effectiveRate сколько единиц «получаю» клиент получает за 1 единицу «отдаю» с учётом комиссии.
 */
export function resolvePairLimits(give: CurrencyLimits, get: CurrencyLimits, effectiveRate: number): PairLimits {
  const rateOk = Number.isFinite(effectiveRate) && effectiveRate > 0;
  const toGive = (getAmount: number | null) => (getAmount === null || !rateOk ? null : getAmount / effectiveRate);

  const mins = [positiveOrNull(give.minAmount), toGive(positiveOrNull(get.minAmount))].filter(
    (v): v is number => v !== null,
  );
  const reserve = positiveOrNull(get.reserve);
  const maxes = [positiveOrNull(give.maxAmount), toGive(positiveOrNull(get.maxAmount)), toGive(reserve)].filter(
    (v): v is number => v !== null,
  );

  const minGive = mins.length ? Math.max(...mins) : null;
  const maxGive = maxes.length ? Math.min(...maxes) : null;
  const available = rateOk && maxGive !== 0 && !(minGive !== null && maxGive !== null && minGive > maxGive);

  return { minGive, maxGive, reserve, available };
}

/** Небольшой допуск: граница, пересчитанная через курс, не должна отсекать сумму из-за float-хвоста. */
const EPSILON = 1e-9;

export function checkAmountLimits(amount: number, limits: PairLimits): AmountLimitViolation | null {
  if (!limits.available) return { code: "UNAVAILABLE" };
  if (limits.minGive !== null && amount < limits.minGive * (1 - EPSILON)) return { code: "BELOW_MIN", limit: limits.minGive };
  if (limits.maxGive !== null && amount > limits.maxGive * (1 + EPSILON)) return { code: "ABOVE_MAX", limit: limits.maxGive };
  return null;
}

/** Округление границы для показа клиенту: минимум вверх, максимум вниз, чтобы показанная сумма проходила проверку. */
export function roundLimit(value: number, direction: "up" | "down"): number {
  const decimals = value >= 100 ? 2 : value >= 1 ? 4 : 8;
  const factor = 10 ** decimals;
  const scaled = value * factor;
  return (direction === "up" ? Math.ceil(scaled - 1e-6) : Math.floor(scaled + 1e-6)) / factor;
}

/** Курс «получаю за 1 отдаю» после комиссии. rateValue = giveRateInUsd / getRateInUsd. */
export function effectiveRate(rateValue: number, feePercent: number): number {
  return rateValue * Math.max(0, 1 - feePercent / 100);
}
