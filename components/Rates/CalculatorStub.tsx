"use client";
import React from "react";
import { useLocale } from "next-intl";
import { ChevronDown } from "lucide-react";

const MANAGER_URL = "https://t.me/lama_cash_manager";

const TEXTS = {
    uk: {
        give: "Ви віддаєте",
        get: "Ви отримуєте",
        location: "Локація",
        title: "Актуальний курс — у менеджера",
        desc: "Вибачте, калькулятор тимчасово не працює через технічні неполадки. Напишіть у Telegram — менеджер назве точний курс.",
        button: "Дізнатися курс",
        submit: "НАДІСЛАТИ ЗАЯВКУ",
    },
    ru: {
        give: "Вы отдаёте",
        get: "Вы получаете",
        location: "Локация",
        title: "Актуальный курс — у менеджера",
        desc: "Извините, калькулятор временно не работает из-за технических неполадок. Напишите в Telegram — менеджер назовёт точный курс.",
        button: "Узнать курс",
        submit: "ОТПРАВИТЬ ЗАЯВКУ",
    },
    en: {
        give: "You give",
        get: "You get",
        location: "Location",
        title: "Get the current rate from our manager",
        desc: "Sorry, the calculator is temporarily unavailable due to technical issues. Message us on Telegram and our manager will give you the exact rate.",
        button: "Get the rate",
        submit: "SEND REQUEST",
    },
} as const;

function TelegramIcon({ className = "" }: { className?: string }) {
    return (
        <svg viewBox="0 0 20 17" fill="none" xmlns="http://www.w3.org/2000/svg" className={className} aria-hidden="true">
            <path
                d="M18.3039 0.145931C15.6653 1.23889 4.35212 5.92491 1.22617 7.20206C-0.870219 8.02006 0.356958 8.78703 0.356958 8.78703C0.356958 8.78703 2.14659 9.40088 3.68051 9.86074C5.21462 10.3211 6.03245 9.8097 6.03245 9.8097L13.2417 4.95221C15.7985 3.21378 15.185 4.64564 14.5711 5.25914C13.2417 6.58856 11.0429 8.68477 9.20255 10.3722C8.38437 11.0881 8.79355 11.7016 9.15151 12.0083C10.4806 13.1334 14.1114 15.4342 14.3156 15.5878C15.3955 16.3525 17.5203 17.4532 17.8435 15.1274L19.1217 7.09999C19.531 4.3901 19.94 1.88489 19.9909 1.16896C20.1445 -0.569819 18.3039 0.145931 18.3039 0.145931Z"
                fill="currentColor"
            />
        </svg>
    );
}

/** Static, non-interactive silhouette of the calculator form (no real rates). */
function SkeletonRow({ label, ticker }: { label: string; ticker: string }) {
    return (
        <div>
            <div className="text-sm text-[#171717] mb-2 font-medium">{label}</div>
            <div className="flex items-center gap-4">
                <div className="bg-linear-to-b from-[#B088F4] to-[#E3E3E3] px-3 py-4 rounded-[10px] flex items-center gap-3 shrink-0">
                    <span className="font-bold text-lg">{ticker}</span>
                    <ChevronDown width={18} height={18} />
                </div>
                <div className="flex-1 h-15 border border-gray-300 rounded-xl flex items-center justify-end px-4 font-bold text-xl tracking-widest text-gray-400">
                    •••••
                </div>
            </div>
        </div>
    );
}

export interface CalculatorStubProps {
    className?: string;
    giveTicker?: string;
    getTicker?: string;
}

export default function CalculatorStub({ className = "", giveTicker = "USDT", getTicker = "USD" }: CalculatorStubProps) {
    const locale = useLocale();
    const t = TEXTS[locale as keyof typeof TEXTS] ?? TEXTS.uk;

    return (
        <div className={`relative overflow-hidden bg-white/95 backdrop-blur-xl font-rubik p-6 md:p-8 rounded-[1.75rem] border border-white/25 shadow-2xl shadow-black/30 w-full text-[#171717] ${className}`}>
            {/* Blurred calculator silhouette — keeps the block's size, shows no real numbers */}
            <div aria-hidden="true" inert className="space-y-6 blur-[3px] select-none pointer-events-none opacity-70">
                <SkeletonRow label={t.give} ticker={giveTicker.toUpperCase()} />
                <SkeletonRow label={t.get} ticker={getTicker.toUpperCase()} />
                <div>
                    <div className="text-sm mb-2 font-medium">{t.location}</div>
                    <div className="h-15 border border-gray-300 rounded-xl flex items-center justify-between px-4 font-semibold text-gray-400">
                        <span className="tracking-widest">••••••, •••••</span>
                        <span>▼</span>
                    </div>
                </div>
                <div className="grid gap-4 sm:grid-cols-2">
                    <div className="h-12 border border-gray-300 rounded-xl sm:col-span-2" />
                    <div className="h-12 border border-gray-300 rounded-xl" />
                    <div className="h-12 border border-gray-300 rounded-xl" />
                </div>
                <div className="w-full py-4 rounded-xl bg-[#171717] text-[#F0F0F0] font-getvoip font-bold text-lg text-center">
                    {t.submit}
                </div>
            </div>

            {/* Overlay */}
            <div className="absolute inset-0 bg-white/40 flex items-center justify-center p-5">
                <div className="w-full max-w-sm bg-white rounded-2xl shadow-xl shadow-black/15 border border-black/5 p-6 flex flex-col items-center text-center gap-3">
                    <div className="size-14 rounded-full bg-[rgba(65,180,242,0.12)] flex items-center justify-center">
                        <TelegramIcon className="w-7 h-6 text-[rgba(65,180,242,1)]" />
                    </div>
                    <h2 className="text-xl md:text-2xl font-bold leading-tight">{t.title}</h2>
                    <p className="text-sm text-gray-600">{t.desc}</p>
                    <a
                        href={MANAGER_URL}
                        target="_blank"
                        rel="noopener"
                        data-event="click_tg_calculator_stub"
                        className="mt-1 w-full py-3.5 rounded-xl bg-[rgba(65,180,242,1)] hover:bg-[rgba(45,160,225,1)] text-white font-bold uppercase text-base transition-colors flex items-center justify-center gap-2"
                    >
                        <TelegramIcon className="w-5 h-4" />
                        {t.button}
                    </a>
                </div>
            </div>
        </div>
    );
}
