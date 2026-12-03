import "server-only";

import { randomBytes } from "node:crypto";
import { db } from "@/lib/db";
import { getAttentionReasons, requiresAttention } from "@/lib/domain/policy";
import { writeAudit } from "@/lib/audit/audit-service";
import { allocateDepositAddress, type AllocatedDepositAddress } from "@/lib/payments/deposit-address";
import { allocatePaymentRequisite, type AllocatedPaymentRequisite } from "@/lib/payments/payment-requisites";
import { ensureFreeWestWalletAddress } from "@/lib/payments/westwallet/pool";
import { rateKeyOf } from "@/lib/rates/currency-codes";
import { chainOf, initialOrderStatus, orderExpiresAt, type AssetCategory } from "@/lib/requests/order-flow";
import type { PayoutDetails } from "@/lib/requests/payout-details";
import type { ExchangeRequestInput } from "@/lib/validation/exchange-request";
import { PartnerCommissionModel, Prisma } from "@prisma/client";

export interface ReferralPartnerInfo {
  partnerId: string;
  referralCode: string;
  partnerCommissionModel: PartnerCommissionModel;
  partnerCommissionPercent: number | Prisma.Decimal;
}

export type RequestCurrencyInfo = {
  ticker: string;
  assetCategory: AssetCategory;
  network: string | null;
  rateTicker: string | null;
};

/** Секрет ссылки /order/<token>: 32 символа base64url, ~192 бита. По номеру заявки страницу не открыть. */
export function generatePublicToken(): string {
  return randomBytes(24).toString("base64url");
}

export async function createExchangeRequest(
  input: ExchangeRequestInput,
  calculation: {
    getAmount: number;
    rateValue: number;
    snapshot: unknown;
    giveCurrencyInfo: RequestCurrencyInfo | null;
    getCurrencyInfo: RequestCurrencyInfo | null;
  },
  payout: PayoutDetails,
  referralPartner?: ReferralPartnerInfo | null,
) {
  const giveCategory: AssetCategory = calculation.giveCurrencyInfo?.assetCategory ?? "CRYPTO";
  const getCategory: AssetCategory = calculation.getCurrencyInfo?.assetCategory ?? "CRYPTO";
  const getChain = calculation.getCurrencyInfo ? chainOf(calculation.getCurrencyInfo) : null;
  const giveChain = calculation.giveCurrencyInfo ? chainOf(calculation.giveCurrencyInfo) : null;

  const reasons = getAttentionReasons({
    phone: input.phone,
    email: input.email,
    walletAddress: payout.walletAddress,
    amlStatus: "NOT_CHECKED",
  });

  const extendedSnapshot = {
    ...(typeof calculation.snapshot === "object" && calculation.snapshot !== null ? calculation.snapshot : {}),
    clientAmlPrecheck: input.amlOption,
    clientTermsAccepted: input.termsAccepted,
  };
  const rateCapturedAt = new Date((calculation.snapshot as { capturedAt: string }).capturedAt);
  const giveAsset = calculation.giveCurrencyInfo ? rateKeyOf(calculation.giveCurrencyInfo) : null;

  // Пул WestWallet пуст: сгенерировать адрес сейчас, до транзакции (внутри неё HTTP нельзя)
  if (giveCategory === "CRYPTO" && giveChain && giveAsset) await ensureFreeWestWalletAddress(giveAsset, giveChain);

  const { request, deposit, requisite } = await db.$transaction(async (tx) => {
    const created = await tx.exchangeRequest.create({
      data: {
        publicToken: generatePublicToken(),
        giveAmount: new Prisma.Decimal(input.giveAmount.replace(",", ".")),
        giveCurrency: input.giveCurrency,
        getAmount: new Prisma.Decimal(calculation.getAmount),
        getCurrency: input.getCurrency,
        giveCategory,
        getCategory,
        locationCountry: input.location.country,
        locationCity: input.location.city,
        rateValue: new Prisma.Decimal(calculation.rateValue),
        rateSnapshot: extendedSnapshot as Prisma.InputJsonValue,
        rateCapturedAt,
        telegramUsername: input.telegram,
        phone: input.phone || null,
        email: input.email || null,
        comment: input.comment || null,
        ...(input.idempotencyKey ? { idempotencyKey: input.idempotencyKey } : {}),
        // Кошелёк клиента для получения крипты: по нему же менеджер запускает AML
        walletAddress: payout.walletAddress,
        walletMemo: payout.walletMemo,
        walletAsset: payout.walletAddress ? (calculation.getCurrencyInfo?.rateTicker ?? input.getCurrency) : null,
        walletNetwork: payout.walletAddress ? getChain : null,
        recipientAccount: payout.recipientAccount,
        recipientName: payout.recipientName,
        attentionReasons: reasons as unknown as Prisma.InputJsonValue,
        requiresAttention: requiresAttention(reasons),
        ...(referralPartner
          ? {
              partnerId: referralPartner.partnerId,
              referralCode: referralPartner.referralCode,
              partnerCommissionModel: referralPartner.partnerCommissionModel,
              partnerCommissionPercent: new Prisma.Decimal(referralPartner.partnerCommissionPercent.toString()),
            }
          : {}),
      },
    });

    // Адрес выдаём, когда клиент отдаёт крипту; реквизиты из пула, когда платёжку.
    // Нет ни того, ни другого (или наличные) → заявка NEW, реквизиты или встречу оператор согласует вручную.
    const allocated: AllocatedDepositAddress | null =
      giveCategory === "CRYPTO" && giveChain && giveAsset
        ? await allocateDepositAddress(tx, { requestId: created.id, network: giveChain, asset: giveAsset })
        : null;
    const requisite: AllocatedPaymentRequisite | null =
      giveCategory === "PAYMENT" ? await allocatePaymentRequisite(tx, input.giveCurrency) : null;

    const status = initialOrderStatus(giveCategory, Boolean(allocated || requisite));
    const updated = await tx.exchangeRequest.update({
      where: { id: created.id },
      data: {
        status,
        // Срок фиксации курса считаем от момента котировки, а не от записи в БД
        expiresAt: status === "AWAITING_PAYMENT" ? orderExpiresAt(rateCapturedAt) : null,
        ...(allocated
          ? {
              depositAddressId: allocated.id,
              depositAddress: allocated.address,
              depositNetwork: allocated.network,
              depositMemo: allocated.memo,
            }
          : {}),
        ...(requisite
          ? {
              paymentRequisiteId: requisite.id,
              paymentAccount: requisite.account,
              paymentHolder: requisite.holderName,
              paymentInstructions: requisite.instructions,
            }
          : {}),
      },
    });
    return { request: updated, deposit: allocated, requisite };
  });

  await writeAudit({
    action: "REQUEST_CREATED",
    entityType: "ExchangeRequest",
    entityId: request.id,
    after: {
      status: request.status,
      number: request.number,
      giveCategory,
      getCategory,
      depositProvider: deposit?.provider ?? null,
      depositShared: deposit?.shared ?? null,
      depositMissing: giveCategory === "CRYPTO" && !deposit,
      paymentRequisiteId: requisite?.id ?? null,
      requisiteMissing: giveCategory === "PAYMENT" && !requisite,
    },
  });
  return { request, deposit, requisite };
}
