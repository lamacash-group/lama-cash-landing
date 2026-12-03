"use client";

import {useTranslations} from "next-intl";
import {Banknote, Wallet} from "lucide-react";
import {chainNeedsMemo, type AssetCategory} from "@/lib/requests/order-flow";
import type {PayoutErrorCode, PayoutField} from "@/lib/requests/payout-details";

export type PayoutValues = Record<PayoutField, string> & { comment: string };

type Props = {
    giveCategory: AssetCategory;
    getCategory: AssetCategory;
    /** Сеть кошелька, на который клиент получает крипту (TRC20, BTC…). */
    getChain: string | null;
    city: string;
    values: PayoutValues;
    errors: Partial<Record<PayoutField, PayoutErrorCode>>;
    onChange: (patch: Partial<PayoutValues>) => void;
};

const inputClass = "mt-2 w-full rounded-xl border px-4 py-3 text-[#171717] outline-none focus:border-[#7134C2]";

/**
 * Поля «куда получить» по категории валюты «получаю»: кошелёк, реквизиты платёжки или подсказка про выдачу наличных.
 * Плюс подсказка, как клиент будет платить, если отдаёт наличные или платёжку.
 */
export function PayoutFields({giveCategory, getCategory, getChain, city, values, errors, onChange}: Props) {
    const t = useTranslations("ExchangeForm");
    const errorText = (field: PayoutField) => {
        const code = errors[field];
        return code ? t(`errors.${code}`, {network: getChain ?? ""}) : null;
    };
    const showMemo = getCategory === "CRYPTO" && getChain !== null && chainNeedsMemo(getChain);

    return (
        <div className="space-y-4">
            {getCategory === "CRYPTO" && (
                <fieldset className="space-y-3">
                    <legend className="mb-1 flex items-center gap-2 text-sm font-semibold"><Wallet className="h-4 w-4 text-[#7134C2]"/>{t("payoutTitle")}</legend>
                    <label className="block text-sm font-medium">
                        {t("walletLabel", {network: getChain ?? ""})} <span className="text-red-600">*</span>
                        <input
                            value={values.walletAddress}
                            onChange={(e) => onChange({walletAddress: e.target.value.trim()})}
                            placeholder={t("walletPlaceholder")}
                            spellCheck={false}
                            autoComplete="off"
                            aria-invalid={Boolean(errors.walletAddress)}
                            className={`${inputClass} font-mono text-sm ${errors.walletAddress ? "border-red-500" : "border-gray-300"}`}
                        />
                    </label>
                    {errorText("walletAddress")
                        ? <p role="alert" className="text-xs font-medium text-red-600">{errorText("walletAddress")}</p>
                        : <p className="text-xs text-neutral-500">{t("walletHint")}</p>}
                    {showMemo && (
                        <label className="block text-sm font-medium">
                            {t("memoLabel")}
                            <input
                                value={values.walletMemo}
                                onChange={(e) => onChange({walletMemo: e.target.value})}
                                placeholder={t("memoPlaceholder")}
                                autoComplete="off"
                                className={`${inputClass} ${errors.walletMemo ? "border-red-500" : "border-gray-300"}`}
                            />
                            {errorText("walletMemo") && <span role="alert" className="mt-1 block text-xs font-medium text-red-600">{errorText("walletMemo")}</span>}
                        </label>
                    )}
                </fieldset>
            )}

            {getCategory === "PAYMENT" && (
                <fieldset className="grid gap-3 sm:grid-cols-2">
                    <legend className="mb-1 flex items-center gap-2 text-sm font-semibold sm:col-span-2"><Wallet className="h-4 w-4 text-[#7134C2]"/>{t("payoutTitle")}</legend>
                    <label className="block text-sm font-medium sm:col-span-2">
                        {t("accountLabel")} <span className="text-red-600">*</span>
                        <input
                            value={values.recipientAccount}
                            onChange={(e) => onChange({recipientAccount: e.target.value})}
                            placeholder={t("accountPlaceholder")}
                            autoComplete="off"
                            inputMode="text"
                            aria-invalid={Boolean(errors.recipientAccount)}
                            className={`${inputClass} ${errors.recipientAccount ? "border-red-500" : "border-gray-300"}`}
                        />
                        {errorText("recipientAccount") && <span role="alert" className="mt-1 block text-xs font-medium text-red-600">{errorText("recipientAccount")}</span>}
                    </label>
                    <label className="block text-sm font-medium sm:col-span-2">
                        {t("nameLabel")} <span className="text-red-600">*</span>
                        <input
                            value={values.recipientName}
                            onChange={(e) => onChange({recipientName: e.target.value})}
                            placeholder={t("namePlaceholder")}
                            autoComplete="name"
                            aria-invalid={Boolean(errors.recipientName)}
                            className={`${inputClass} ${errors.recipientName ? "border-red-500" : "border-gray-300"}`}
                        />
                        {errorText("recipientName") && <span role="alert" className="mt-1 block text-xs font-medium text-red-600">{errorText("recipientName")}</span>}
                    </label>
                </fieldset>
            )}

            {(getCategory === "CASH" || giveCategory === "CASH" || giveCategory === "PAYMENT") && (
                <div className="space-y-1.5 rounded-2xl border border-neutral-200 bg-white/70 p-4 text-xs leading-relaxed text-neutral-700">
                    <div className="flex items-start gap-2">
                        <Banknote className="mt-0.5 h-4 w-4 shrink-0 text-[#7134C2]"/>
                        <div className="space-y-1">
                            {getCategory === "CASH" && <p>{t("cashGetNote", {city})}</p>}
                            {giveCategory === "CASH" && <p>{t("cashGiveNote", {city})}</p>}
                            {giveCategory === "PAYMENT" && <p>{t("paymentGiveNote")}</p>}
                        </div>
                    </div>
                </div>
            )}

            {(getCategory === "CASH" || giveCategory === "CASH") && (
                <label className="block text-sm font-medium">
                    {t("commentLabel")}
                    <textarea
                        value={values.comment}
                        onChange={(e) => onChange({comment: e.target.value})}
                        placeholder={t("commentPlaceholder")}
                        rows={2}
                        maxLength={500}
                        className={`${inputClass} resize-none border-gray-300 text-sm`}
                    />
                </label>
            )}
        </div>
    );
}
