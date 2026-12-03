import type {Metadata} from "next";
import Image from "next/image";
import QRCode from "qrcode";
import {getTranslations, setRequestLocale} from "next-intl/server";
import {AlertTriangle, CheckCircle2, Clock, Info, Loader2, MessageCircle, XCircle} from "lucide-react";
import {Link} from "@/app/i18n/navigation";
import {getOrderByToken, type OrderView} from "@/lib/requests/order-service";
import {isManualOrder, isTerminalStatus, ORDER_STEPS, ORDER_TTL_MINUTES, orderProgress} from "@/lib/requests/order-flow";
import {OrderStepper} from "@/components/Order/OrderStepper";
import {CopyButton, Countdown, OrderActions, OrderAutoRefresh} from "@/components/Order/OrderClientParts";

export const dynamic = "force-dynamic";

const SUPPORT_TELEGRAM = "https://t.me/lama_cash_manager";

type Props = { params: Promise<{ locale: string; token: string }> };

/** Личная страница заявки по секретной ссылке: не индексируется и не попадает в sitemap. */
export async function generateMetadata({params}: Props): Promise<Metadata> {
    const {locale} = await params;
    setRequestLocale(locale);
    const t = await getTranslations({locale, namespace: "Order"});
    return {
        title: t("metaTitle"),
        robots: {index: false, follow: false, nocache: true},
        referrer: "no-referrer",
    };
}

function formatAmount(value: string, locale: string): string {
    const n = Number(value);
    if (!Number.isFinite(n)) return value;
    return n.toLocaleString(locale === "en" ? "en-US" : "uk-UA", {maximumFractionDigits: n >= 100 ? 2 : 8});
}

function formatRate(value: number, locale: string): string {
    const digits = value >= 100 ? 2 : value >= 1 ? 4 : 8;
    return value.toLocaleString(locale === "en" ? "en-US" : "uk-UA", {maximumFractionDigits: digits});
}

function formatDateTime(iso: string, locale: string): string {
    return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : locale === "ru" ? "ru-RU" : "uk-UA", {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone: "Europe/Kyiv",
    }).format(new Date(iso));
}

function statusMessageKey(order: OrderView): string {
    if (order.status === "NEW") {
        if (order.giveCategory === "CASH") return "NEW_CASH";
        if (order.giveCategory === "PAYMENT") return "NEW_PAYMENT";
        return "NEW_CRYPTO";
    }
    if (order.status === "IN_PROGRESS" && order.getCategory === "CASH") return "IN_PROGRESS_CASH";
    if (order.status === "AWAITING_PAYMENT") return "";
    // Процессинг подтвердил поступление: клиенту не нужно ждать «проверки поступления»
    if (order.status === "PAYMENT_CHECK" && order.paymentConfirmedAt) return "PAYMENT_RECEIVED";
    if (order.status === "PAYMENT_CHECK" && order.giveCategory !== "CRYPTO") return "PAYMENT_CHECK_FIAT";
    return order.status;
}

export default async function OrderPage({params}: Props) {
    const {locale, token} = await params;
    setRequestLocale(locale);
    const t = await getTranslations({locale, namespace: "Order"});
    const order = await getOrderByToken(token);

    if (!order) {
        return (
            <main className="min-h-[70vh] bg-[#F0F0F0] px-4 py-16 font-rubik text-[#171717]">
                <div className="mx-auto max-w-xl rounded-[1.75rem] bg-white p-8 text-center shadow-xl">
                    <h1 className="text-2xl font-bold">{t("notFoundTitle")}</h1>
                    <p className="mt-3 text-neutral-600">{t("notFoundText")}</p>
                    <a href={SUPPORT_TELEGRAM} target="_blank" rel="noopener noreferrer"
                       className="mt-6 inline-flex items-center gap-2 rounded-xl bg-[#171717] px-5 py-3 text-sm font-semibold text-white hover:bg-black">
                        <MessageCircle className="h-4 w-4"/> Telegram
                    </a>
                </div>
            </main>
        );
    }

    const progress = orderProgress(order.status, {
        clientPaidAt: order.clientPaidAt ? new Date(order.clientPaidAt) : null,
        paymentConfirmedAt: order.paymentConfirmedAt ? new Date(order.paymentConfirmedAt) : null,
    });
    const closedLabel = progress.closed ? t(`closed.${order.status as "CANCELLED" | "EXPIRED" | "REJECTED"}`) : undefined;
    const fiat = order.giveCategory !== "CRYPTO";
    const showPayment = order.status === "AWAITING_PAYMENT" && (order.deposit !== null || order.requisite !== null);
    const qrSvg = showPayment && order.deposit
        ? await QRCode.toString(order.deposit.address, {type: "svg", margin: 1, errorCorrectionLevel: "M", color: {dark: "#171717", light: "#ffffff"}})
        : null;
    const messageKey = statusMessageKey(order);
    const terminal = isTerminalStatus(order.status);
    const stepLabels = Object.fromEntries(ORDER_STEPS.map((step) => [step, t(`steps.${step}`)])) as Record<(typeof ORDER_STEPS)[number], string>;
    const network = order.deposit?.network ?? "";

    const detailRows: Array<[string, React.ReactNode]> = [
        [t("details.send"), <AmountCell key="give" amount={formatAmount(order.giveAmount, locale)} label={order.giveLabel} icon={order.giveIcon}/>],
        [t("details.receive"), <AmountCell key="get" amount={formatAmount(order.getAmount, locale)} label={order.getLabel} icon={order.getIcon}/>],
        // Фактический курс с учётом комиссии: rateValue в заявке хранится до комиссии
        [t("details.rate"), effectiveRateText(order, locale)],
    ];
    if (order.giveCategory === "CASH" || order.getCategory === "CASH") {
        detailRows.push([t("details.city"), [order.city, order.country].filter(Boolean).join(", ")]);
    }
    if (order.payout.walletAddress) {
        detailRows.push([t("details.wallet"), <span key="w" className="font-mono text-xs break-all">{order.payout.walletAddress}</span>]);
        if (order.payout.walletMemo) detailRows.push([t("details.memo"), order.payout.walletMemo]);
    }
    if (order.payout.recipientAccountMasked) {
        detailRows.push([t("details.account"), <span key="a" className="font-mono text-sm">{order.payout.recipientAccountMasked}</span>]);
        if (order.payout.recipientName) detailRows.push([t("details.name"), order.payout.recipientName]);
    }
    detailRows.push([t("details.telegram"), order.contacts.telegram.startsWith("@") ? order.contacts.telegram : `@${order.contacts.telegram}`]);
    if (order.contacts.phone) detailRows.push([t("details.phone"), `+${order.contacts.phone}`]);
    if (order.contacts.email) detailRows.push([t("details.email"), order.contacts.email]);
    if (order.clientTxHash) {
        detailRows.push(fiat
            ? [t("details.paymentReference"), order.clientTxHash]
            : [t("details.txHash"), <span key="tx" className="font-mono text-xs break-all">{order.clientTxHash}</span>]);
    }

    const actionTexts = {
        txLabel: fiat ? t("paid.fiatLabel") : t("paid.txLabel"),
        txPlaceholder: fiat ? t("paid.fiatPlaceholder") : t("paid.txPlaceholder"),
        paidButton: t("paid.button"),
        paidHint: fiat ? t("paid.fiatHint") : t("paid.hint"),
        cancelButton: t("cancel.button"),
        cancelConfirm: t("cancel.confirm"),
        errors: {
            NOT_FOUND: t("errors.NOT_FOUND"),
            NOT_ALLOWED: t("errors.NOT_ALLOWED"),
            EXPIRED: t("errors.EXPIRED"),
            INVALID: fiat ? t("errors.INVALID_REFERENCE") : t("errors.INVALID"),
            INTERNAL: t("errors.INTERNAL"),
            network: t("errors.network"),
        },
    };

    // Ни адреса, ни реквизитов клиенту не выдавали (наличные, пустой пул): заявку ведёт оператор,
    // степпер и таймер не нужны, показываем детали заявки и связь с оператором
    if (isManualOrder(order)) {
        const closed = order.status === "CANCELLED" || order.status === "REJECTED" || order.status === "EXPIRED";
        const manualMessage = order.status === "NEW"
            ? t(`status.${statusMessageKey(order)}`)
            : order.status === "IN_PROGRESS"
                ? (order.getCategory === "CASH" ? t("status.IN_PROGRESS_CASH") : t("simple.inProgress"))
                : t(`status.${order.status}`);
        return (
            <main className="min-h-[85vh] bg-[#F0F0F0] px-4 py-10 font-rubik text-[#171717] md:px-8">
                {!terminal && <OrderAutoRefresh/>}
                <section className="mx-auto max-w-xl space-y-6 rounded-[1.75rem] bg-white p-6 shadow-sm md:p-8">
                    <div className="flex flex-col items-center text-center">
                        <div className={`flex h-16 w-16 items-center justify-center rounded-full ${closed ? "bg-red-50 text-red-500" : "bg-emerald-50 text-emerald-500"}`}>
                            {closed ? <XCircle className="h-9 w-9"/> : <CheckCircle2 className="h-9 w-9"/>}
                        </div>
                        <h1 className="mt-4 font-getvoip text-2xl font-bold uppercase md:text-3xl">
                            {closed ? t("title", {number: order.number}) : t("simple.title")}
                        </h1>
                        {!closed && <p className="mt-2 text-sm text-neutral-600">{t("simple.subtitle", {number: order.number})}</p>}
                        <span className={`mt-4 inline-flex rounded-full border px-3 py-1 text-xs font-semibold ${
                            closed ? "border-red-200 bg-red-50 text-red-700"
                                : order.status === "COMPLETED" ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                                    : "border-amber-200 bg-amber-50 text-amber-800"}`}>
                            {t(`simple.badge.${order.status}`)}
                        </span>
                    </div>

                    <div>
                        <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-neutral-500">{t("details.title")}</h2>
                        <dl className="divide-y divide-neutral-100 rounded-2xl border border-neutral-200">
                            {detailRows.map(([label, value]) => (
                                <div key={label} className="flex items-start justify-between gap-4 px-4 py-3 text-sm">
                                    <dt className="shrink-0 text-neutral-500">{label}</dt>
                                    <dd className="min-w-0 text-right font-medium">{value}</dd>
                                </div>
                            ))}
                        </dl>
                    </div>

                    <div role="status" className="flex flex-col items-center gap-2 rounded-2xl bg-purple-50 p-5 text-center text-[#3b1d66]">
                        <MessageCircle className="h-6 w-6 text-[#7134C2]"/>
                        <p className="text-sm font-medium">{manualMessage}</p>
                        {!terminal && <p className="text-xs text-neutral-500">{t("simple.contactHint")}</p>}
                    </div>

                    <div className="space-y-3">
                        <a href={SUPPORT_TELEGRAM} target="_blank" rel="noopener noreferrer"
                           className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#171717] py-4 font-getvoip text-lg font-bold uppercase text-[#F0F0F0] hover:bg-black">
                            <MessageCircle className="h-5 w-5"/>{t("simple.telegram")}
                        </a>
                        <OrderActions token={token} canMarkPaid={false} canCancel={order.canCancel} texts={actionTexts}/>
                        <Link href={terminal ? "/rates" : "/"}
                              className="flex w-full items-center justify-center rounded-xl border border-neutral-300 py-3 text-sm font-semibold hover:border-[#171717]">
                            {terminal ? t("newExchange") : t("simple.home")}
                        </Link>
                    </div>
                    <p className="text-center text-xs text-neutral-500">{t("saveLink")}</p>
                </section>
            </main>
        );
    }

    return (
        <main className="min-h-[85vh] bg-[#F0F0F0] px-4 py-10 font-rubik text-[#171717] md:px-8">
            {!terminal && <OrderAutoRefresh/>}
            <div className="mx-auto max-w-5xl space-y-6">
                <header className="flex flex-wrap items-end justify-between gap-3">
                    <div>
                        <h1 className="font-getvoip text-3xl font-bold uppercase md:text-5xl">{t("title", {number: order.number})}</h1>
                        <p className="mt-1 text-sm text-neutral-600">{order.giveLabel} → {order.getLabel}</p>
                    </div>
                    <p className="max-w-sm text-xs text-neutral-500">{t("saveLink")}</p>
                </header>

                <section className="rounded-[1.75rem] bg-white p-5 shadow-sm md:p-7">
                    <OrderStepper progress={progress} labels={stepLabels} closedLabel={closedLabel}
                                  createdAt={formatDateTime(order.createdAt, locale)}/>
                    {messageKey && (
                        <div role="status"
                             className={`mt-6 flex items-start gap-3 rounded-2xl p-4 text-sm ${progress.closed ? "bg-red-50 text-red-800" : progress.done ? "bg-emerald-50 text-emerald-800" : "bg-purple-50 text-[#3b1d66]"}`}>
                            {progress.closed ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0"/> : progress.done ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0"/> : <Info className="mt-0.5 h-4 w-4 shrink-0"/>}
                            <span>{t(`status.${messageKey}`)}</span>
                        </div>
                    )}
                </section>

                <div className={`grid gap-6 ${showPayment ? "lg:grid-cols-[1.4fr_1fr]" : "mx-auto max-w-2xl"}`}>
                    {showPayment && order.deposit && (
                        <section className="space-y-5 rounded-[1.75rem] bg-white p-5 shadow-sm md:p-7">
                            <h2 className="text-xl font-bold md:text-2xl">{t("payment.title")}</h2>
                            <div className="flex flex-col items-center gap-5 xl:flex-row xl:items-start">
                                {qrSvg && (
                                    <div role="img" aria-label={t("payment.qrAlt")}
                                         className="h-44 w-44 shrink-0 rounded-2xl border border-neutral-200 bg-white p-2 [&>svg]:h-full [&>svg]:w-full"
                                         dangerouslySetInnerHTML={{__html: qrSvg}}/>
                                )}
                                <div className="w-full min-w-0 space-y-3">
                                    <PayField label={t("payment.amount")}>
                                        <span className="text-lg font-bold">{formatAmount(order.giveAmount, locale)} {order.giveLabel}</span>
                                        <CopyButton value={order.giveAmount} label={t("payment.copy")} copiedLabel={t("payment.copied")}/>
                                    </PayField>
                                    <PayField label={t("payment.address")}>
                                        <span className="font-mono text-sm break-all">{order.deposit.address}</span>
                                        <CopyButton value={order.deposit.address} label={t("payment.copy")} copiedLabel={t("payment.copied")}/>
                                    </PayField>
                                    <PayField label={t("payment.network")}>
                                        <span className="font-semibold">{network}</span>
                                    </PayField>
                                    {order.deposit.memo && (
                                        <PayField label={t("payment.memo")}>
                                            <span className="font-mono font-semibold">{order.deposit.memo}</span>
                                            <CopyButton value={order.deposit.memo} label={t("payment.copy")} copiedLabel={t("payment.copied")}/>
                                        </PayField>
                                    )}
                                </div>
                            </div>
                            <ul className="space-y-1.5 rounded-2xl bg-amber-50 p-4 text-xs leading-relaxed text-amber-900">
                                <li>{t("payment.onlyAsset", {asset: order.giveAsset, network})}</li>
                                <li>{t("payment.exact")}</li>
                                {!order.depositShared && <li>{t("payment.unique")}</li>}
                                {(order.deposit.memo || order.depositNeedsMemo) && <li className="font-semibold">{t("payment.memoWarning")}</li>}
                            </ul>
                        </section>
                    )}

                    {showPayment && !order.deposit && order.requisite && (
                        <section className="space-y-5 rounded-[1.75rem] bg-white p-5 shadow-sm md:p-7">
                            <h2 className="text-xl font-bold md:text-2xl">{t("payment.title")}</h2>
                            <div className="space-y-3">
                                <PayField label={t("payment.amount")}>
                                    <span className="text-lg font-bold">{formatAmount(order.giveAmount, locale)} {order.giveLabel}</span>
                                    <CopyButton value={order.giveAmount} label={t("payment.copy")} copiedLabel={t("payment.copied")}/>
                                </PayField>
                                <PayField label={t("payment.account")}>
                                    <span className="font-mono text-sm break-all">{order.requisite.account}</span>
                                    <CopyButton value={order.requisite.account} label={t("payment.copy")} copiedLabel={t("payment.copied")}/>
                                </PayField>
                                {order.requisite.holder && (
                                    <PayField label={t("payment.holder")}>
                                        <span className="font-semibold">{order.requisite.holder}</span>
                                        <CopyButton value={order.requisite.holder} label={t("payment.copy")} copiedLabel={t("payment.copied")}/>
                                    </PayField>
                                )}
                            </div>
                            <ul className="space-y-1.5 rounded-2xl bg-amber-50 p-4 text-xs leading-relaxed text-amber-900">
                                {order.requisite.instructions && <li className="font-semibold whitespace-pre-line">{order.requisite.instructions}</li>}
                                <li>{t("payment.fiatExact")}</li>
                                <li>{t("payment.fiatReference", {number: order.number})}</li>
                                <li>{t("payment.fiatOwnAccount")}</li>
                            </ul>
                        </section>
                    )}

                    <aside className="space-y-5 rounded-[1.75rem] bg-white p-5 shadow-sm md:p-7">
                        {showPayment && order.incoming && (
                            <div role="status" className="flex items-start gap-3 rounded-2xl bg-emerald-50 p-4 text-sm text-emerald-900">
                                {order.incoming.state === "detected"
                                    ? <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin"/>
                                    : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0"/>}
                                <div>
                                    <div className="font-semibold">
                                        {t(order.incoming.state === "detected" ? "incoming.detectedTitle" : "incoming.receivedTitle", {
                                            amount: formatAmount(order.incoming.amount, locale),
                                            asset: order.giveAsset,
                                        })}
                                    </div>
                                    <div className="mt-1 text-xs">
                                        {t(order.incoming.state === "detected" ? "incoming.detectedText" : "incoming.receivedText", {confirmations: order.incoming.confirmations})}
                                    </div>
                                </div>
                            </div>
                        )}
                        {showPayment && order.expiresAt && !order.incoming && (
                            <div className="flex items-center justify-between gap-3 rounded-2xl bg-neutral-50 p-4">
                                <div>
                                    <div className="flex items-center gap-1.5 text-xs text-neutral-500"><Clock className="h-3.5 w-3.5"/>{t("payment.validUntil")}</div>
                                    <div className="mt-1 text-sm font-semibold">{formatDateTime(order.expiresAt, locale)}</div>
                                </div>
                                <Countdown expiresAt={order.expiresAt} totalMinutes={ORDER_TTL_MINUTES} label={t("payment.timeLeft")}/>
                            </div>
                        )}

                        <div>
                            <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-neutral-500">{t("details.title")}</h2>
                            <dl className="divide-y divide-neutral-100 rounded-2xl border border-neutral-200">
                                {detailRows.map(([label, value]) => (
                                    <div key={label} className="flex items-start justify-between gap-4 px-4 py-3 text-sm">
                                        <dt className="shrink-0 text-neutral-500">{label}</dt>
                                        <dd className="min-w-0 text-right font-medium">{value}</dd>
                                    </div>
                                ))}
                            </dl>
                        </div>

                        <OrderActions
                            token={token}
                            canMarkPaid={order.canMarkPaid}
                            canCancel={order.canCancel}
                            texts={actionTexts}
                        />

                        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-neutral-100 pt-4 text-sm">
                            <a href={SUPPORT_TELEGRAM} target="_blank" rel="noopener noreferrer"
                               className="inline-flex items-center gap-2 font-medium text-[#7134C2] hover:underline">
                                <MessageCircle className="h-4 w-4"/>{t("support")}
                            </a>
                            {terminal && (
                                <Link href="/rates" className="rounded-xl bg-[#171717] px-4 py-2 font-semibold text-white hover:bg-black">
                                    {t("newExchange")}
                                </Link>
                            )}
                        </div>
                    </aside>
                </div>
            </div>
        </main>
    );
}

function effectiveRateText(order: OrderView, locale: string): string {
    const give = Number(order.giveAmount);
    const get = Number(order.getAmount);
    if (!(give > 0) || !(get > 0)) return "—";
    // «1 USDT = 46,07 UAH»; разворачиваем только совсем мелкий курс: «1 USDT = 0,000016 BTC» читается плохо
    const forward = get / give;
    if (forward >= 0.01) return `1 ${order.giveLabel} = ${formatRate(forward, locale)} ${order.getLabel}`;
    return `1 ${order.getLabel} = ${formatRate(give / get, locale)} ${order.giveLabel}`;
}

function AmountCell({amount, label, icon}: { amount: string; label: string; icon: string | null }) {
    return (
        <span className="inline-flex items-center gap-2">
            {icon && <Image src={icon} alt="" width={20} height={20} className="h-5 w-5 rounded-full object-contain"/>}
            <span className="font-semibold">{amount} {label}</span>
        </span>
    );
}

function PayField({label, children}: { label: string; children: React.ReactNode }) {
    return (
        <div className="rounded-2xl border border-neutral-200 px-4 py-3">
            <div className="text-xs text-neutral-500">{label}</div>
            <div className="mt-1 flex items-center justify-between gap-3">{children}</div>
        </div>
    );
}
