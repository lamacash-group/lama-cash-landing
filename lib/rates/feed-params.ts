/**
 * Метки направления в XML-фиде Obmify/BestChange (<param>). Obmify показывает их значками в списке обменников.
 * Чистый модуль: используется фидом, валидацией и админкой валют.
 */

/** Заявки обрабатывает оператор: автоматической выплаты у нас нет, метка есть всегда. */
export const ALWAYS_FEED_PARAMS = ["manual"] as const;

export const FEED_PARAMS = ["verifying", "cardverify", "reg", "floating", "delivery"] as const;
export type FeedParam = (typeof FEED_PARAMS)[number];

/** Подписи для админки. side: к какой стороне направления метка относится. */
export const FEED_PARAM_META: Record<FeedParam, { label: string; hint: string; side: "give" | "get" | "any" }> = {
  verifying: { label: "verifying", hint: "Может потребоваться верификация (KYC/AML)", side: "any" },
  cardverify: { label: "cardverify", hint: "Карта клиента проходит верификацию (когда валюту отдают)", side: "give" },
  reg: { label: "reg", hint: "Нужна регистрация на сайте", side: "any" },
  floating: { label: "floating", hint: "Курс плавающий, фиксируется при поступлении", side: "any" },
  delivery: { label: "delivery", hint: "Возможна доставка наличных (когда валюту получают)", side: "get" },
};

export function isFeedParam(value: string): value is FeedParam {
  return (FEED_PARAMS as readonly string[]).includes(value);
}

export function sanitizeFeedParams(values: readonly string[] | null | undefined): FeedParam[] {
  const result = new Set<FeedParam>();
  for (const value of values ?? []) {
    const key = value.trim().toLowerCase();
    if (isFeedParam(key)) result.add(key);
  }
  return FEED_PARAMS.filter((param) => result.has(param));
}

/**
 * Метки направления: всегда manual + метки обеих валют, но cardverify берётся только со стороны «отдаю»,
 * а delivery только со стороны «получаю».
 */
export function directionFeedParams(giveParams: readonly string[] | undefined, getParams: readonly string[] | undefined): string[] {
  const picked = new Set<string>(ALWAYS_FEED_PARAMS);
  for (const param of sanitizeFeedParams(giveParams)) {
    if (FEED_PARAM_META[param].side !== "get") picked.add(param);
  }
  for (const param of sanitizeFeedParams(getParams)) {
    if (FEED_PARAM_META[param].side !== "give") picked.add(param);
  }
  return [...ALWAYS_FEED_PARAMS, ...FEED_PARAMS.filter((param) => picked.has(param))];
}
