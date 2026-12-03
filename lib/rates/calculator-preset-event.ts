/**
 * Подстановка валют в калькулятор с другого места страницы (например, блок популярных пар на /city/[slug]).
 * Любой клиентский компонент шлёт событие, Calculator его слушает и меняет выбранные валюты/город.
 * Без калькулятора на странице событие просто никто не ловит.
 */
export const CALCULATOR_PRESET_EVENT = "lama:calculator-preset";

export type CalculatorPresetDetail = {
    /** Код валюты «отдаю»: exchangeCode (USDTTRC20, CASHUSD) или тикер (USDT, USD). */
    give?: string;
    /** Код валюты «получаю». */
    get?: string;
    /** id локации калькулятора. */
    locationId?: string;
};

export function dispatchCalculatorPreset(detail: CalculatorPresetDetail): void {
    window.dispatchEvent(new CustomEvent<CalculatorPresetDetail>(CALCULATOR_PRESET_EVENT, {detail}));
}
