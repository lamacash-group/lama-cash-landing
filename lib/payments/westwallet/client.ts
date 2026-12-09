import "server-only";

import type { DepositAddressSource } from "@prisma/client";
import { getEnv } from "@/lib/config/env";
import { LiveWestWalletClient } from "./api";
import { resolveWestWalletConfig, type WestWalletConfig } from "./config";
import { MockWestWalletClient } from "./mock";
import { westWalletTickerFor } from "./currencies";
import { westWalletMinDeposit, type MinDepositCurrency } from "./min-deposit";
import type { WestWalletClient, WestWalletProvider } from "./types";

let cachedConfig: WestWalletConfig | undefined;
let cachedClient: WestWalletClient | null | undefined;

export function getWestWalletConfig(): WestWalletConfig {
  if (!cachedConfig) {
    cachedConfig = resolveWestWalletConfig(getEnv() as Record<string, string | undefined>, process.env.NODE_ENV);
    for (const issue of cachedConfig.issues) console.warn(`[WestWallet] ${issue}`);
  }
  return cachedConfig;
}

/** null — интеграция выключена или не настроена. */
export function getWestWalletClient(): WestWalletClient | null {
  if (cachedClient !== undefined) return cachedClient;
  const config = getWestWalletConfig();
  if (!config.ready) {
    cachedClient = null;
  } else if (config.mode === "mock") {
    cachedClient = new MockWestWalletClient();
  } else {
    cachedClient = new LiveWestWalletClient({
      apiUrl: config.apiUrl,
      publicKey: config.publicKey!,
      privateKey: config.privateKey!,
      proxyUrl: config.proxyUrl,
      timeoutMs: config.timeoutMs,
    });
  }
  return cachedClient;
}

/** Строки пула, которые выдаёт текущий режим: mock-адреса в live не попадают и наоборот. */
export function activeDepositSource(): DepositAddressSource | null {
  const config = getWestWalletConfig();
  if (!config.ready) return null;
  return config.mode === "live" ? "WESTWALLET" : "WESTWALLET_MOCK";
}

export function providerOfSource(source: DepositAddressSource): WestWalletProvider | null {
  if (source === "WESTWALLET") return "westwallet";
  if (source === "WESTWALLET_MOCK") return "westwallet_mock";
  return null;
}

export function sourceOfProvider(provider: WestWalletProvider): DepositAddressSource {
  return provider === "westwallet" ? "WESTWALLET" : "WESTWALLET_MOCK";
}

export function tickerFor(asset: string, chain: string): string | null {
  return westWalletTickerFor(asset, chain, getWestWalletConfig().currencyOverrides);
}

/** Минимальный депозит WestWallet для валюты калькулятора (с учётом WESTWALLET_CURRENCY_MAP). */
export function minDepositFor(currency: MinDepositCurrency): number | null {
  return westWalletMinDeposit(currency, getWestWalletConfig().currencyOverrides);
}
