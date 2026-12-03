import { after, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { z } from "zod";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { REFERRAL_COOKIE_NAME, normalizeRefCode } from "@/lib/referral/referral";
import { exchangeRequestSchema } from "@/lib/validation/exchange-request";
import { AmountOutOfLimitsError, CurrencyUnavailableError, getRateSnapshot, RatesUnavailableError } from "@/lib/rates/rate-service";
import { roundLimit } from "@/lib/rates/limits";
import { createExchangeRequest, ReferralPartnerInfo } from "@/lib/requests/request-service";
import { chainOf } from "@/lib/requests/order-flow";
import { maskAccount, validatePayoutDetails } from "@/lib/requests/payout-details";
import { dispatchNewRequestNotification } from "@/lib/notifications/notification-dispatcher";
import { writeAudit } from "@/lib/audit/audit-service";
import { topUpWestWalletPool } from "@/lib/payments/westwallet/pool";

export const runtime = "nodejs";

function badRequest(code: string, message: string, extra: Record<string, unknown> = {}) {
  return NextResponse.json({ error: { code, message, ...extra } }, { status: 400 });
}

/** Ответ на повторную отправку с тем же idempotencyKey: та же заявка, без второй записи и уведомлений. */
async function findByIdempotencyKey(key: string | undefined) {
  if (!key) return null;
  const existing = await db.exchangeRequest.findUnique({
    where: { idempotencyKey: key },
    select: { id: true, number: true, publicToken: true, status: true, createdAt: true },
  });
  return existing
    ? NextResponse.json(
        { requestId: existing.id, number: existing.number, token: existing.publicToken, status: existing.status, receivedAt: existing.createdAt, duplicate: true },
        { status: 200 },
      )
    : null;
}

/**
 * Город берём из БД по id, а не из текста формы: от города зависят комиссия (правила CITY_*)
 * и место выдачи наличных. Клиент не может подставить чужой countryId или убрать cityId ради меньшей комиссии.
 */
async function resolveLocation(location: { cityId?: string }) {
  if (!location.cityId) return null;
  const city = await db.calculatorCity.findFirst({
    where: { id: location.cityId, isActive: true, country: { isActive: true } },
    select: { id: true, name: true, countryId: true, country: { select: { name: true } } },
  });
  return city ? { cityId: city.id, city: city.name, countryId: city.countryId, country: city.country.name } : null;
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return badRequest("VALIDATION_ERROR", "Некорректный JSON");
  }
  let idempotencyKey: string | undefined;
  try {
    const parsedInput = exchangeRequestSchema.parse(body);
    idempotencyKey = parsedInput.idempotencyKey;
    const amount = Number(parsedInput.giveAmount.replace(",", "."));
    if (!Number.isFinite(amount) || amount <= 0) {
      return badRequest("VALIDATION_ERROR", "Проверьте заполнение формы", { fieldErrors: { giveAmount: ["Amount must be positive"] } });
    }

    const duplicate = await findByIdempotencyKey(idempotencyKey);
    if (duplicate) return duplicate;

    const location = await resolveLocation(parsedInput.location);
    if (!location) return badRequest("LOCATION_INVALID", "Выберите город из списка и отправьте заявку повторно.");
    const input = { ...parsedInput, location: { ...parsedInput.location, ...location } };

    const calculation = await getRateSnapshot(input.giveCurrency, input.getCurrency, amount, { countryId: location.countryId, cityId: location.cityId });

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

    // Реквизиты получения зависят от категории валюты в БД, а не от того, что прислал клиент
    const payout = validatePayoutDetails(
      calculation.getCurrencyInfo?.assetCategory ?? "CRYPTO",
      calculation.getCurrencyInfo ? chainOf(calculation.getCurrencyInfo) : null,
      input,
    );
    if (!payout.ok) {
      return NextResponse.json(
        { error: { code: "PAYOUT_INVALID", message: "Проверьте реквизиты получения", payoutErrors: payout.errors } },
        { status: 400 },
      );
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

    const { request: created, deposit, requisite } = await createExchangeRequest(input, calculation, payout.value, referralPartner);
    if (deposit?.provider.startsWith("westwallet")) {
      // Адрес из пула WestWallet израсходован: пополнить пул после ответа клиенту
      after(() => topUpWestWalletPool().catch((error) => console.warn("[WestWallet] pool top-up after request failed", error)));
    }
    const payoutLine = created.walletAddress
      ? `Кошелёк клиента: ${created.walletAddress}${created.walletMemo ? ` (memo ${created.walletMemo})` : ""}`
      : created.recipientAccount
        ? `Реквизиты: ${maskAccount(created.recipientAccount)}, ${created.recipientName ?? ""}`
        : `Наличные: ${created.locationCity ?? ""}`;
    const depositLine = created.giveCategory === "CRYPTO"
      ? deposit
        ? `Адрес депозита: ${deposit.address} (${deposit.network}${deposit.shared ? ", общий" : ""})`
        : "⚠️ Нет свободного адреса депозита для сети: пришлите клиенту реквизиты вручную"
      : created.giveCategory === "PAYMENT"
        ? requisite
          ? `Реквизиты для оплаты: ${maskAccount(requisite.account)}${requisite.holderName ? `, ${requisite.holderName}` : ""}`
          : `⚠️ Нет активных реквизитов для ${created.giveCurrency}: пришлите клиенту реквизиты в Telegram`
        : "Оплата наличными: договоритесь с клиентом о встрече";
    // Уведомление после ответа: клиент не ждёт Telegram/SMTP, а сбой аудита не превратит созданную заявку в 500
    after(async () => {
      try {
        const notification = await dispatchNewRequestNotification({
          requestId: created.id,
          subject: `Новая заявка #${created.number}`,
          text: [
            `Новая заявка #${created.number} · ${created.status}`,
            `${created.giveAmount.toString()} ${created.giveCurrency} → ${created.getAmount.toString()} ${created.getCurrency}`,
            created.locationCity ?? "",
            payoutLine,
            depositLine,
            `Telegram: ${created.telegramUsername}`,
          ].filter(Boolean).join("\n"),
        });
        await writeAudit({
          action: "REQUEST_NOTIFICATION_DISPATCHED",
          entityType: "ExchangeRequest",
          entityId: created.id,
          metadata: notification,
        });
      } catch (error) {
        console.error(`New request #${created.number} notification failed`, error);
      }
    });
    return NextResponse.json(
      {
        requestId: created.id,
        number: created.number,
        token: created.publicToken,
        status: created.status,
        receivedAt: created.createdAt,
      },
      { status: 201 },
    );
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
    if (error instanceof CurrencyUnavailableError) {
      return badRequest("CURRENCY_UNAVAILABLE", "Направление обмена недоступно. Обновите страницу и выберите валюты заново.");
    }
    if (error instanceof RatesUnavailableError) {
      console.warn("Exchange request rejected: no live rates", error.tickers);
      return NextResponse.json({ error: { code: "RATES_UNAVAILABLE", message: "Курс временно недоступен. Попробуйте через минуту или напишите нам в Telegram." } }, { status: 503 });
    }
    if (error instanceof z.ZodError) return NextResponse.json({ error: { code: "VALIDATION_ERROR", message: "Проверьте заполнение формы", fieldErrors: error.flatten().fieldErrors } }, { status: 400 });
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      // Две одновременные отправки с одним ключом: вторая получает уже созданную заявку
      const duplicate = await findByIdempotencyKey(idempotencyKey).catch(() => null);
      if (duplicate) return duplicate;
      return NextResponse.json({ error: { code: "DUPLICATE_SUBMIT", message: "Заявка с таким идентификатором уже существует" } }, { status: 409 });
    }
    console.error("Public exchange request failed", error);
    return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: "Не удалось создать заявку" } }, { status: 500 });
  }
}
