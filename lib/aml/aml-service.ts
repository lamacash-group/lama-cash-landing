import "server-only";

import { getEnv } from "@/lib/config/env";

export type AmlResult = {
  provider: string;
  status: "CLEAR" | "REVIEW" | "HIGH_RISK" | "ERROR";
  riskPercent: number | null;
  providerReference?: string;
  rawResult?: unknown;
  errorCode?: string;
};

export interface AmlService {
  checkWallet(input: { address: string; asset?: string | null; network?: string | null; requestId?: string }): Promise<AmlResult>;
}

function hashPrefix(address: string): number {
  return [...address].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) % 997, 0);
}

export class MockAmlService implements AmlService {
  async checkWallet({ address }: { address: string }): Promise<AmlResult> {
    const normalized = address.trim().toLowerCase();
    if (normalized.startsWith("error")) return { provider: "mock", status: "ERROR", riskPercent: null, errorCode: "MOCK_ERROR" };
    if (normalized.startsWith("high") || normalized.startsWith("risk")) return { provider: "mock", status: "HIGH_RISK", riskPercent: 87, rawResult: { fixture: "high-risk" } };
    if (normalized.startsWith("review") || normalized.startsWith("warn")) return { provider: "mock", status: "REVIEW", riskPercent: 42, rawResult: { fixture: "review" } };
    const riskPercent = hashPrefix(normalized) % 26;
    return { provider: "mock", status: "CLEAR", riskPercent, rawResult: { fixture: "clear" } };
  }
}

export class ProviderAmlService implements AmlService {
  async checkWallet(input: { address: string; asset?: string | null; network?: string | null; requestId?: string }): Promise<AmlResult> {
    const env = getEnv();
    if (!env.AML_API_BASE_URL || !env.AML_API_KEY) return new MockAmlService().checkWallet(input);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), env.AML_TIMEOUT_MS ?? 5000);
    try {
      const response = await fetch(`${env.AML_API_BASE_URL.replace(/\/$/, "")}/check`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${env.AML_API_KEY}` },
        body: JSON.stringify({ address: input.address, asset: input.asset, network: input.network, requestId: input.requestId }),
        signal: controller.signal,
      });
      if (!response.ok) return { provider: "provider", status: "ERROR", riskPercent: null, errorCode: `HTTP_${response.status}` };
      const data = await response.json() as { status?: string; riskPercent?: number; reference?: string };
      const status = data.status === "CLEAR" || data.status === "REVIEW" || data.status === "HIGH_RISK" ? data.status : "ERROR";
      return { provider: "provider", status, riskPercent: typeof data.riskPercent === "number" ? data.riskPercent : null, providerReference: data.reference };
    } catch (error) {
      return { provider: "provider", status: "ERROR", riskPercent: null, errorCode: error instanceof Error && error.name === "AbortError" ? "TIMEOUT" : "REQUEST_FAILED" };
    } finally {
      clearTimeout(timeout);
    }
  }
}

export function getAmlService(): AmlService {
  const env = getEnv();
  if (env.AML_PROVIDER === "provider" && env.AML_API_BASE_URL && env.AML_API_KEY) return new ProviderAmlService();
  return new MockAmlService();
}
