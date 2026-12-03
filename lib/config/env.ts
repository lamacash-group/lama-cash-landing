import { z } from "zod";

const optionalString = z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
  z.string().trim().min(1).optional(),
);

const optionalNumber = z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
  z.coerce.number().int().positive().optional(),
);

const optionalEnum = <T extends [string, ...string[]]>(values: T) => z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
  z.enum(values).optional(),
);

const envSchema = z.object({
  DATABASE_URL: optionalString,
  DIRECT_URL: optionalString,
  AUTH_SECRET: optionalString,
  NEXTAUTH_SECRET: optionalString,
  AUTH_GOOGLE_ID: optionalString,
  AUTH_GOOGLE_SECRET: optionalString,
  CRM_SESSION_MAX_AGE_SECONDS: optionalNumber,
  AML_PROVIDER: optionalEnum(["mock", "provider"]),
  AML_API_BASE_URL: optionalString,
  AML_API_KEY: optionalString,
  AML_TIMEOUT_MS: optionalNumber,
  TELEGRAM_BOT_TOKEN: optionalString,
  TELEGRAM_MANAGER_CHAT_IDS: optionalString,
  TELEGRAM_API_TIMEOUT_MS: optionalNumber,
  SMTP_HOST: optionalString,
  SMTP_PORT: optionalNumber,
  SMTP_USER: optionalString,
  SMTP_PASSWORD: optionalString,
  SMTP_FROM: optionalString,
  SMTP_SECURE: optionalEnum(["true", "false"]),
  CRM_ALERT_EMAIL_TO: optionalString,
  COINGECKO_API_KEY: optionalString,
  SEED_FOUNDER_EMAIL: optionalString,
  SEED_FOUNDER_PASSWORD: optionalString,
  // WestWallet (lib/payments/westwallet/config.ts). Значения парсятся там же: опечатка в одном
  // из них не должна обнулять весь env, поэтому здесь только строки.
  WESTWALLET_MODE: optionalString,
  WESTWALLET_API_URL: optionalString,
  WESTWALLET_PUBLIC_KEY: optionalString,
  WESTWALLET_PRIVATE_KEY: optionalString,
  WESTWALLET_PROXY_URL: optionalString,
  WESTWALLET_TIMEOUT_MS: optionalString,
  WESTWALLET_IPN_SECRET: optionalString,
  WESTWALLET_IPN_ALLOWED_IPS: optionalString,
  WESTWALLET_POOL_MIN_FREE: optionalString,
  WESTWALLET_POOL_TARGET: optionalString,
  WESTWALLET_AMOUNT_TOLERANCE_PERCENT: optionalString,
  WESTWALLET_CURRENCY_MAP: optionalString,
  CRON_SECRET: optionalString,
  SITE_URL: optionalString,
});

export type AppEnv = z.infer<typeof envSchema>;

let cached: AppEnv | undefined;

/** Optional integrations must never make build/start fail. */
export function getEnv(): AppEnv {
  if (!cached) {
    const parsed = envSchema.safeParse(process.env);
    cached = parsed.success ? parsed.data : {};
  }
  return cached;
}

export function getDatabaseUrl(): string | undefined {
  return getEnv().DATABASE_URL;
}
