/**
 * Реквизиты, по которым клиент получает средства. Набор полей зависит от категории валюты «получаю»:
 * - CRYPTO: адрес кошелька (формат проверяется по сети) и memo для сетей, где он бывает нужен;
 * - PAYMENT: счёт/карта/email получателя и имя владельца;
 * - CASH: реквизитов нет, место и время выдачи сообщает оператор.
 * Чистый модуль: одна и та же проверка в форме и в POST /api/exchange-requests.
 */
import { chainNeedsMemo, type AssetCategory } from "@/lib/requests/order-flow";

export type PayoutField = "walletAddress" | "walletMemo" | "recipientAccount" | "recipientName";

/** Коды ошибок; тексты лежат в messages/*.json → ExchangeForm.errors. */
export type PayoutErrorCode =
  | "walletRequired"
  | "walletInvalid"
  | "memoInvalid"
  | "accountRequired"
  | "accountInvalid"
  | "cardInvalid"
  | "nameRequired"
  | "nameInvalid";

export type PayoutDetailsInput = Partial<Record<PayoutField, string | null | undefined>>;

export type PayoutDetails = {
  walletAddress: string | null;
  walletMemo: string | null;
  recipientAccount: string | null;
  recipientName: string | null;
};

export type PayoutValidation =
  | { ok: true; value: PayoutDetails }
  | { ok: false; errors: Partial<Record<PayoutField, PayoutErrorCode>> };

const BASE58 = "[1-9A-HJ-NP-Za-km-z]";
const EVM_CHAINS = new Set(["ERC20", "BEP20", "ARBITRUM", "POLYGON", "OPTIMISM", "BASE", "AVAXC"]);

const ADDRESS_PATTERNS: Record<string, RegExp> = {
  TRC20: new RegExp(`^T${BASE58}{33}$`),
  BTC: new RegExp(`^(?:bc1[02-9ac-hj-np-z]{25,87}|[13]${BASE58}{25,34})$`),
  LTC: new RegExp(`^(?:ltc1[02-9ac-hj-np-z]{25,87}|[LM3]${BASE58}{26,33})$`),
  SOL: new RegExp(`^${BASE58}{32,44}$`),
  TON: /^(?:[EU]Q[A-Za-z0-9_-]{46}|-?\d:[0-9a-fA-F]{64})$/,
  XRP: new RegExp(`^r${BASE58}{24,34}$`),
};
const EVM_PATTERN = /^0x[0-9a-fA-F]{40}$/;
/** Для сетей без точного шаблона: отсекаем явный мусор, не блокируя редкие форматы. */
const GENERIC_ADDRESS = /^[A-Za-z0-9:_-]{20,128}$/;

export function isValidAddress(chain: string, address: string): boolean {
  const key = chain.toUpperCase();
  if (EVM_CHAINS.has(key)) return EVM_PATTERN.test(address);
  const pattern = ADDRESS_PATTERNS[key];
  return (pattern ?? GENERIC_ADDRESS).test(address);
}

export function luhnValid(digits: string): boolean {
  let sum = 0;
  let double = false;
  for (let i = digits.length - 1; i >= 0; i--) {
    let d = digits.charCodeAt(i) - 48;
    if (d < 0 || d > 9) return false;
    if (double) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
    double = !double;
  }
  return sum % 10 === 0;
}

/** «4441 1144 …» → «4441114…» для карт; email, IBAN и @tag не трогаем, кроме пробелов по краям. */
export function normalizeAccount(value: string): string {
  const trimmed = value.trim();
  const compact = trimmed.replace(/[\s-]/g, "");
  return /^\d+$/.test(compact) ? compact : trimmed;
}

export function looksLikeCard(account: string): boolean {
  return /^\d{13,19}$/.test(account);
}

/** Маска для показа на странице заявки и в уведомлениях: 4441 •••• •••• 1234. */
export function maskAccount(account: string): string {
  if (looksLikeCard(account)) return `${account.slice(0, 4)} •••• •••• ${account.slice(-4)}`;
  if (account.length <= 8) return account;
  return `${account.slice(0, 4)}…${account.slice(-4)}`;
}

function clean(value: string | null | undefined): string {
  return (value ?? "").trim();
}

export function validatePayoutDetails(
  getCategory: AssetCategory,
  getChain: string | null,
  input: PayoutDetailsInput,
): PayoutValidation {
  const errors: Partial<Record<PayoutField, PayoutErrorCode>> = {};
  const value: PayoutDetails = { walletAddress: null, walletMemo: null, recipientAccount: null, recipientName: null };

  if (getCategory === "CRYPTO") {
    const address = clean(input.walletAddress);
    if (!address) errors.walletAddress = "walletRequired";
    else if (getChain && !isValidAddress(getChain, address)) errors.walletAddress = "walletInvalid";
    else value.walletAddress = address;

    const memo = clean(input.walletMemo);
    if (memo) {
      if (!getChain || !chainNeedsMemo(getChain) || !/^[A-Za-z0-9 _-]{1,64}$/.test(memo)) errors.walletMemo = "memoInvalid";
      else value.walletMemo = memo;
    }
  }

  if (getCategory === "PAYMENT") {
    const account = normalizeAccount(clean(input.recipientAccount));
    if (!account) errors.recipientAccount = "accountRequired";
    else if (account.length < 4 || account.length > 64) errors.recipientAccount = "accountInvalid";
    else if (/^\d{13,19}$/.test(account) && !luhnValid(account)) errors.recipientAccount = "cardInvalid";
    else value.recipientAccount = account;

    const name = clean(input.recipientName).replace(/\s+/g, " ");
    if (!name) errors.recipientName = "nameRequired";
    else if (name.length < 3 || name.length > 80 || !/^[\p{L}][\p{L} .'-]+$/u.test(name)) errors.recipientName = "nameInvalid";
    else value.recipientName = name;
  }

  return Object.keys(errors).length ? { ok: false, errors } : { ok: true, value };
}
