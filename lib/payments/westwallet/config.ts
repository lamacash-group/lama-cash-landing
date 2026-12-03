/**
 * Настройки WestWallet из env. Чистый модуль: принимает объект env, чтобы его можно было
 * проверить тестами и использовать из dev-скрипта (scripts/westwallet-check.ts).
 *
 * Режимы:
 * - off  — интеграция выключена, адреса выдаёт только ручной пул;
 * - mock — фейковые адреса и транзакции в памяти процесса, весь флоу работает без ключей;
 * - live — настоящий API (нужны WESTWALLET_PUBLIC_KEY и WESTWALLET_PRIVATE_KEY).
 *
 * По умолчанию: mock в разработке, off в production. Mock в production не включается никогда:
 * фейковый адрес у реального клиента означает потерянные деньги.
 */

export type WestWalletMode = "off" | "mock" | "live";

export type WestWalletConfig = {
  mode: WestWalletMode;
  /** Интеграция включена и всё нужное для режима задано. */
  ready: boolean;
  /** Почему режим не готов или был понижен: показываем в CRM. */
  issues: string[];
  apiUrl: string;
  publicKey: string | null;
  privateKey: string | null;
  proxyUrl: string | null;
  timeoutMs: number;
  /** Первый секрет используется для новых адресов, остальные принимаются (ротация). */
  ipnSecrets: string[];
  /** "any" — проверка IP выключена (локальный туннель). */
  ipnAllowedIps: string[] | "any";
  poolMinFree: number;
  poolTarget: number;
  /** Допуск суммы в процентах, строкой для Decimal. */
  tolerancePercent: string;
  /** Переопределения тикеров: "USDT:TRC20" → "USDTTRC". */
  currencyOverrides: Record<string, string>;
  siteUrl: string;
};

export const WESTWALLET_DEFAULT_API_URL = "https://api.westwallet.io";
/** IP, с которого WestWallet шлёт IPN (документация WestWallet). */
export const WESTWALLET_DEFAULT_IPN_IPS = ["45.155.121.88"];
export const DEFAULT_SITE_URL = "https://lama-cash.com";

type EnvLike = Record<string, string | undefined>;

function str(env: EnvLike, key: string): string | null {
  const value = env[key]?.trim();
  return value ? value : null;
}

function int(env: EnvLike, key: string, fallback: number, min: number, max: number): number {
  const raw = str(env, key);
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < min || value > max) return fallback;
  return value;
}

function list(raw: string | null): string[] {
  return raw ? raw.split(",").map((item) => item.trim()).filter(Boolean) : [];
}

/** "USDT:TRC20=USDTTRC, USDC:ERC20=USDCERC" → { "USDT:TRC20": "USDTTRC", … } */
export function parseCurrencyOverrides(raw: string | null): Record<string, string> {
  const result: Record<string, string> = {};
  for (const pair of list(raw)) {
    const [key, ticker] = pair.split("=").map((part) => part?.trim().toUpperCase());
    if (key && ticker && /^[A-Z0-9]+:[A-Z0-9]+$/.test(key) && /^[A-Z0-9]{2,20}$/.test(ticker)) result[key] = ticker;
  }
  return result;
}

export function resolveWestWalletConfig(env: EnvLike, nodeEnv = env.NODE_ENV): WestWalletConfig {
  const production = nodeEnv === "production";
  const issues: string[] = [];
  const rawMode = str(env, "WESTWALLET_MODE")?.toLowerCase() ?? null;

  let mode: WestWalletMode;
  if (rawMode === "live" || rawMode === "mock" || rawMode === "off") {
    mode = rawMode;
  } else {
    if (rawMode) issues.push(`Неизвестный WESTWALLET_MODE="${rawMode}"`);
    mode = production ? "off" : "mock";
  }
  if (mode === "mock" && production) {
    issues.push("Mock-режим WestWallet запрещён в production: интеграция выключена");
    mode = "off";
  }

  const publicKey = str(env, "WESTWALLET_PUBLIC_KEY");
  const privateKey = str(env, "WESTWALLET_PRIVATE_KEY");
  let ready = mode !== "off";
  if (mode === "live" && (!publicKey || !privateKey)) {
    issues.push("Не заданы WESTWALLET_PUBLIC_KEY / WESTWALLET_PRIVATE_KEY");
    ready = false;
  }

  const ipnSecrets = list(str(env, "WESTWALLET_IPN_SECRET"));
  if (mode === "live" && ipnSecrets.length === 0) {
    issues.push("Не задан WESTWALLET_IPN_SECRET: новые адреса создаются без IPN, платежи подхватит только сверка по расписанию");
  }

  const rawIps = str(env, "WESTWALLET_IPN_ALLOWED_IPS");
  const ipnAllowedIps: string[] | "any" = rawIps === "*" ? "any" : rawIps ? list(rawIps) : WESTWALLET_DEFAULT_IPN_IPS;
  if (ipnAllowedIps === "any" && production) issues.push("Проверка IP для IPN выключена (WESTWALLET_IPN_ALLOWED_IPS=*)");

  const poolMinFree = int(env, "WESTWALLET_POOL_MIN_FREE", 10, 0, 500);
  const poolTarget = Math.max(poolMinFree, int(env, "WESTWALLET_POOL_TARGET", 20, 1, 1000));

  const rawTolerance = str(env, "WESTWALLET_AMOUNT_TOLERANCE_PERCENT");
  let tolerancePercent = "0.5";
  if (rawTolerance) {
    if (/^\d{1,2}(\.\d{1,4})?$/.test(rawTolerance)) tolerancePercent = rawTolerance;
    else issues.push(`Некорректный WESTWALLET_AMOUNT_TOLERANCE_PERCENT="${rawTolerance}", используется 0.5`);
  }

  const siteUrl = (str(env, "SITE_URL") ?? DEFAULT_SITE_URL).replace(/\/+$/, "");

  return {
    mode,
    ready,
    issues,
    apiUrl: (str(env, "WESTWALLET_API_URL") ?? WESTWALLET_DEFAULT_API_URL).replace(/\/+$/, ""),
    publicKey,
    privateKey,
    proxyUrl: str(env, "WESTWALLET_PROXY_URL"),
    timeoutMs: int(env, "WESTWALLET_TIMEOUT_MS", 8000, 1000, 60_000),
    ipnSecrets,
    ipnAllowedIps,
    poolMinFree,
    poolTarget,
    tolerancePercent,
    currencyOverrides: parseCurrencyOverrides(str(env, "WESTWALLET_CURRENCY_MAP")),
    siteUrl,
  };
}

/** ipn_url нового адреса. Секрет в query: подписи у IPN WestWallet нет. */
export function buildIpnUrl(config: Pick<WestWalletConfig, "siteUrl" | "ipnSecrets">): string | null {
  const secret = config.ipnSecrets[0];
  if (!secret) return null;
  return `${config.siteUrl}/api/webhooks/westwallet?token=${encodeURIComponent(secret)}`;
}
