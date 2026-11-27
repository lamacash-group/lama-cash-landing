import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/db";
import { REFERRAL_COOKIE_NAME, normalizeRefCode } from "@/lib/referral/referral";
import { exchangeRequestSchema } from "@/lib/validation/exchange-request";
import { AmountOutOfLimitsError, getRateSnapshot, RatesUnavailableError } from "@/lib/rates/rate-service";
import { roundLimit } from "@/lib/rates/limits";
import { createExchangeRequest, ReferralPartnerInfo } from "@/lib/requests/request-service";
import { dispatchNewRequestNotification } from "@/lib/notifications/notification-dispatcher";
import { writeAudit } from "@/lib/audit/audit-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const input = exchangeRequestSchema.parse(body);
    const amount = Number(input.giveAmount.replace(",", "."));
    const calculation = await getRateSnapshot(input.giveCurrency, input.getCurrency, amount, { countryId: input.location.countryId, cityId: input.location.cityId });

    // Защита от тихой подмены суммы / комиссии при сабмите
    if (input.expectedGetAmount !== undefined || input.expectedFeePercent !== undefined) {
      const actualFee = calculation.feePercent;
      const actualAmount = calculation.getAmount;

      const feeMismatch =
        input.expectedFeePercent !== undefined &&
        Math.abs(actualFee - input.expectedFeePercent) > 0.01;

      const amountMismatch =
        input.expectedGetAmount !== undefined &&
        Math.abs(actualAmount - input.expectedGetAmount) / input.expectedGetAmount > 0.005;

      if (feeMismatch || amountMismatch) {
        console.warn("Exchange quote mismatch", {
          pair: `${input.giveCurrency}-${input.getCurrency}`,
          cityId: input.location.cityId,
          expectedGetAmount: input.expectedGetAmount,
          actualGetAmount: actualAmount,
          expectedFeePercent: input.expectedFeePercent,
          actualFeePercent: actualFee,
          feeSource: calculation.source,
          ratesSource: calculation.snapshot.source,
        });
        return NextResponse.json(
          {
            error: {
              code: "QUOTE_CHANGED",
              message: "Комиссия или курс обновились. Проверьте новую сумму и отправьте заявку повторно.",
            },
            freshQuote: {
              actualGetAmount: actualAmount,
              actualFeePercent: actualFee,
              rateValue: calculation.rateValue,
              giveRateInUsd: calculation.giveRateInUsd,
              getRateInUsd: calculation.getRateInUsd,
            },
          },
          { status: 409 }
        );
      }
    }

    let referralPartner: ReferralPartnerInfo | null = null;
    const cookieStore = await cookies();
    const refCookieValue = cookieStore.get(REFERRAL_COOKIE_NAME)?.value;
    const normalizedRef = normalizeRefCode(refCookieValue);

    if (normalizedRef) {
      const partner = await db.partner.findFirst({
        where: { code: normalizedRef, isActive: true },
        select: { id: true, code: true, commissionModel: true, commissionPercent: true },
      });
      if (partner) {
        referralPartner = {
          partnerId: partner.id,
          referralCode: partner.code,
          partnerCommissionModel: partner.commissionModel,
          partnerCommissionPercent: partner.commissionPercent,
        };
      }
    }

    const created = await createExchangeRequest(input, calculation, referralPartner);
    const notification = await dispatchNewRequestNotification({
      requestId: created.id,
      subject: `Новая заявка #${created.id}`,
      text: `Новая заявка #${created.id}\n${created.giveAmount.toString()} ${created.giveCurrency} → ${created.getAmount.toString()} ${created.getCurrency}\n${created.locationCity ?? ""}\nTelegram: ${created.telegramUsername}`,
    });
    await writeAudit({
      action: "REQUEST_NOTIFICATION_DISPATCHED",
      entityType: "ExchangeRequest",
      entityId: created.id,
      metadata: notification,
    });
    return NextResponse.json({ requestId: created.id, status: created.status, receivedAt: created.createdAt, notification }, { status: 201 });
  } catch (error) {
    if (error instanceof AmountOutOfLimitsError) {
      const { violation, limits, giveTicker } = error;
      const min = limits.minGive !== null ? roundLimit(limits.minGive, "up") : null;
      const max = limits.maxGive !== null ? roundLimit(limits.maxGive, "down") : null;
      const message =
        violation.code === "BELOW_MIN"
          ? `Минимальная сумма обмена: ${min} ${giveTicker}`
          : violation.code === "ABOVE_MAX"
            ? `Максимальная сумма обмена: ${max} ${giveTicker}`
            : "Направление временно недоступно: недостаточно резерва.";
      return NextResponse.json(
        { error: { code: "AMOUNT_OUT_OF_LIMITS", reason: violation.code, message }, limits: { min, max, reserve: limits.reserve } },
        { status: 422 },
      );
    }
    if (error instanceof RatesUnavailableError) {
      console.warn("Exchange request rejected: no live rates", error.tickers);
      return NextResponse.json({ error: { code: "RATES_UNAVAILABLE", message: "Курс временно недоступен. Попробуйте через минуту или напишите нам в Telegram." } }, { status: 503 });
    }
    if (error instanceof z.ZodError) return NextResponse.json({ error: { code: "VALIDATION_ERROR", message: "Проверьте заполнение формы", fieldErrors: error.flatten().fieldErrors } }, { status: 400 });
    if (error instanceof Error && error.message.includes("Unique constraint")) return NextResponse.json({ error: { code: "DUPLICATE_SUBMIT", message: "Заявка с таким идентификатором уже существует" } }, { status: 409 });
    console.error("Public exchange request failed", error);
    return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: "Не удалось создать заявку" } }, { status: 500 });
  }
}
