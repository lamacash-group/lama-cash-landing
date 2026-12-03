"use client";

import type {MouseEvent, ReactNode} from "react";
import {dispatchCalculatorPreset, type CalculatorPresetDetail} from "@/lib/rates/calculator-preset-event";

type Props = {
    /** id блока калькулятора, к которому прокручиваем. */
    targetId: string;
    /** Пара для подстановки. Нет пары (валюты нет в калькуляторе): только прокрутка. */
    preset?: CalculatorPresetDetail & { give: string; get: string };
    className?: string;
    children: ReactNode;
};

/**
 * Карточка популярной пары на странице города: по клику подставляет валюты в калькулятор
 * (событие, без перезагрузки и без потери введённых контактов) и плавно прокручивает к нему.
 * href с ?from=&to= остаётся рабочей ссылкой без JS и даёт адрес, которым можно поделиться.
 */
export function CityPairLink({targetId, preset, className, children}: Props) {
    const scrollToCalculator = () => {
        document.getElementById(targetId)?.scrollIntoView({behavior: "smooth", block: "start"});
    };

    if (!preset) {
        return (
            <button type="button" onClick={scrollToCalculator} className={`text-left ${className ?? ""}`}>
                {children}
            </button>
        );
    }

    const query = `?from=${encodeURIComponent(preset.give)}&to=${encodeURIComponent(preset.get)}`;

    const handleClick = (e: MouseEvent<HTMLAnchorElement>) => {
        // Ctrl/Cmd/Shift-клик и средняя кнопка: пусть браузер откроет ссылку как обычно
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
        e.preventDefault();
        dispatchCalculatorPreset(preset);
        window.history.replaceState(window.history.state, "", `${window.location.pathname}${query}`);
        scrollToCalculator();
    };

    return (
        <a href={query} onClick={handleClick} className={className}>
            {children}
        </a>
    );
}
