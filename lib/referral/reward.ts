import { PartnerCommissionModel } from "@prisma/client";

export interface CalculatePartnerRewardParams {
  model: PartnerCommissionModel | string;
  commissionPercent: number;
  giveAmount: number;
  feeAmount: number;
}

export function calculatePartnerReward({
  model,
  commissionPercent,
  giveAmount,
  feeAmount,
}: CalculatePartnerRewardParams): number {
  if (commissionPercent <= 0) {
    return 0;
  }

  const rate = commissionPercent / 100;

  if (model === "PERCENT_OF_VOLUME" || model === PartnerCommissionModel.PERCENT_OF_VOLUME) {
    if (giveAmount <= 0) return 0;
    const reward = giveAmount * rate;
    return Number(reward.toFixed(8));
  }

  if (model === "PERCENT_OF_PROFIT" || model === PartnerCommissionModel.PERCENT_OF_PROFIT) {
    if (feeAmount <= 0) return 0;
    const reward = feeAmount * rate;
    return Number(reward.toFixed(8));
  }

  return 0;
}

/** Минимальная сумма запроса на вывод (USD / USDT-эквивалент). */
export const MIN_PAYOUT_USD = 10;

export interface RequestRewardInput {
  giveAmount: number;
  partnerCommissionModel: PartnerCommissionModel | string | null | undefined;
  partnerCommissionPercent: number | null | undefined;
  /** rateSnapshot заявки (JSON): используются giveRateInUsd и feePercent. */
  rateSnapshot: unknown;
}

function readSnapshotNumber(snapshot: unknown, key: string): number | null {
  if (!snapshot || typeof snapshot !== "object") return null;
  const value = (snapshot as Record<string, unknown>)[key];
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

/**
 * Вознаграждение партнёра за заявку в USD.
 * Объём и прибыль (комиссия сервиса) пересчитываются в USD по курсу giveRateInUsd,
 * зафиксированному в rateSnapshot на момент создания заявки, чтобы баланс партнёра
 * не смешивал валюты (BTC, UAH, USDT...).
 */
export function calculateRequestPartnerRewardUsd(input: RequestRewardInput): number {
  if (!input.partnerCommissionModel || !input.partnerCommissionPercent) return 0;
  const giveRateInUsd = readSnapshotNumber(input.rateSnapshot, "giveRateInUsd");
  if (giveRateInUsd == null || giveRateInUsd <= 0) return 0;
  const feePercent = readSnapshotNumber(input.rateSnapshot, "feePercent") ?? 0;

  const volumeUsd = input.giveAmount * giveRateInUsd;
  const feeUsd = volumeUsd * (feePercent / 100);

  return calculatePartnerReward({
    model: input.partnerCommissionModel,
    commissionPercent: input.partnerCommissionPercent,
    giveAmount: volumeUsd,
    feeAmount: feeUsd,
  });
}
