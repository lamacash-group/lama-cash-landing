export const REFERRAL_COOKIE_NAME = "lama_ref";

const REF_CODE_REGEX = /^[a-z0-9_-]{2,40}$/;
const SECONDS_PER_DAY = 24 * 60 * 60;
const DEFAULT_TTL_DAYS = 45;
const MIN_TTL_DAYS = 30;

export function getReferralCookieMaxAgeSeconds(): number {
  const envVal = process.env.REFERRAL_COOKIE_TTL_DAYS;
  const parsed = envVal ? parseInt(envVal, 10) : NaN;

  if (Number.isNaN(parsed) || parsed < MIN_TTL_DAYS) {
    return DEFAULT_TTL_DAYS * SECONDS_PER_DAY;
  }

  return parsed * SECONDS_PER_DAY;
}

export function normalizeRefCode(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const normalized = raw.trim().toLowerCase();
  if (REF_CODE_REGEX.test(normalized)) {
    return normalized;
  }
  return null;
}

/**
 * Удаляет параметр `ref` из строки поиска или URLSearchParams,
 * сохраняя все остальные параметры (например, валюты, города и т.д.).
 */
export function removeRefParamFromSearch(
  currentSearchParams: string | URLSearchParams
): string {
  const params =
    typeof currentSearchParams === "string"
      ? new URLSearchParams(
          currentSearchParams.startsWith("?")
            ? currentSearchParams.slice(1)
            : currentSearchParams
        )
      : new URLSearchParams(currentSearchParams.toString());

  params.delete("ref");
  const remaining = params.toString();
  return remaining ? `?${remaining}` : "";
}

