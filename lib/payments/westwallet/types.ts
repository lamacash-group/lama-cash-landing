/** Нормализованные структуры WestWallet. Суммы строками: в БД они идут в Prisma.Decimal. */

export type WestWalletProvider = "westwallet" | "westwallet_mock";

export type WestWalletTransaction = {
  id: string;
  /** receive | send */
  type: string | null;
  amount: string;
  fee: string | null;
  address: string;
  destTag: string | null;
  label: string | null;
  currency: string;
  /** pending | completed | sending | network_error | inspection */
  status: string;
  confirmations: number;
  txHash: string | null;
  raw: Record<string, unknown>;
};

export type WestWalletCurrency = {
  tickers: string[];
  name: string | null;
  minReceive: string | null;
  requireDestTag: boolean;
  receiveActive: boolean;
  raw: Record<string, unknown>;
};

export type GeneratedAddress = {
  address: string;
  destTag: string | null;
  label: string | null;
  currency: string;
};

export type TransactionLookup = { id: string } | { label: string };

export type ListTransactionsInput = {
  currency?: string;
  limit?: number;
  offset?: number;
  type?: "receive" | "send";
  order?: "asc" | "desc";
  status?: string;
};

export interface WestWalletClient {
  readonly provider: WestWalletProvider;
  getCurrenciesData(): Promise<WestWalletCurrency[]>;
  generateAddress(input: { currency: string; ipnUrl?: string | null; label?: string | null }): Promise<GeneratedAddress>;
  /** null — транзакция не найдена (not_found). */
  getTransaction(lookup: TransactionLookup): Promise<WestWalletTransaction | null>;
  listTransactions(input: ListTransactionsInput): Promise<WestWalletTransaction[]>;
}

/** Коды ошибок WestWallet (поле error), плюс наши транспортные. */
export class WestWalletApiError extends Error {
  constructor(
    public readonly code: string,
    public readonly httpStatus: number | null = null,
    /** Имеет смысл повторить позже: сеть, таймаут, 429, 5xx. */
    public readonly retryable = false,
  ) {
    super(`WestWallet API error: ${code}${httpStatus ? ` (HTTP ${httpStatus})` : ""}`);
    this.name = "WestWalletApiError";
  }
}

export const WESTWALLET_ERROR_HINTS: Record<string, string> = {
  wrong_hmac: "Неверная подпись: проверьте приватный ключ",
  wrong_credentials: "Неверный API-ключ",
  ip_not_allowed: "IP сервера не в белом списке ключа (нужен прокси или другой IP)",
  not_allowed: "Доступ запрещён",
  not_allowed_by_api_key: "У ключа нет нужного права",
  account_blocked: "Аккаунт WestWallet заблокирован",
  too_much_addresses_per_day: "Достигнут дневной лимит генерации адресов",
  currency_not_active: "Валюта отключена в WestWallet",
  currency_not_found: "Неизвестный тикер валюты",
  deposit_not_allowed: "Приём этой валюты запрещён",
  wrong_ipn_url: "Некорректный ipn_url",
  rate_limited: "Слишком много запросов (HTTP 429)",
  timeout: "WestWallet не ответил вовремя",
  network: "Нет соединения с WestWallet или прокси",
  bad_response: "Непонятный ответ WestWallet",
};

export function describeWestWalletError(error: unknown): string {
  if (error instanceof WestWalletApiError) return WESTWALLET_ERROR_HINTS[error.code] ?? error.code;
  return error instanceof Error ? error.message : "неизвестная ошибка";
}
