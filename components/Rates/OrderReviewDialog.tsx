"use client";

import {useTranslations} from "next-intl";
import {Loader2, ShieldAlert} from "lucide-react";
import {Dialog, DialogContent, DialogDescription, DialogTitle} from "@/components/ui/dialog";
import {ORDER_TTL_MINUTES, type AssetCategory} from "@/lib/requests/order-flow";
import {maskAccount, normalizeAccount} from "@/lib/requests/payout-details";
import type {PayoutValues} from "@/components/Rates/PayoutFields";

export type ReviewData = {
    giveAmount: string;
    giveLabel: string;
    getAmount: string;
    getLabel: string;
    rate: string;
    giveCategory: AssetCategory;
    getCategory: AssetCategory;
    giveChain: string | null;
    city: string;
    telegram: string;
    phone: string;
    email: string;
    payout: PayoutValues;
};

type Props = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    data: ReviewData | null;
    submitting: boolean;
    error: string | null;
    onConfirm: () => void;
};

/** Шаг 2 из 3: клиент сверяет заявку до её создания. В БД на этом шаге ещё ничего не записано. */
export function OrderReviewDialog({open, onOpenChange, data, submitting, error, onConfirm}: Props) {
    const t = useTranslations("ExchangeForm.review");
    if (!data) return null;

    const rows: Array<[string, string, boolean?]> = [
        [t("send"), `${data.giveAmount} ${data.giveLabel}`],
        [t("receive"), `${data.getAmount} ${data.getLabel}`],
        [t("rate"), data.rate],
    ];
    if (data.giveCategory === "CASH" || data.getCategory === "CASH") rows.push([t("city"), data.city]);
    if (data.getCategory === "CRYPTO") {
        rows.push([t("wallet"), data.payout.walletAddress, true]);
        if (data.payout.walletMemo) rows.push([t("memo"), data.payout.walletMemo, true]);
    }
    if (data.getCategory === "PAYMENT") {
        rows.push([t("account"), maskAccount(normalizeAccount(data.payout.recipientAccount)), true]);
        rows.push([t("name"), data.payout.recipientName]);
    }
    rows.push([t("telegram"), `@${data.telegram}`]);
    if (data.phone) rows.push([t("phone"), `+${data.phone}`]);
    if (data.email) rows.push([t("email"), data.email]);
    if (data.payout.comment.trim()) rows.push([t("comment"), data.payout.comment.trim()]);

    return (
        <Dialog open={open} onOpenChange={(next) => !submitting && onOpenChange(next)}>
            <DialogContent
                className="max-h-[92vh] overflow-y-auto bg-white p-5 font-rubik text-[#171717] sm:max-w-lg sm:p-7 rounded-[1.75rem]"
                closeButtonClass="text-neutral-500 hover:text-black"
            >
                <DialogTitle className="pr-8 text-center font-getvoip text-2xl font-bold leading-tight">{t("title")}</DialogTitle>
                <DialogDescription className="sr-only">{t("rateLock", {hours: ORDER_TTL_MINUTES / 60})}</DialogDescription>

                <dl className="divide-y divide-neutral-100 rounded-2xl border border-neutral-200">
                    {rows.map(([label, value, mono]) => (
                        <div key={label} className="flex items-start justify-between gap-4 px-4 py-3 text-sm">
                            <dt className="shrink-0 text-neutral-500">{label}</dt>
                            <dd className={`min-w-0 text-right font-medium break-all ${mono ? "font-mono text-xs" : ""}`}>{value}</dd>
                        </div>
                    ))}
                </dl>

                <div className="space-y-2 text-xs leading-relaxed text-neutral-600">
                    <p>{t("rateLock", {hours: ORDER_TTL_MINUTES / 60})}</p>
                    {data.giveCategory === "CRYPTO" && <p>{t("cryptoGive", {network: data.giveChain ?? ""})}</p>}
                    {data.getCategory === "CASH" && <p>{t("cashGet")}</p>}
                    {data.giveCategory === "CRYPTO" && (
                        <p className="flex items-start gap-1.5"><ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#7134C2]"/>{t("aml")}</p>
                    )}
                </div>

                {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-medium text-red-700">{error}</p>}

                <div className="grid grid-cols-2 gap-3">
                    <button
                        type="button"
                        disabled={submitting}
                        onClick={() => onOpenChange(false)}
                        className="rounded-xl border border-neutral-300 py-3.5 text-sm font-semibold hover:bg-neutral-50 disabled:opacity-60 cursor-pointer"
                    >
                        {t("edit")}
                    </button>
                    <button
                        type="button"
                        disabled={submitting}
                        onClick={onConfirm}
                        className="rounded-xl bg-[#171717] py-3.5 font-getvoip text-base font-bold uppercase text-[#F0F0F0] hover:bg-black disabled:opacity-60 cursor-pointer"
                    >
                        {submitting
                            ? <span className="flex items-center justify-center gap-2"><Loader2 className="h-4 w-4 animate-spin"/>{t("creating")}</span>
                            : t("confirm")}
                    </button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
