"use client";

import {useEffect, useState, useTransition} from "react";
import {useRouter} from "next/navigation";
import {Check, Copy, Loader2} from "lucide-react";
import {cancelOrderAction, markOrderPaidAction, type OrderActionResult} from "@/actions/order/order";

/** Кнопка копирования адреса/суммы. */
export function CopyButton({value, label, copiedLabel}: { value: string; label: string; copiedLabel: string }) {
    const [copied, setCopied] = useState(false);
    return (
        <button
            type="button"
            onClick={async () => {
                try {
                    await navigator.clipboard.writeText(value);
                    setCopied(true);
                    setTimeout(() => setCopied(false), 1800);
                } catch {
                    // Буфер обмена недоступен (нет HTTPS или запрет браузера): значение видно и выделяется вручную
                }
            }}
            className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-neutral-300 px-2.5 py-1.5 text-xs font-medium text-neutral-700 hover:border-[#7134C2] hover:text-[#7134C2] cursor-pointer"
            aria-label={label}
        >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-600"/> : <Copy className="h-3.5 w-3.5"/>}
            {copied ? copiedLabel : label}
        </button>
    );
}

function formatLeft(ms: number): string {
    const total = Math.max(0, Math.floor(ms / 1000));
    const h = Math.floor(total / 3600);
    const m = Math.floor((total % 3600) / 60);
    const s = total % 60;
    const mmss = `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
    // Срок больше часа (ORDER_TTL_MINUTES = 120): «1:59:59», а не «119:59»
    return h > 0 ? `${h}:${mmss}` : mmss;
}

/**
 * Обратный отсчёт до expiresAt. По нулю перезагружает данные страницы: сервер сам переведёт заявку в EXPIRED.
 * Кольцо показывает долю оставшегося времени от totalMinutes.
 */
export function Countdown({expiresAt, totalMinutes, label}: { expiresAt: string; totalMinutes: number; label: string }) {
    const router = useRouter();
    const end = new Date(expiresAt).getTime();
    const [now, setNow] = useState<number | null>(null);

    useEffect(() => {
        const tick = () => setNow(Date.now());
        const first = setTimeout(tick, 0);
        const id = setInterval(tick, 1000);
        return () => {
            clearTimeout(first);
            clearInterval(id);
        };
    }, []);

    // До первого тика (SSR и гидратация) рисуем полное кольцо без цифр, чтобы разметка совпала с сервером
    const left = now === null ? totalMinutes * 60_000 : end - now;
    const expired = now !== null && left <= 0;

    useEffect(() => {
        if (expired) router.refresh();
    }, [expired, router]);

    const share = Math.max(0, Math.min(1, left / (totalMinutes * 60_000)));
    const radius = 26;
    const circumference = 2 * Math.PI * radius;
    const color = share > 0.33 ? "#22c55e" : share > 0.1 ? "#f59e0b" : "#ef4444";

    return (
        <div className="flex items-center gap-3">
            <svg width="64" height="64" viewBox="0 0 64 64" role="img" aria-label={`${label} ${formatLeft(left)}`}>
                <circle cx="32" cy="32" r={radius} fill="none" stroke="#e5e5e5" strokeWidth="5"/>
                <circle
                    cx="32" cy="32" r={radius} fill="none" stroke={color} strokeWidth="5" strokeLinecap="round"
                    strokeDasharray={circumference} strokeDashoffset={circumference * (1 - share)}
                    transform="rotate(-90 32 32)"
                />
                <text x="32" y="36" textAnchor="middle" className={`fill-[#171717] font-bold tabular-nums ${left >= 3_600_000 ? "text-[10px]" : "text-[12px]"}`}>
                    {now === null ? (totalMinutes >= 60 ? "-:--:--" : "--:--") : formatLeft(left)}
                </text>
            </svg>
        </div>
    );
}

/** Пока заявка не закрыта, тихо обновляем данные: оператор меняет статус в CRM. */
export function OrderAutoRefresh({intervalMs = 15000}: { intervalMs?: number }) {
    const router = useRouter();
    useEffect(() => {
        const id = setInterval(() => {
            if (document.visibilityState === "visible") router.refresh();
        }, intervalMs);
        const onVisible = () => {
            if (document.visibilityState === "visible") router.refresh();
        };
        document.addEventListener("visibilitychange", onVisible);
        return () => {
            clearInterval(id);
            document.removeEventListener("visibilitychange", onVisible);
        };
    }, [intervalMs, router]);
    return null;
}

type ActionTexts = {
    txLabel: string;
    txPlaceholder: string;
    paidButton: string;
    paidHint: string;
    cancelButton: string;
    cancelConfirm: string;
    errors: Record<"NOT_FOUND" | "NOT_ALLOWED" | "EXPIRED" | "INVALID" | "INTERNAL" | "network", string>;
};

export function OrderActions({token, canMarkPaid, canCancel, texts}: {
    token: string;
    canMarkPaid: boolean;
    canCancel: boolean;
    texts: ActionTexts;
}) {
    const router = useRouter();
    const [txHash, setTxHash] = useState("");
    const [error, setError] = useState<string | null>(null);
    const [pending, startTransition] = useTransition();
    const [busy, setBusy] = useState<"paid" | "cancel" | null>(null);

    const run = (kind: "paid" | "cancel", action: () => Promise<OrderActionResult>) => {
        setError(null);
        setBusy(kind);
        startTransition(async () => {
            try {
                const result = await action();
                if (!result.ok) setError(texts.errors[result.code]);
                router.refresh();
            } catch {
                setError(texts.errors.network);
            } finally {
                setBusy(null);
            }
        });
    };

    if (!canMarkPaid && !canCancel) return null;

    return (
        <div className="space-y-3">
            {canMarkPaid && (
                <div className="space-y-2">
                    <label className="block text-sm font-medium text-[#171717]">
                        {texts.txLabel}
                        <input
                            value={txHash}
                            onChange={(e) => setTxHash(e.target.value)}
                            placeholder={texts.txPlaceholder}
                            spellCheck={false}
                            autoComplete="off"
                            className="mt-2 w-full rounded-xl border border-neutral-300 px-4 py-3 font-mono text-sm text-[#171717] outline-none focus:border-[#7134C2]"
                        />
                    </label>
                    <button
                        type="button"
                        disabled={pending}
                        onClick={() => run("paid", () => markOrderPaidAction(token, txHash))}
                        className="w-full rounded-xl bg-[#171717] py-4 font-getvoip text-lg font-bold uppercase text-[#F0F0F0] hover:bg-black disabled:opacity-60 cursor-pointer"
                    >
                        {busy === "paid" ? <Loader2 className="mx-auto h-5 w-5 animate-spin"/> : texts.paidButton}
                    </button>
                    <p className="text-xs text-neutral-500">{texts.paidHint}</p>
                </div>
            )}
            {error && <p role="alert" className="text-sm font-medium text-red-600">{error}</p>}
            {canCancel && (
                <button
                    type="button"
                    disabled={pending}
                    onClick={() => {
                        if (window.confirm(texts.cancelConfirm)) run("cancel", () => cancelOrderAction(token));
                    }}
                    className="w-full rounded-xl border border-red-200 py-3 text-sm font-semibold text-red-600 hover:bg-red-50 disabled:opacity-60 cursor-pointer"
                >
                    {busy === "cancel" ? <Loader2 className="mx-auto h-4 w-4 animate-spin"/> : texts.cancelButton}
                </button>
            )}
        </div>
    );
}
