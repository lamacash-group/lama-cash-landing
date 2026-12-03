import { randomBytes } from "node:crypto";
import { DEFAULT_WESTWALLET_TICKERS, DEST_TAG_TICKERS } from "./currencies";
import type {
  GeneratedAddress,
  ListTransactionsInput,
  TransactionLookup,
  WestWalletClient,
  WestWalletCurrency,
  WestWalletTransaction,
} from "./types";

/**
 * Mock-процессинг для разработки (WESTWALLET_MODE=mock). Адреса и транзакции живут в памяти процесса
 * (globalThis, переживает HMR dev-сервера, не переживает перезапуск). Адреса фейковые: в production
 * mock-режим не включается (lib/payments/westwallet/config.ts), а строки пула помечены WESTWALLET_MOCK.
 */

type MockAddress = { address: string; destTag: string | null; label: string | null; currency: string };

type MockStore = {
  addresses: MockAddress[];
  transactions: Map<string, WestWalletTransaction>;
  seq: number;
};

const globalForMock = globalThis as unknown as { __westwalletMock?: MockStore };

function store(): MockStore {
  if (!globalForMock.__westwalletMock) {
    // id от текущего времени: после перезапуска dev-сервера новые mock-транзакции не совпадут
    // с уже записанными в БД (DepositTransaction уникальна по provider + externalId)
    globalForMock.__westwalletMock = { addresses: [], transactions: new Map(), seq: Date.now() };
  }
  return globalForMock.__westwalletMock;
}

const BASE58 = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";

function randomFrom(alphabet: string, length: number): string {
  const bytes = randomBytes(length);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

/** Адрес похожего формата: проходит базовые проверки формата и выглядит правдоподобно в QR. */
function fakeAddress(currency: string): string {
  if (currency.endsWith("TRC") || currency === "TRX") return `T${randomFrom(BASE58, 33)}`;
  if (currency.endsWith("ERC") || currency.endsWith("BEP") || ["ETH", "BNB", "ETC"].includes(currency)) return `0x${randomBytes(20).toString("hex")}`;
  if (currency === "BTC") return `bc1q${randomFrom("023456789acdefghjklmnpqrstuvwxyz", 38)}`;
  if (currency === "LTC") return `ltc1q${randomFrom("023456789acdefghjklmnpqrstuvwxyz", 38)}`;
  if (currency.endsWith("TON") || currency === "TON") return `UQ${randomBytes(34).toString("base64url").slice(0, 46)}`;
  if (currency.endsWith("SOL") || currency === "SOL") return randomFrom(BASE58, 44);
  return `mock${randomBytes(16).toString("hex")}`;
}

export class MockWestWalletClient implements WestWalletClient {
  readonly provider = "westwallet_mock" as const;

  async getCurrenciesData(): Promise<WestWalletCurrency[]> {
    return [...new Set(Object.values(DEFAULT_WESTWALLET_TICKERS))].map((ticker) => ({
      tickers: [ticker],
      name: ticker,
      minReceive: ticker.startsWith("USDT") ? "1" : "0",
      requireDestTag: DEST_TAG_TICKERS.has(ticker),
      receiveActive: true,
      raw: { mock: true },
    }));
  }

  async generateAddress(input: { currency: string; ipnUrl?: string | null; label?: string | null }): Promise<GeneratedAddress> {
    const currency = input.currency.toUpperCase();
    const entry: MockAddress = {
      address: fakeAddress(currency),
      destTag: DEST_TAG_TICKERS.has(currency) ? String(100000 + Math.floor(Math.random() * 900000)) : null,
      label: input.label ?? null,
      currency,
    };
    store().addresses.push(entry);
    return { ...entry };
  }

  async getTransaction(lookup: TransactionLookup): Promise<WestWalletTransaction | null> {
    const all = [...store().transactions.values()];
    const found = "id" in lookup
      ? store().transactions.get(lookup.id)
      : all.filter((tx) => tx.label === lookup.label).sort((a, b) => Number(b.id) - Number(a.id))[0];
    return found ? structuredClone(found) : null;
  }

  async listTransactions(input: ListTransactionsInput): Promise<WestWalletTransaction[]> {
    let all = [...store().transactions.values()];
    if (input.currency) all = all.filter((tx) => tx.currency === input.currency);
    if (input.type) all = all.filter((tx) => tx.type === input.type);
    if (input.status) all = all.filter((tx) => tx.status === input.status);
    all.sort((a, b) => (input.order === "asc" ? 1 : -1) * (Number(a.id) - Number(b.id)));
    const offset = input.offset ?? 0;
    return all.slice(offset, offset + (input.limit ?? 100)).map((tx) => structuredClone(tx));
  }
}

/**
 * Имитация входящего платежа (кнопка в CRM, только mock-режим). Повторный вызов с тем же id
 * обновляет транзакцию: так проходится путь pending → completed.
 */
export function simulateMockIncoming(input: {
  id?: string;
  address: string;
  destTag?: string | null;
  label?: string | null;
  currency: string;
  amount: string;
  status: "pending" | "completed" | "inspection";
  confirmations?: number;
}): WestWalletTransaction {
  const s = store();
  const id = input.id ?? String(++s.seq);
  const previous = s.transactions.get(id);
  const tx: WestWalletTransaction = {
    id,
    type: "receive",
    amount: input.amount,
    fee: "0",
    address: input.address,
    destTag: input.destTag ?? null,
    label: input.label ?? null,
    currency: input.currency.toUpperCase(),
    status: input.status,
    confirmations: input.confirmations ?? (input.status === "completed" ? 19 : 1),
    txHash: previous?.txHash ?? randomBytes(32).toString("hex"),
    raw: {},
  };
  tx.raw = {
    id: Number(id),
    type: tx.type,
    amount: tx.amount,
    address: tx.address,
    dest_tag: tx.destTag ?? "",
    label: tx.label ?? "",
    currency: tx.currency,
    status: tx.status,
    blockchain_confirmations: tx.confirmations,
    fee: tx.fee,
    blockchain_hash: tx.txHash,
    mock: true,
  };
  s.transactions.set(id, tx);
  return structuredClone(tx);
}
