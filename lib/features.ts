/**
 * Feature flags.
 *
 * CALCULATOR_ENABLED — калькулятор обмена на сайте (главная, /rates, города, направления).
 * Временно выключен: клиенты жаловались на неактуальный курс. Вместо калькулятора
 * показывается заглушка с кнопкой на менеджера (components/Rates/CalculatorStub.tsx).
 *
 * Чтобы вернуть калькулятор: выставить NEXT_PUBLIC_CALCULATOR_ENABLED="true" в env
 * и пересобрать проект (NEXT_PUBLIC_* подставляется на этапе build).
 */
export const CALCULATOR_ENABLED = process.env.NEXT_PUBLIC_CALCULATOR_ENABLED === "true";
