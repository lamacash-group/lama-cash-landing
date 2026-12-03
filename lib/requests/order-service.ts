import "server-only";

import { db } from "@/lib/db";
import { writeAudit } from "@/lib/audit/audit-service";
import { canClientCancel, canClientMarkPaid, chainNeedsMemo, normalizePaymentReference, type AssetCategory, type OrderStatus } from "@/lib/requests/order-flow";
import { maskAccount } from "@/lib/requests/payout-details";
import { currencyLabel, rateKeyOf } from "@/lib/rates/currency-codes";
import { checkRequestDepositsLazily } from "@/lib/payments/westwallet/sync";

/** Токен ссылки: base64url, генерируется generatePublicToken() (32 символа). */
export function isWellFormedToken(token: string): boolean {
  return /^[A-Za-z0-9_-]{24,64}$/.test(token);
}

/**
 * Платёж обнаружен вовремя и ждёт подтверждений сети (DepositTransaction.matchResult = PENDING):
 * такую заявку не просрочиваем, иначе клиент, оплативший за минуту до конца срока, получит EXPIRED.
 */
const NO_PENDING_DEPOSIT = { depositTransactions: { none: { matchResult: "PENDING" as const } } };

/**
 * Просроченные заявки, где ждали оплату, переводим в EXPIRED. Вызывается сверкой по расписанию
 * (после сверки входящих) и лениво при открытии страницы заявки и списка заявок в CRM.
 * Если платёж всё же пришёл позже, он помечается LATE, и оператор подтверждает его вручную (EXPIRED → IN_PROGRESS).
 */
export async function expireOverdueRequests(now = new Date()): Promise<number> {
  const result = await db.exchangeRequest.updateMany({
    where: { status: "AWAITING_PAYMENT", expiresAt: { lte: now }, ...NO_PENDING_DEPOSIT },
    data: { status: "EXPIRED" },
  });
  return result.count;
}

async function expireOne(id: string, now = new Date()) {
  const result = await db.exchangeRequest.updateMany({
    where: { id, status: "AWAITING_PAYMENT", expiresAt: { lte: now }, ...NO_PENDING_DEPOSIT },
    data: { status: "EXPIRED" },
  });
  if (result.count > 0) {
    await writeAudit({ action: "REQUEST_EXPIRED", entityType: "ExchangeRequest", entityId: id, after: { status: "EXPIRED" } });
  }
}

/** Входящий платёж глазами клиента: последний по заявке. */
export type OrderIncomingPayment = {
  amount: string;
  confirmations: number;
  /** detected — ждём подтверждений сети; received — процессинг подтвердил. */
  state: "detected" | "received";
};

export type OrderView = {
  number: number;
  status: OrderStatus;
  createdAt: string;
  expiresAt: string | null;
  giveAmount: string;
  giveCurrency: string;
  getAmount: string;
  getCurrency: string;
  /** «USDT TRC20», «UAH»: подпись для клиента. */
  giveLabel: string;
  getLabel: string;
  /** Базовый тикер монеты, которую отправляет клиент (USDT для USDTTRC20). */
  giveAsset: string;
  giveIcon: string | null;
  getIcon: string | null;
  giveCategory: AssetCategory;
  getCategory: AssetCategory;
  rateValue: string;
  city: string | null;
  country: string | null;
  deposit: { address: string; network: string | null; memo: string | null } | null;
  /** Общий адрес (не уникальный для заявки): фразу «адрес выдан для этой заявки» не показываем. */
  depositShared: boolean;
  /** Сеть адреса депозита требует memo: без него платёж не зачислится. */
  depositNeedsMemo: boolean;
  /** Реквизиты для оплаты платёжкой (Wise, Revolut…), выданные из пула. null — не выдавались. */
  requisite: { account: string; holder: string | null; instructions: string | null } | null;
  payout: {
    walletAddress: string | null;
    walletNetwork: string | null;
    walletMemo: string | null;
    /** Карта/счёт показываются маской: ссылку могут переслать. */
    recipientAccountMasked: string | null;
    recipientName: string | null;
  };
  contacts: { telegram: string; phone: string | null; email: string | null };
  clientTxHash: string | null;
  clientPaidAt: string | null;
  paymentConfirmedAt: string | null;
  /** Платёж по адресу, который увидел процессинг (WestWallet). null — ещё ничего не пришло. */
  incoming: OrderIncomingPayment | null;
  canMarkPaid: boolean;
  canCancel: boolean;
};

export async function getOrderByToken(token: string): Promise<OrderView | null> {
  if (!isWellFormedToken(token)) return null;
  let request = await db.exchangeRequest.findUnique({ where: { publicToken: token } });
  if (!request) return null;

  // Ленивая проверка входящих (не чаще раза в 30 с), в том числе прежде чем просрочить заявку
  const waitingForPayment = request.status === "AWAITING_PAYMENT" || (request.status === "PAYMENT_CHECK" && !request.paymentConfirmedAt);
  if (waitingForPayment && request.depositAddressId && (await checkRequestDepositsLazily(request.id))) {
    request = (await db.exchangeRequest.findUnique({ where: { id: request.id } })) ?? request;
  }

  const depositRow = request.depositAddressId
    ? await db.depositAddress.findUnique({ where: { id: request.depositAddressId }, select: { isReusable: true } })
    : null;

  if (request.status === "AWAITING_PAYMENT" && request.expiresAt && request.expiresAt <= new Date()) {
    await expireOne(request.id);
    request = (await db.exchangeRequest.findUnique({ where: { id: request.id } })) ?? request;
  }

  const status = request.status as OrderStatus;
  const lastIncoming = await db.depositTransaction.findFirst({
    where: { requestId: request.id, matchResult: { in: ["PENDING", "MATCHED", "UNDERPAID", "OVERPAID"] } },
    orderBy: { firstSeenAt: "desc" },
    select: { amount: true, confirmations: true, status: true },
  });
  const currencies = await db.calculatorCurrency.findMany({
    where: { ticker: { in: [request.giveCurrency, request.getCurrency] } },
    select: { ticker: true, rateTicker: true, network: true, iconPath: true },
  });
  const give = currencies.find((c) => c.ticker === request.giveCurrency) ?? { ticker: request.giveCurrency, rateTicker: null, network: null, iconPath: null };
  const get = currencies.find((c) => c.ticker === request.getCurrency) ?? { ticker: request.getCurrency, rateTicker: null, network: null, iconPath: null };

  return {
    number: request.number,
    status,
    createdAt: request.createdAt.toISOString(),
    expiresAt: request.expiresAt?.toISOString() ?? null,
    giveAmount: request.giveAmount.toString(),
    giveCurrency: request.giveCurrency,
    getAmount: request.getAmount.toString(),
    getCurrency: request.getCurrency,
    giveLabel: currencyLabel(give),
    getLabel: currencyLabel(get),
    giveAsset: rateKeyOf(give),
    giveIcon: give.iconPath,
    getIcon: get.iconPath,
    giveCategory: (request.giveCategory ?? "CRYPTO") as AssetCategory,
    getCategory: (request.getCategory ?? "CRYPTO") as AssetCategory,
    rateValue: request.rateValue.toString(),
    city: request.locationCity,
    country: request.locationCountry,
    deposit: request.depositAddress
      ? { address: request.depositAddress, network: request.depositNetwork, memo: request.depositMemo }
      : null,
    depositShared: Boolean(depositRow?.isReusable),
    depositNeedsMemo: Boolean(request.depositNetwork && chainNeedsMemo(request.depositNetwork)),
    requisite: request.paymentAccount
      ? { account: request.paymentAccount, holder: request.paymentHolder, instructions: request.paymentInstructions }
      : null,
    payout: {
      walletAddress: request.walletAddress,
      walletNetwork: request.walletNetwork,
      walletMemo: request.walletMemo,
      recipientAccountMasked: request.recipientAccount ? maskAccount(request.recipientAccount) : null,
      recipientName: request.recipientName,
    },
    contacts: { telegram: request.telegramUsername, phone: request.phone, email: request.email },
    clientTxHash: request.clientTxHash,
    clientPaidAt: request.clientPaidAt?.toISOString() ?? null,
    paymentConfirmedAt: request.paymentConfirmedAt?.toISOString() ?? null,
    incoming: lastIncoming
      ? { amount: lastIncoming.amount.toString(), confirmations: lastIncoming.confirmations, state: lastIncoming.status === "completed" ? "received" : "detected" }
      : null,
    canMarkPaid: canClientMarkPaid(status, request.expiresAt),
    // Платёж уже обнаружен: отмена закрыта, деньги в пути — решает оператор
    canCancel: canClientCancel(status) && !lastIncoming,
  };
}

export class OrderActionError extends Error {
  constructor(public readonly code: "NOT_FOUND" | "NOT_ALLOWED" | "EXPIRED" | "INVALID") {
    super(code);
    this.name = "OrderActionError";
  }
}

/**
 * Клиент сообщил об оплате. TXID или данные платежа необязательны, но с ними оператор быстрее найдёт платёж
 * на общем адресе или в выписке по реквизитам.
 */
export async function markOrderPaid(token: string, rawReference: string) {
  const request = isWellFormedToken(token) ? await db.exchangeRequest.findUnique({ where: { publicToken: token } }) : null;
  if (!request) throw new OrderActionError("NOT_FOUND");
  const txHash = normalizePaymentReference((request.giveCategory ?? "CRYPTO") as AssetCategory, rawReference);
  if (txHash === undefined) throw new OrderActionError("INVALID");
  const now = new Date();
  if (request.status === "AWAITING_PAYMENT" && request.expiresAt && request.expiresAt <= now) {
    await expireOne(request.id, now);
    throw new OrderActionError("EXPIRED");
  }
  if (!canClientMarkPaid(request.status as OrderStatus, request.expiresAt, now)) throw new OrderActionError("NOT_ALLOWED");

  // Условие по статусу в WHERE: двойное нажатие или параллельная отмена не перезапишут друг друга
  const updated = await db.exchangeRequest.updateMany({
    where: { id: request.id, status: "AWAITING_PAYMENT" },
    data: { status: "PAYMENT_CHECK", clientPaidAt: now, clientTxHash: txHash },
  });
  if (updated.count === 0) throw new OrderActionError("NOT_ALLOWED");

  await writeAudit({
    action: "REQUEST_CLIENT_MARKED_PAID",
    entityType: "ExchangeRequest",
    entityId: request.id,
    before: { status: request.status },
    after: { status: "PAYMENT_CHECK", hasTxHash: Boolean(txHash) },
  });
  return {
    id: request.id,
    number: request.number,
    giveCategory: request.giveCategory,
    depositAddress: request.depositAddress,
    paymentAccount: request.paymentAccount,
    giveAmount: request.giveAmount.toString(),
    giveCurrency: request.giveCurrency,
    reference: txHash,
  };
}

export async function cancelOrder(token: string) {
  const request = isWellFormedToken(token) ? await db.exchangeRequest.findUnique({ where: { publicToken: token } }) : null;
  if (!request) throw new OrderActionError("NOT_FOUND");
  if (!canClientCancel(request.status as OrderStatus)) throw new OrderActionError("NOT_ALLOWED");

  const updated = await db.exchangeRequest.updateMany({
    // Входящая транзакция по адресу заявки уже есть: отмену не принимаем
    where: { id: request.id, status: { in: ["NEW", "AWAITING_PAYMENT"] }, depositTransactions: { none: {} } },
    data: { status: "CANCELLED", cancelledAt: new Date() },
  });
  if (updated.count === 0) throw new OrderActionError("NOT_ALLOWED");

  await writeAudit({
    action: "REQUEST_CANCELLED_BY_CLIENT",
    entityType: "ExchangeRequest",
    entityId: request.id,
    before: { status: request.status },
    after: { status: "CANCELLED" },
  });
  return { id: request.id, number: request.number };
}
