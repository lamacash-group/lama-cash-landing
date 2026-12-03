/**
 * Наши валюты ↔ тикеры WestWallet. Ключ — «монета:сеть» в наших терминах:
 * монета = rateKeyOf() (USDT для USDTTRC20), сеть = chainOf() (TRC20, BTC…).
 *
 * Тикеры сверять с GET /wallet/currencies_data (страница /admin/deposit-addresses показывает,
 * какие из них процессинг реально принимает). Недостающие или переименованные добавляются
 * без правки кода через WESTWALLET_CURRENCY_MAP="USDC:ERC20=USDCERC,…".
 */

export const DEFAULT_WESTWALLET_TICKERS: Readonly<Record<string, string>> = {
  "USDT:TRC20": "USDTTRC",
  "USDT:ERC20": "USDTERC",
  "USDT:BEP20": "USDTBEP",
  "USDT:TON": "USDTTON",
  "USDT:SOL": "USDTSOL",
  "USDC:ERC20": "USDCERC",
  "USDC:BEP20": "USDCBEP",
  "BTC:BTC": "BTC",
  "ETH:ERC20": "ETH",
  "LTC:LTC": "LTC",
  "TRX:TRC20": "TRX",
  "TON:TON": "TON",
  "BNB:BEP20": "BNB",
  "SOL:SOL": "SOL",
  "XRP:XRP": "XRP",
  "DOGE:DOGE": "DOGE",
  "BCH:BCH": "BCH",
  "DASH:DASH": "DASH",
  "XLM:XLM": "XLM",
  "XMR:XMR": "XMR",
  "ETC:ETC": "ETC",
  "ZEC:ZEC": "ZEC",
  "ADA:ADA": "ADA",
};

/** Альтернативные названия сетей, которые могут встретиться в справочнике валют. */
const CHAIN_ALIASES: Record<string, string> = {
  TRON: "TRC20",
  TRC: "TRC20",
  ETHEREUM: "ERC20",
  ERC: "ERC20",
  BSC: "BEP20",
  BEP: "BEP20",
  SOLANA: "SOL",
  BITCOIN: "BTC",
  LITECOIN: "LTC",
};

export function normalizeChain(chain: string): string {
  const value = chain.trim().toUpperCase();
  return CHAIN_ALIASES[value] ?? value;
}

export function currencyKey(asset: string, chain: string): string {
  return `${asset.trim().toUpperCase()}:${normalizeChain(chain)}`;
}

/** Тикер WestWallet или null, если процессинг эту монету в этой сети не принимает. */
export function westWalletTickerFor(
  asset: string,
  chain: string,
  overrides: Record<string, string> = {},
): string | null {
  const key = currencyKey(asset, chain);
  return overrides[key] ?? DEFAULT_WESTWALLET_TICKERS[key] ?? null;
}

/** Сети, где WestWallet выдаёт dest_tag (memo): require_dest_tag в currencies_data (сверено 29.11.2026). */
export const DEST_TAG_TICKERS = new Set(["XRP", "XLM"]);
