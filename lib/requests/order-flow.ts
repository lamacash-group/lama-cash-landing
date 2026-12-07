/**
 * Жизненный цикл заявки глазами клиента. Чистый модуль без БД: используется сервером
 * (создание заявки, действия клиента, CRM) и UI (степпер на странице /order/<token>).
 */

export type OrderStatus =
  | "NEW"
  | "AWAITING_PAYMENT"
  | "PAYMENT_CHECK"
  | "IN_PROGRESS"
  | "COMPLETED"
  | "REJECTED"
  | "CANCELLED"
  | "EXPIRED";

export type AssetCategory = "CRYPTO" | "CASH" | "PAYMENT";

/** Сколько действует зафиксированный курс и ждём оплату (2 часа, как в SEO-текстах сайта). */
export const ORDER_TTL_MINUTES = 120;

export const TERMINAL_STATUSES: readonly OrderStatus[] = ["COMPLETED", "REJECTED", "CANCELLED", "EXPIRED"];

export function isTerminalStatus(status: OrderStatus): boolean {
  return TERMINAL_STATUSES.includes(status);
}

/**
 * Ждём оплату по таймеру, только если клиенту выданы реквизиты: адрес депозита для крипты
 * или реквизиты из пула для платёжки. Наличные и заявки без реквизитов остаются NEW:
 * место встречи или реквизиты сообщает оператор, заявку он ведёт вручную.
 */
export function initialOrderStatus(giveCategory: AssetCategory, hasPaymentDetails: boolean): OrderStatus {
  return giveCategory !== "CASH" && hasPaymentDetails ? "AWAITING_PAYMENT" : "NEW";
}

export function orderExpiresAt(createdAt: Date): Date {
  return new Date(createdAt.getTime() + ORDER_TTL_MINUTES * 60_000);
}

/** Клиент сообщает об оплате только пока ждём её и срок не вышел. */
export function canClientMarkPaid(status: OrderStatus, expiresAt: Date | null, now = new Date()): boolean {
  return status === "AWAITING_PAYMENT" && (!expiresAt || expiresAt > now);
}

/** После «Я оплатил» отмена закрыта: деньги могли уйти, решает оператор. */
export function canClientCancel(status: OrderStatus): boolean {
  return status === "NEW" || status === "AWAITING_PAYMENT";
}

/**
 * Что клиент пишет при «Я оплатил». Крипта: TXID (латиница и цифры). Платёжка: имя отправителя
 * или номер перевода в свободной форме. Пустое значение допустимо (null); undefined — не прошло проверку.
 */
export function normalizePaymentReference(category: AssetCategory, raw: string): string | null | undefined {
  const value = raw.trim();
  if (!value) return null;
  if (category === "CRYPTO") {
    const compact = value.replace(/\s+/g, "");
    return /^(?:0x)?[A-Za-z0-9]{20,128}$/.test(compact) ? compact : undefined;
  }
  const text = value.replace(/\s+/g, " ");
  return text.length <= 140 && /^[\p{L}\p{N} .,:;#№'’"()@+/_-]+$/u.test(text) ? text : undefined;
}

/**
 * Заявка ведётся вручную: клиенту не выдавали ни адрес депозита, ни реквизиты (наличные или пустой пул).
 * Такой странице не нужны степпер и таймер: только детали заявки и связь с оператором.
 */
export function isManualOrder(order: { deposit: unknown; requisite: unknown }): boolean {
  return order.deposit === null && order.requisite === null;
}

export function isOverdue(status: OrderStatus, expiresAt: Date | null, now = new Date()): boolean {
  return status === "AWAITING_PAYMENT" && expiresAt !== null && expiresAt <= now;
}

/* ───────────── Степпер ───────────── */

export type OrderStepKey = "created" | "payment" | "check" | "payout" | "completed";
export const ORDER_STEPS: readonly OrderStepKey[] = ["created", "payment", "check", "payout", "completed"];

export type OrderProgress = {
  /** Индекс текущего шага в ORDER_STEPS. Все шаги до него пройдены. */
  current: number;
  /** Заявка закрыта не на последнем шаге: шаг current рисуем как «закрыта». */
  closed: boolean;
  done: boolean;
};

const STEP_BY_STATUS: Record<OrderStatus, number> = {
  NEW: 1,
  AWAITING_PAYMENT: 1,
  PAYMENT_CHECK: 2,
  IN_PROGRESS: 3,
  COMPLETED: 4,
  // Финальные «неуспешные» статусы останавливают степпер там, где заявка была
  CANCELLED: 1,
  EXPIRED: 1,
  REJECTED: 1,
};

/**
 * REJECTED может случиться и после оплаты (например, AML): тогда шаг определяем по тому,
 * была ли оплата подтверждена или заявлена клиентом.
 */
export function orderProgress(
  status: OrderStatus,
  facts: { clientPaidAt?: Date | null; paymentConfirmedAt?: Date | null } = {},
): OrderProgress {
  let current = STEP_BY_STATUS[status];
  if (status === "REJECTED") {
    current = facts.paymentConfirmedAt ? 3 : facts.clientPaidAt ? 2 : 1;
  }
  return {
    current,
    closed: status === "REJECTED" || status === "CANCELLED" || status === "EXPIRED",
    done: status === "COMPLETED",
  };
}

/* ───────────── Сети ───────────── */

/** Нативные монеты, адрес которых совпадает с сетью токенов. */
const NATIVE_CHAIN: Record<string, string> = {
  TRX: "TRC20",
  ETH: "ERC20",
  BNB: "BEP20",
};

/**
 * Ключ сети для адреса депозита и проверки адреса клиента:
 * USDTTRC20 → TRC20, TRX → TRC20, BTC → BTC.
 */
export function chainOf(currency: { ticker: string; network?: string | null; rateTicker?: string | null }): string {
  const network = currency.network?.trim().toUpperCase();
  if (network) return network;
  const base = (currency.rateTicker ?? currency.ticker).trim().toUpperCase();
  return NATIVE_CHAIN[base] ?? base;
}

/** Сети, где биржи требуют memo/tag. Без него платёж на общий адрес биржи теряется. */
export const MEMO_CHAINS = new Set(["TON", "XRP", "XLM", "EOS", "ATOM", "BNB"]);

export function chainNeedsMemo(chain: string): boolean {
  return MEMO_CHAINS.has(chain.toUpperCase());
}
