import { serializeWestWalletPayload, westWalletHeaders } from "./signature";
import {
  WestWalletApiError,
  type GeneratedAddress,
  type ListTransactionsInput,
  type TransactionLookup,
  type WestWalletClient,
  type WestWalletCurrency,
  type WestWalletTransaction,
} from "./types";

/**
 * HTTP-клиент WestWallet (live). Без "server-only", чтобы его мог вызвать dev-скрипт
 * scripts/westwallet-check.ts, но импортировать его можно только на сервере: в нём приватный ключ.
 *
 * Исходящие запросы идут через HTTP(S)-прокси, если задан proxyUrl: у ключа WestWallet обязателен
 * белый список IP, а у Vercel исходящие IP динамические (см. docs/WESTWALLET_INTEGRATION_PLAN.md).
 */

type FetchLike = (url: string, init: { method: string; headers: Record<string, string>; body?: string; signal: AbortSignal }) => Promise<Response>;

export type LiveClientOptions = {
  apiUrl: string;
  publicKey: string;
  privateKey: string;
  proxyUrl?: string | null;
  timeoutMs?: number;
  /** Подмена fetch для тестов. */
  fetchImpl?: FetchLike;
};

const proxyFetchCache = new Map<string, Promise<FetchLike>>();

function proxiedFetch(proxyUrl: string): Promise<FetchLike> {
  let cached = proxyFetchCache.get(proxyUrl);
  if (!cached) {
    cached = import("undici").then(({ ProxyAgent, fetch }) => {
      const dispatcher = new ProxyAgent(proxyUrl);
      return ((url, init) => fetch(url, { ...init, dispatcher }) as unknown as Promise<Response>) satisfies FetchLike;
    });
    proxyFetchCache.set(proxyUrl, cached);
  }
  return cached;
}

/**
 * JSON.parse, который сохраняет числа исходным текстом: "amount": 0.123456789012345678 не должен
 * пройти через float. Node ≥ 21 передаёт в reviver context.source.
 */
export function parseJsonPreservingNumbers(text: string): unknown {
  const reviver = (_key: string, value: unknown, context?: { source?: string }) =>
    typeof value === "number" && context?.source ? context.source : value;
  return JSON.parse(text, reviver as (key: string, value: unknown) => unknown);
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function text(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  const result = String(value).trim();
  return result ? result : null;
}

/** Сумма строкой без экспоненты; мусор → "0". */
export function normalizeAmount(value: unknown): string {
  const raw = text(value);
  if (!raw) return "0";
  if (/^-?\d+(\.\d+)?$/.test(raw)) return raw;
  const n = Number(raw);
  return Number.isFinite(n) ? n.toFixed(12).replace(/\.?0+$/, "") : "0";
}

export function normalizeTransaction(raw: Record<string, unknown>): WestWalletTransaction {
  const confirmations = Number(raw.blockchain_confirmations ?? 0);
  return {
    id: text(raw.id) ?? "",
    type: text(raw.type)?.toLowerCase() ?? null,
    amount: normalizeAmount(raw.amount),
    fee: raw.fee === undefined || raw.fee === null || raw.fee === "" ? null : normalizeAmount(raw.fee),
    address: text(raw.address) ?? "",
    destTag: text(raw.dest_tag),
    label: text(raw.label),
    currency: text(raw.currency)?.toUpperCase() ?? "",
    status: text(raw.status)?.toLowerCase() ?? "pending",
    confirmations: Number.isFinite(confirmations) ? Math.max(0, Math.trunc(confirmations)) : 0,
    txHash: text(raw.blockchain_hash),
    raw,
  };
}

function normalizeCurrency(raw: Record<string, unknown>): WestWalletCurrency {
  const tickers = Array.isArray(raw.tickers)
    ? raw.tickers.map((t) => String(t).toUpperCase())
    : [text(raw.ticker) ?? text(raw.currency) ?? text(raw.name)].filter((t): t is string => Boolean(t)).map((t) => t.toUpperCase());
  const flag = (value: unknown, fallback: boolean) =>
    value === undefined || value === null ? fallback : value === true || value === "true" || value === 1 || value === "1";
  return {
    tickers,
    name: text(raw.name),
    minReceive: raw.min_receive === undefined ? null : normalizeAmount(raw.min_receive),
    requireDestTag: flag(raw.require_dest_tag, false),
    receiveActive: flag(raw.receive_active, true),
    raw,
  };
}

/** Список из ответа: массив, либо поле result/transactions/currencies/data. */
function extractList(body: unknown): Record<string, unknown>[] {
  const fromRecord = asRecord(body);
  const candidate = Array.isArray(body)
    ? body
    : fromRecord
      ? [fromRecord.result, fromRecord.transactions, fromRecord.currencies, fromRecord.data].find(Array.isArray)
      : undefined;
  if (!Array.isArray(candidate)) return [];
  return candidate.map(asRecord).filter((item): item is Record<string, unknown> => item !== null);
}

export class LiveWestWalletClient implements WestWalletClient {
  readonly provider = "westwallet" as const;

  constructor(private readonly options: LiveClientOptions) {}

  private async request(method: "GET" | "POST", path: string, data?: Record<string, unknown>): Promise<unknown> {
    const payload = serializeWestWalletPayload(data);
    const headers = westWalletHeaders({ publicKey: this.options.publicKey, privateKey: this.options.privateKey, payload });
    let url = `${this.options.apiUrl}${path}`;
    if (method === "GET" && data && payload) {
      const query = new URLSearchParams(Object.entries(data).map(([key, value]) => [key, String(value)]));
      url += `?${query.toString()}`;
    }

    const fetchImpl: FetchLike =
      this.options.fetchImpl ?? (this.options.proxyUrl ? await proxiedFetch(this.options.proxyUrl) : (globalThis.fetch as FetchLike));

    let response: Response;
    try {
      response = await fetchImpl(url, {
        method,
        headers,
        ...(method === "POST" ? { body: payload } : {}),
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 8000),
      });
    } catch (error) {
      const name = error instanceof Error ? error.name : "";
      throw new WestWalletApiError(name === "TimeoutError" || name === "AbortError" ? "timeout" : "network", null, true);
    }

    const raw = await response.text();
    let body: unknown = null;
    try {
      body = raw ? parseJsonPreservingNumbers(raw) : null;
    } catch {
      body = null;
    }
    const record = asRecord(body);
    const errorCode = record && typeof record.error === "string" && record.error !== "ok" ? record.error : null;

    if (response.status === 429) throw new WestWalletApiError("rate_limited", 429, true);
    if (response.status >= 500) throw new WestWalletApiError(errorCode ?? "server_error", response.status, true);
    if (errorCode) throw new WestWalletApiError(errorCode, response.status);
    if (response.status === 401) throw new WestWalletApiError("wrong_credentials", 401);
    if (response.status === 403) throw new WestWalletApiError("not_allowed", 403);
    if (!response.ok) throw new WestWalletApiError("http_error", response.status);
    if (record && typeof record.message === "string" && record.message && record.error === undefined) {
      // Python-клиент трактует такой ответ как NotAllowed
      throw new WestWalletApiError("not_allowed", response.status);
    }
    if (body === null) throw new WestWalletApiError("bad_response", response.status);
    return body;
  }

  async getCurrenciesData(): Promise<WestWalletCurrency[]> {
    const body = await this.request("GET", "/wallet/currencies_data");
    return extractList(body).map(normalizeCurrency);
  }

  async generateAddress(input: { currency: string; ipnUrl?: string | null; label?: string | null }): Promise<GeneratedAddress> {
    const body = asRecord(
      await this.request("POST", "/address/generate", {
        currency: input.currency,
        ipn_url: input.ipnUrl ?? "",
        label: input.label ?? "",
      }),
    );
    const address = text(body?.address);
    if (!body || !address) throw new WestWalletApiError("bad_response");
    return { address, destTag: text(body.dest_tag), label: text(body.label), currency: text(body.currency)?.toUpperCase() ?? input.currency };
  }

  async getTransaction(lookup: TransactionLookup): Promise<WestWalletTransaction | null> {
    const data =
      "id" in lookup ? { id: /^\d+$/.test(lookup.id) ? Number(lookup.id) : lookup.id } : { label: lookup.label };
    try {
      const body = asRecord(await this.request("POST", "/wallet/transaction", data));
      if (!body || body.id === undefined) return null;
      return normalizeTransaction(body);
    } catch (error) {
      if (error instanceof WestWalletApiError && error.code === "not_found") return null;
      throw error;
    }
  }

  async listTransactions(input: ListTransactionsInput): Promise<WestWalletTransaction[]> {
    const data: Record<string, unknown> = {};
    if (input.currency) data.currency = input.currency;
    data.limit = Math.min(100, Math.max(1, input.limit ?? 100));
    data.offset = Math.max(0, input.offset ?? 0);
    if (input.type) data.type = input.type;
    if (input.order) data.order = input.order;
    if (input.status) data.status = input.status;
    const body = await this.request("POST", "/wallet/transactions", data);
    return extractList(body).map(normalizeTransaction);
  }
}
