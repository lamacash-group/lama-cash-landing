"use client";
import React, {useState, useEffect, useCallback, useEffectEvent} from "react";
import {currencies as fallbackCurrencies, locations as fallbackLocations} from "@/lib/data/calculator-mocks";
import {CurrencySelector} from "@/components/Rates/CurrencySelector";
import {LocationSelector} from "@/components/Rates/LocationSelector";
import {ChevronDown, CheckCircle2, Loader2, ShieldAlert} from "lucide-react";
import type {CalculatorConfig, CalculatorCurrencyData, CalculatorLocationData} from "@/lib/rates/calculator-types";
import {calculateExchangeWithFee} from "@/lib/rates/fee-calculator";
import {convertAmountKeepingUsd, currencyLabel, findCurrencyByCode, rateKeyOf} from "@/lib/rates/currency-codes";
import {checkAmountLimits, effectiveRate, resolvePairLimits, roundLimit} from "@/lib/rates/limits";
import {localizedCityName, localizedCountryName, normalizeLocationText} from "@/lib/rates/location-names";
import {Link, useRouter} from "@/app/i18n/navigation";
import {useLocale} from "next-intl";
import {chainOf, type AssetCategory} from "@/lib/requests/order-flow";
import {validatePayoutDetails, type PayoutErrorCode, type PayoutField} from "@/lib/requests/payout-details";
import {PayoutFields, type PayoutValues} from "@/components/Rates/PayoutFields";
import {OrderReviewDialog, type ReviewData} from "@/components/Rates/OrderReviewDialog";
import {CALCULATOR_PRESET_EVENT, type CalculatorPresetDetail} from "@/lib/rates/calculator-preset-event";
import { CALCULATOR_ENABLED } from "@/lib/features";
import CalculatorStub from "@/components/Rates/CalculatorStub";

const EMPTY_PAYOUT: PayoutValues = {walletAddress: "", walletMemo: "", recipientAccount: "", recipientName: "", comment: ""};

const DEFAULT_RATES: Record<string, number> = {
    USD: 1,
    EUR: 1.08,
    UAH: 1 / 47.5,
    USDT: 1,
    BTC: 95000,
    ETH: 2700,
    TRX: 0.25,
    WISE: 1,
    REVOLUT: 1,
    PAYPAL: 1,
    PAYONEER: 1,
};

export interface CalculatorProps {
    initialGiveTicker?: string;
    initialGetTicker?: string;
    initialCityName?: string;
    initialCitySlug?: string;
    /** id города из конфига (приходит из GET-параметров /rates). Приоритетнее initialCityName. */
    initialLocationId?: string;
    initialAmount?: string;
    variant?: "page" | "card";
    className?: string;
    sourcePage?: "rates" | "exchange" | "city" | "home";
    calculatorConfig?: CalculatorConfig;
}

function findCurrency(ticker: string | undefined, currencies: CalculatorCurrencyData[]): CalculatorCurrencyData | undefined {
    if (!ticker) return undefined;
    const byCode = findCurrencyByCode(ticker, currencies);
    if (byCode) return byCode;
    // "USDTTRC20" содержит и "USD", и "USDT": берём самое длинное совпадение
    const clean = ticker.toUpperCase().trim();
    return currencies
        .filter((c) => clean.includes(rateKeyOf(c)))
        .sort((a, b) => rateKeyOf(b).length - rateKeyOf(a).length)[0];
}

function formatLimit(value: number): string {
    return value.toLocaleString("en-US", {maximumFractionDigits: 8}).replace(/,/g, " ");
}

function findLocation(cityName: string | undefined, locations: CalculatorLocationData[]): CalculatorLocationData | undefined {
    if (!cityName) return undefined;
    const clean = normalizeLocationText(cityName);
    // Страница города может передать название на любом языке: «Киев», «Kyiv», «Київ»
    const names = (l: CalculatorLocationData) =>
        [l.city, l.cityRu, l.cityEn].filter((n): n is string => Boolean(n)).map(normalizeLocationText);
    return locations.find((l) => names(l).includes(clean))
        ?? locations.find((l) => names(l).some((name) => clean.includes(name) || name.includes(clean)));
}

const uiTexts = {
    uk: {
        giveLabel: "Ви віддаєте",
        getLabel: "Ви отримуєте",
        locationLabel: "Локація",
        telegramLabel: "Telegram",
        telegramPlaceholder: "@username",
        phoneLabel: "Телефон",
        phonePlaceholder: "380931234567",
        emailLabel: "Email",
        emailPlaceholder: "name@example.com",
        submitBtn: "НАДІСЛАТИ ЗАЯВКУ",
        reviewBtn: "ПЕРЕВІРИТИ ЗАЯВКУ",
        submitting: "Надсилаємо…",
        successTitle: "Заявку надіслано",
        successDesc: "Номер заявки: {id}. Менеджер зв’яжеться з вами у Telegram.",
        newRequestBtn: "Створити ще одну заявку",
        amlBannerTitle: "Попередня перевірка коштів",
        amlBannerDesc: "При прийомі криптовалюти здійснюється обов'язкова автоматична перевірка транзакцій згідно з нашою",
        amlPolicyLink: "Політикою KYC/AML",
        amlOption1: "Підтверджую, що попередня AML-перевірка пройдена, в чистоті коштів упевнений(а).",
        amlOption2: "Попередня AML-перевірка не пройдена. Розумію, що при високому Risk Score обмін може бути призупинено до проходження мною KYC.",
        termsConsentPre: "Я ознайомлений(а) та погоджуюсь з",
        termsLink: "Правилами сервісу",
        andText: "та",
        termsConsentPost: "",
        attention: "Увага:",
        errors: {
            telegram: "Вкажіть коректний Telegram username (наприклад, @username).",
            phone: "Телефон має містити лише цифри (від 6 до 15 цифр).",
            amount: "Вкажіть суму обміну більше нуля.",
            amlOption: "Оберіть один із варіантів попередньої AML-перевірки.",
            terms: "Необхідно підтвердити згоду з Правилами сервісу та Політикою KYC/AML.",
            network: "Помилка з’єднання. Перевірте інтернет і спробуйте ще раз.",
            belowMin: "Мінімальна сума обміну: {limit}.",
            aboveMax: "Максимальна сума обміну: {limit}.",
            unavailable: "Напрямок тимчасово недоступний: недостатньо резерву.",
            quoteChanged: "Комісія або курс оновилися. Перевірте нову суму та надішліть заявку ще раз.",
            ratesUnavailable: "Курс тимчасово недоступний. Спробуйте за хвилину або напишіть нам у Telegram.",
            currencyUnavailable: "Цей напрямок обміну зараз недоступний. Оновіть сторінку та оберіть валюти заново.",
            locationInvalid: "Оберіть місто зі списку та надішліть заявку ще раз.",
            validation: "Перевірте заповнення форми.",
            submitFailed: "Не вдалося надіслати заявку. Спробуйте ще раз або напишіть нам у Telegram.",
        },
        limitMin: "Мін.",
        limitMax: "Макс.",
        reserve: "Резерв"
    },
    ru: {
        giveLabel: "Вы отдаете",
        getLabel: "Вы получаете",
        locationLabel: "Локация",
        telegramLabel: "Telegram",
        telegramPlaceholder: "@username",
        phoneLabel: "Телефон",
        phonePlaceholder: "380931234567",
        emailLabel: "Email",
        emailPlaceholder: "name@example.com",
        submitBtn: "ОТПРАВИТЬ ЗАЯВКУ",
        reviewBtn: "ПРОВЕРИТЬ ЗАЯВКУ",
        submitting: "Отправляем…",
        successTitle: "Заявка отправлена",
        successDesc: "Номер заявки: {id}. Менеджер свяжется с вами в Telegram.",
        newRequestBtn: "Создать ещё одну заявку",
        amlBannerTitle: "Предварительная проверка средств",
        amlBannerDesc: "При приеме криптовалюты проводится обязательная автоматическая проверка транзакций согласно нашей",
        amlPolicyLink: "Политике KYC/AML",
        amlOption1: "Подтверждаю, что предварительная AML-проверка пройдена, в чистоте средств уверен(а).",
        amlOption2: "Предварительная AML-проверка не пройдена. Понимаю, что при высоком Risk Score обмен может быть приостановлен до прохождения мной KYC.",
        termsConsentPre: "Я ознакомлен(а) и согласен(на) с",
        termsLink: "Правилами сервиса",
        andText: "и",
        termsConsentPost: "",
        attention: "Внимание:",
        errors: {
            telegram: "Укажите корректный Telegram username (например, @username).",
            phone: "Телефон должен содержать только цифры (от 6 до 15 цифр).",
            amount: "Укажите сумму обмена больше нуля.",
            amlOption: "Выберите один из вариантов предварительной AML-проверки.",
            terms: "Необходимо подтвердить согласие с Правилами сервиса и Политикой KYC/AML.",
            network: "Ошибка соединения. Проверьте интернет и попробуйте снова.",
            belowMin: "Минимальная сумма обмена: {limit}.",
            aboveMax: "Максимальная сумма обмена: {limit}.",
            unavailable: "Направление временно недоступно: недостаточно резерва.",
            quoteChanged: "Комиссия или курс обновились. Проверьте новую сумму и отправьте заявку ещё раз.",
            ratesUnavailable: "Курс временно недоступен. Попробуйте через минуту или напишите нам в Telegram.",
            currencyUnavailable: "Это направление обмена сейчас недоступно. Обновите страницу и выберите валюты заново.",
            locationInvalid: "Выберите город из списка и отправьте заявку ещё раз.",
            validation: "Проверьте заполнение формы.",
            submitFailed: "Не удалось отправить заявку. Попробуйте ещё раз или напишите нам в Telegram.",
        },
        limitMin: "Мин.",
        limitMax: "Макс.",
        reserve: "Резерв"
    },
    en: {
        giveLabel: "You give",
        getLabel: "You receive",
        locationLabel: "Location",
        telegramLabel: "Telegram",
        telegramPlaceholder: "@username",
        phoneLabel: "Phone",
        phonePlaceholder: "380931234567)",
        emailLabel: "Email",
        emailPlaceholder: "name@example.com",
        submitBtn: "SUBMIT REQUEST",
        reviewBtn: "REVIEW REQUEST",
        submitting: "Submitting…",
        successTitle: "Request Submitted",
        successDesc: "Order ID: {id}. Our manager will contact you on Telegram.",
        newRequestBtn: "Submit another request",
        amlBannerTitle: "Preliminary Funds Verification",
        amlBannerDesc: "All inbound cryptocurrency transfers are subject to mandatory automated screening in accordance with our",
        amlPolicyLink: "KYC/AML Policy",
        amlOption1: "I confirm that a preliminary AML check has been completed and I am confident in the legitimate origin of the funds.",
        amlOption2: "Preliminary AML check has not been completed. I understand that if the transaction exhibits a high Risk Score, the exchange may be suspended pending KYC verification.",
        termsConsentPre: "I have read and agree to the",
        termsLink: "Terms of Service",
        andText: "and",
        termsConsentPost: "",
        attention: "Notice:",
        errors: {
            telegram: "Please provide a valid Telegram username (e.g. @username).",
            phone: "Phone number must contain digits only (6 to 15 digits).",
            amount: "Please enter an exchange amount greater than zero.",
            amlOption: "Please select one of the preliminary AML options.",
            terms: "You must agree to the Terms of Service and KYC/AML Policy.",
            network: "Connection error. Please check your network and try again.",
            belowMin: "Minimum exchange amount: {limit}.",
            aboveMax: "Maximum exchange amount: {limit}.",
            unavailable: "This direction is temporarily unavailable: insufficient reserve.",
            quoteChanged: "The fee or rate has been updated. Please check the new amount and submit again.",
            ratesUnavailable: "The rate is temporarily unavailable. Please try again in a minute or message us on Telegram.",
            currencyUnavailable: "This exchange direction is currently unavailable. Please refresh the page and select the currencies again.",
            locationInvalid: "Please select a city from the list and submit again.",
            validation: "Please check the form fields.",
            submitFailed: "Could not submit the request. Please try again or message us on Telegram.",
        },
        limitMin: "Min",
        limitMax: "Max",
        reserve: "Reserve"
    }
};


export default function Calculator(props: CalculatorProps = {}) {
    if (!CALCULATOR_ENABLED) {
        return <CalculatorStub className={props.className} giveTicker={props.initialGiveTicker} getTicker={props.initialGetTicker} />;
    }
    return <CalculatorWidget {...props} />;
}

function CalculatorWidget({
                                       initialGiveTicker,
                                       initialGetTicker,
                                       initialCityName,
                                       initialLocationId,
                                       initialAmount = "1000",
                                       className = "",
                                       calculatorConfig,
                                   }: CalculatorProps = {}) {
    const locale = useLocale() as "uk" | "ru" | "en";
    const t = uiTexts[locale] || uiTexts.uk;
    const router = useRouter();

    const [currentConfig, setCurrentConfig] = useState<CalculatorConfig | undefined>(calculatorConfig);
    const [warningNotice, setWarningNotice] = useState<string | null>(null);
    const [serverQuote, setServerQuote] = useState<{ key: string; getAmount: number; feePercent: number } | null>(null);

    const availableCurrencies: CalculatorCurrencyData[] = currentConfig?.currencies ?? fallbackCurrencies;
    const availableLocations: CalculatorLocationData[] = currentConfig?.locations ?? fallbackLocations.map((location) => ({...location}));
    const defaultGive = findCurrency(initialGiveTicker, availableCurrencies)
        || findCurrency("USDTTRC20", availableCurrencies)
        || availableCurrencies[0];
    const defaultGet = findCurrency(initialGetTicker, availableCurrencies)
        || availableCurrencies.find((c) => c.ticker !== defaultGive?.ticker && c.assetCategory === "CASH")
        || availableCurrencies.find((c) => c.ticker !== defaultGive?.ticker)
        || availableCurrencies[0];
    const defaultLoc = (initialLocationId ? availableLocations.find((l) => l.id === initialLocationId) : undefined)
        || findLocation(initialCityName, availableLocations)
        || availableLocations[0]
        || {...fallbackLocations[0]};

    const [giveCurrency, setGiveCurrency] = useState<CalculatorCurrencyData>(defaultGive);
    const [getCurrency, setGetCurrency] = useState<CalculatorCurrencyData>(defaultGet);
    const [location, setLocation] = useState<CalculatorLocationData>(defaultLoc);

    const [giveAmount, setGiveAmount] = useState<string>(initialAmount);
    const [rates, setRates] = useState<Record<string, number>>(DEFAULT_RATES);
    const [telegram, setTelegram] = useState("");
    const [phone, setPhone] = useState("");
    const [email, setEmail] = useState("");

    // Новые поля для Obmify: предварительный AML-выбор и согласие
    const [amlOption, setAmlOption] = useState<"passed" | "not_passed" | "">("");
    const [termsAccepted, setTermsAccepted] = useState(false);

    // Реквизиты получения: набор полей зависит от категории валюты «получаю»
    const [payout, setPayout] = useState<PayoutValues>(EMPTY_PAYOUT);
    const [payoutErrors, setPayoutErrors] = useState<Partial<Record<PayoutField, PayoutErrorCode>>>({});

    const [contactError, setContactError] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [createdRequestId, setCreatedRequestId] = useState<string | null>(null);
    // Шаг 2: модалка проверки. Заявка создаётся только по «Подтвердить».
    // Ключ идемпотентности и котировка фиксируются при открытии проверки: повтор после сетевой ошибки
    // не создаст вторую заявку, а сервер сверит ровно ту сумму, которую клиент видел в окне проверки.
    const [review, setReview] = useState<(ReviewData & {idempotencyKey: string; expectedGetAmount: number; expectedFeePercent: number}) | null>(null);
    const [reviewOpen, setReviewOpen] = useState(false);
    const [reviewError, setReviewError] = useState<string | null>(null);

    const [isGiveSelectorOpen, setIsGiveSelectorOpen] = useState(false);
    const [isGetSelectorOpen, setIsGetSelectorOpen] = useState(false);
    const [isLocationSelectorOpen, setIsLocationSelectorOpen] = useState(false);

    const [activeSelector, setActiveSelector] = useState<'give' | 'get' | null>(null);

    // Тихое обновление курсов и конфига без потери пользовательского ввода
    const syncFreshConfig = useCallback(async () => {
        try {
            const res = await fetch("/api/calculator-config", {cache: "no-store"});
            if (!res.ok) return;
            const data = await res.json();
            if (data?.rates) {
                setRates(data.rates);
            }
            if (data?.config) {
                setCurrentConfig(data.config);
                if (Array.isArray(data.config.currencies)) {
                    setGiveCurrency((prev) => {
                        const fresh = data.config.currencies.find((c: CalculatorCurrencyData) => c.ticker === prev.ticker);
                        return fresh ? {...prev, ...fresh} : prev;
                    });
                    setGetCurrency((prev) => {
                        const fresh = data.config.currencies.find((c: CalculatorCurrencyData) => c.ticker === prev.ticker);
                        return fresh ? {...prev, ...fresh} : prev;
                    });
                }
            }
        } catch {
            // Тихий пропуск сетевых сбоев фонового опроса
        }
    }, []);

    useEffect(() => {
        // Сразу после монтирования: до этого в state лежат захардкоженные DEFAULT_RATES
        // (ETH=2700 и т.п.), и первая заявка гарантированно ловила QUOTE_CHANGED.
        const initialSync = setTimeout(syncFreshConfig, 0);

        // Опрос каждые 25 секунд
        const interval = setInterval(syncFreshConfig, 25000);

        // Обновление при возврате на вкладку
        const handleVisibilityChange = () => {
            if (document.visibilityState === "visible") {
                syncFreshConfig();
            }
        };

        const handleWindowFocus = () => {
            syncFreshConfig();
        };

        document.addEventListener("visibilitychange", handleVisibilityChange);
        window.addEventListener("focus", handleWindowFocus);

        return () => {
            clearTimeout(initialSync);
            clearInterval(interval);
            document.removeEventListener("visibilitychange", handleVisibilityChange);
            window.removeEventListener("focus", handleWindowFocus);
        };
    }, [syncFreshConfig]);

    // Подстановка пары извне (блок популярных пар на странице города): см. lib/rates/calculator-preset-event.ts
    const applyPreset = useEffectEvent((detail: CalculatorPresetDetail) => {
        const nextGive = findCurrencyByCode(detail.give, availableCurrencies);
        const nextGet = findCurrencyByCode(detail.get, availableCurrencies);

        if (nextGive && nextGive.ticker !== giveCurrency.ticker) {
            // Сохраняем стоимость суммы в USD: 1000 USDT → BTC даст ~0.018 BTC, а не 1000 BTC
            const converted = convertAmountKeepingUsd(
                parseFloat(giveAmount.replace(/\s/g, "").replace(",", ".")),
                rates[rateKeyOf(giveCurrency)],
                rates[rateKeyOf(nextGive)],
            );
            if (converted) setGiveAmount(converted);
            setGiveCurrency(nextGive);
        }
        if (nextGet && nextGet.ticker !== (nextGive ?? giveCurrency).ticker) {
            setGetCurrency(nextGet);
        }
        const nextLocation = detail.locationId
            ? availableLocations.find((l) => l.id === detail.locationId)
            : undefined;
        if (nextLocation) setLocation(nextLocation);
    });

    useEffect(() => {
        const handler = (e: Event) => applyPreset((e as CustomEvent<CalculatorPresetDetail>).detail ?? {});
        window.addEventListener(CALCULATOR_PRESET_EVENT, handler);
        return () => window.removeEventListener(CALCULATOR_PRESET_EVENT, handler);
    }, []);

    const giveRateKey = rateKeyOf(giveCurrency);
    const getRateKey = rateKeyOf(getCurrency);
    const giveCategory: AssetCategory = giveCurrency.assetCategory ?? "CRYPTO";
    const getCategory: AssetCategory = getCurrency.assetCategory ?? "CRYPTO";
    const getChain = getCategory === "CRYPTO" ? chainOf(getCurrency) : null;
    const giveChain = giveCategory === "CRYPTO" ? chainOf(giveCurrency) : null;

    const calculateExchange = useCallback((amount: number, giveTicker: string, getTicker: string) => {
        const currentRates = rates || DEFAULT_RATES;
        const giveRateInUsd = currentRates[giveRateKey] || 1;
        const getRateInUsd = currentRates[getRateKey] || 1;

        const feeResult = calculateExchangeWithFee({
            amount,
            giveCurrencyId: giveTicker,
            getCurrencyId: getTicker,
            giveRateInUsd,
            getRateInUsd,
            countryId: location.countryId,
            cityId: location.id,
            rules: currentConfig?.rules ?? [],
            baseCategories: currentConfig?.baseCategories,
            giveAssetCategory: giveCurrency.assetCategory,
            getAssetCategory: getCurrency.assetCategory,
        });

        return {
            amountStr: feeResult.getAmount >= 100 ? feeResult.getAmount.toFixed(2) : feeResult.getAmount.toFixed(4),
            feePercent: feeResult.feePercent,
            amountNum: feeResult.getAmount,
            rate: effectiveRate(feeResult.rateValue, feeResult.feePercent),
        };
    }, [currentConfig?.baseCategories, currentConfig?.rules, getCurrency.assetCategory, getRateKey, giveCurrency.assetCategory, giveRateKey, location.countryId, location.id, rates]);

    const parsedGiveAmount = parseFloat(giveAmount.replace(/\s/g, "").replace(",", "."));
    const quoteKey = `${parsedGiveAmount}|${giveCurrency.ticker}|${getCurrency.ticker}|${location.id}`;

    const exchangeResult = (() => {
        if (isNaN(parsedGiveAmount) || parsedGiveAmount <= 0) return {amountStr: "0", feePercent: 0, amountNum: 0};
        // Сервер — источник истины: после QUOTE_CHANGED показываем и отправляем его котировку,
        // пока пользователь не поменяет сумму, валюты или локацию.
        if (serverQuote && serverQuote.key === quoteKey) {
            return {
                amountStr: serverQuote.getAmount >= 100 ? serverQuote.getAmount.toFixed(2) : serverQuote.getAmount.toFixed(4),
                feePercent: serverQuote.feePercent,
                amountNum: serverQuote.getAmount,
            };
        }
        return calculateExchange(parsedGiveAmount, giveCurrency.ticker, getCurrency.ticker);
    })();

    const getAmount = exchangeResult.amountStr;

    // Лимиты направления в валюте «отдаю»: та же функция, что и на сервере (lib/rates/limits.ts)
    const pairLimits = resolvePairLimits(
        giveCurrency,
        getCurrency,
        calculateExchange(1, giveCurrency.ticker, getCurrency.ticker).rate,
    );
    const shownMin = pairLimits.minGive !== null ? roundLimit(pairLimits.minGive, "up") : null;
    const shownMax = pairLimits.maxGive !== null ? roundLimit(pairLimits.maxGive, "down") : null;
    const giveLabel = currencyLabel(giveCurrency);
    const limitViolation = !isNaN(parsedGiveAmount) && parsedGiveAmount > 0
        ? checkAmountLimits(parsedGiveAmount, pairLimits)
        : null;
    const limitError = !limitViolation
        ? ""
        : limitViolation.code === "BELOW_MIN"
            ? t.errors.belowMin.replace("{limit}", `${formatLimit(shownMin ?? limitViolation.limit)} ${giveLabel}`)
            : limitViolation.code === "ABOVE_MAX"
                ? t.errors.aboveMax.replace("{limit}", `${formatLimit(shownMax ?? limitViolation.limit)} ${giveLabel}`)
                : t.errors.unavailable;

    // Строгий ввод только цифр в поле телефона
    const handlePhoneChange = (e: React.ChangeEvent<HTMLInputElement>) => {
        const digitsOnly = e.target.value.replace(/\D/g, "");
        setPhone(digitsOnly);
    };

    const handleExchange = (e: React.FormEvent) => {
        e.preventDefault();
        setContactError("");

        const amount = Number(giveAmount.replace(/\s/g, "").replace(",", "."));
        if (!Number.isFinite(amount) || amount <= 0) {
            setContactError(t.errors.amount);
            return;
        }

        if (limitError) {
            setContactError(limitError);
            return;
        }

        // Та же проверка реквизитов, что и на сервере (lib/requests/payout-details.ts)
        const payoutCheck = validatePayoutDetails(getCategory, getChain, payout);
        if (!payoutCheck.ok) {
            setPayoutErrors(payoutCheck.errors);
            return;
        }
        setPayoutErrors({});

        const normalizedTelegram = telegram.trim().replace(/^@+/, "");
        if (!/^[A-Za-z0-9_]{3,32}$/.test(normalizedTelegram)) {
            setContactError(t.errors.telegram);
            return;
        }

        const cleanPhone = phone.trim();
        if (cleanPhone && !/^\d{6,15}$/.test(cleanPhone)) {
            setContactError(t.errors.phone);
            return;
        }

        if (!amlOption) {
            setContactError(t.errors.amlOption);
            return;
        }

        if (!termsAccepted) {
            setContactError(t.errors.terms);
            return;
        }

        const rateNum = calculateExchange(1, giveCurrency.ticker, getCurrency.ticker).rate;
        setReview({
            giveAmount: String(amount),
            giveLabel,
            getAmount,
            getLabel: currencyLabel(getCurrency),
            rate: `1 ${giveLabel} = ${formatLimit(Number(rateNum.toPrecision(6)))} ${currencyLabel(getCurrency)}`,
            giveCategory,
            getCategory,
            giveChain,
            city: `${localizedCityName(location, locale)}, ${localizedCountryName(location, locale)}`,
            telegram: normalizedTelegram,
            phone: cleanPhone,
            email: email.trim(),
            payout,
            idempotencyKey: crypto.randomUUID(),
            expectedGetAmount: exchangeResult.amountNum,
            expectedFeePercent: exchangeResult.feePercent,
        });
        setReviewError(null);
        setReviewOpen(true);
    };

    /** Текст ошибки API на языке страницы: сервер отдаёт код, его message (по-русски) — только для логов и отладки. */
    const apiErrorText = (result: {error?: {code?: string; reason?: string}; limits?: {min?: number | null; max?: number | null}} | null): string => {
        const code = result?.error?.code;
        if (code === "AMOUNT_OUT_OF_LIMITS") {
            const {reason} = result?.error ?? {};
            const min = result?.limits?.min;
            const max = result?.limits?.max;
            if (reason === "BELOW_MIN" && typeof min === "number") return t.errors.belowMin.replace("{limit}", `${formatLimit(min)} ${giveLabel}`);
            if (reason === "ABOVE_MAX" && typeof max === "number") return t.errors.aboveMax.replace("{limit}", `${formatLimit(max)} ${giveLabel}`);
            return t.errors.unavailable;
        }
        if (code === "RATES_UNAVAILABLE") return t.errors.ratesUnavailable;
        if (code === "CURRENCY_UNAVAILABLE") return t.errors.currencyUnavailable;
        if (code === "LOCATION_INVALID") return t.errors.locationInvalid;
        if (code === "VALIDATION_ERROR") return t.errors.validation;
        return t.errors.submitFailed;
    };

    const submitRequest = async () => {
        if (!review) return;
        setIsSubmitting(true);
        setWarningNotice(null);
        setReviewError(null);

        try {
            const response = await fetch("/api/exchange-requests", {
                method: "POST",
                headers: {"content-type": "application/json"},
                body: JSON.stringify({
                    giveAmount: review.giveAmount,
                    giveCurrency: giveCurrency.ticker,
                    getCurrency: getCurrency.ticker,
                    location: {
                        country: location.country,
                        city: location.city,
                        countryId: location.countryId,
                        cityId: location.id
                    },
                    telegram: review.telegram,
                    phone: review.phone,
                    email: review.email,
                    walletAddress: review.payout.walletAddress || undefined,
                    walletMemo: review.payout.walletMemo || undefined,
                    recipientAccount: review.payout.recipientAccount || undefined,
                    recipientName: review.payout.recipientName || undefined,
                    comment: review.payout.comment.trim() || undefined,
                    idempotencyKey: review.idempotencyKey,
                    expectedGetAmount: review.expectedGetAmount,
                    expectedFeePercent: review.expectedFeePercent,
                    amlOption,
                    termsAccepted: true,
                }),
            });
            const result = await response.json();
            if (!response.ok) {
                if (response.status === 409 && result?.error?.code === "QUOTE_CHANGED") {
                    // Курс сменился: закрываем проверку, показываем новую сумму в форме, клиент проверяет заново
                    setReviewOpen(false);
                    setWarningNotice(t.errors.quoteChanged);
                    await syncFreshConfig();
                    const fresh = result.freshQuote;
                    if (fresh && Number.isFinite(fresh.actualGetAmount) && Number.isFinite(fresh.actualFeePercent)) {
                        // Курсы ровно те, которыми считал сервер: дальнейший пересчёт сойдётся с ним
                        if (fresh.giveRateInUsd > 0 && fresh.getRateInUsd > 0) {
                            setRates((prev) => ({
                                ...prev,
                                [giveRateKey]: fresh.giveRateInUsd,
                                [getRateKey]: fresh.getRateInUsd,
                            }));
                        }
                        setServerQuote({
                            key: quoteKey,
                            getAmount: fresh.actualGetAmount,
                            feePercent: fresh.actualFeePercent,
                        });
                    }
                    return;
                }
                if (response.status === 400 && result?.error?.code === "PAYOUT_INVALID") {
                    setReviewOpen(false);
                    setPayoutErrors(result.error.payoutErrors ?? {});
                    return;
                }
                if (["AMOUNT_OUT_OF_LIMITS", "CURRENCY_UNAVAILABLE", "LOCATION_INVALID"].includes(result?.error?.code)) {
                    // Лимиты, валюты или города поменялись в админке, пока клиент заполнял форму: подтягиваем свежие
                    await syncFreshConfig();
                }
                setServerQuote(null);
                setReviewError(apiErrorText(result));
                return;
            }
            setServerQuote(null);
            if (result.token) {
                // Шаг 3: страница заявки с оплатой и статусом. Модалку не закрываем, чтобы не мигала форма.
                router.push(`/order/${result.token}`);
                return;
            }
            setReviewOpen(false);
            setCreatedRequestId(String(result.number ?? result.requestId));
        } catch {
            setReviewError(t.errors.network);
        } finally {
            setIsSubmitting(false);
        }
    };

    if (createdRequestId) {
        return (
            <div role="status" className={`bg-white/95 p-8 rounded-[1.75rem] text-[#171717] shadow-2xl ${className}`}>
                <CheckCircle2 className="w-10 h-10 text-emerald-600 mb-4"/>
                <h2 className="text-2xl font-bold">{t.successTitle}</h2>
                <p className="mt-2 text-gray-600">
                    {t.successDesc.replace("{id}", createdRequestId)}
                </p>
                <button
                    type="button"
                    onClick={() => {
                        setCreatedRequestId(null);
                        setTermsAccepted(false);
                        setAmlOption("");
                        setPayout(EMPTY_PAYOUT);
                        setReview(null);
                    }}
                    className="mt-6 text-sm font-semibold underline text-[#7134C2] hover:text-black cursor-pointer"
                >
                    {t.newRequestBtn}
                </button>
            </div>
        );
    }

    return (
        <div
            className={`relative bg-white/95 font-rubik p-6 md:p-8 rounded-[1.75rem] border border-white/25 shadow-2xl shadow-black/30 w-full text-[#171717] ${className}`}>
            <form onSubmit={handleExchange} className="space-y-6">
                {/* Give */}
                <div>
                    <label className="text-sm text-center md:text-start text-[#171717] mb-2 block font-medium">
                        {t.giveLabel}
                    </label>
                    <div
                        className="flex max-md:border max-md:border-gray-500 max-md:rounded-[10px] p-1 bg-transparent items-center relative">
                        <button
                            type="button"
                            onClick={() => {
                                setActiveSelector('give');
                                setIsGiveSelectorOpen(true);
                            }}
                            className="md:absolute cursor-pointer bg-linear-to-b from-[#B088F4] to-[#E3E3E3] px-3 py-4 rounded-[10px] flex items-center justify-between gap-3 min-w-min z-10 text-[#171717]"
                        >
                            <span className="md:font-bold font-medium text-base md:text-lg whitespace-nowrap">{giveLabel}</span>
                            <ChevronDown width={18} height={18}/>
                        </button>
                        <input
                            type="number"
                            value={giveAmount}
                            onChange={(e) => setGiveAmount(e.target.value)}
                            pattern="[0-9,. ]*"
                            aria-invalid={Boolean(limitError)}
                            className={`w-full px-3 py-3 md:h-15 md:ml-4 md:border md:rounded-xl text-right font-bold text-xl max-md:outline-none pr-4 text-[#171717] ${limitError ? "md:border-red-500" : "md:border-gray-300"}`}
                        />
                    </div>
                    {(shownMin !== null || shownMax !== null) && (
                        <p className="mt-1.5 text-xs text-neutral-500 text-right">
                            {shownMin !== null && <>{t.limitMin} {formatLimit(shownMin)} {giveLabel}</>}
                            {shownMin !== null && shownMax !== null && " · "}
                            {shownMax !== null && <>{t.limitMax} {formatLimit(shownMax)} {giveLabel}</>}
                        </p>
                    )}
                    {limitError && <p role="alert" className="mt-1 text-xs font-medium text-red-600 text-right">{limitError}</p>}
                </div>

                {/* Get */}
                <div>
                    <label className="text-sm text-center md:text-start text-[#171717] mb-2 block font-medium">
                        {t.getLabel}
                    </label>
                    <div
                        className="flex max-md:border max-md:border-gray-500 max-md:rounded-[10px] p-1 bg-transparent items-center relative">
                        <button
                            type="button"
                            onClick={() => {
                                setActiveSelector('get');
                                setIsGetSelectorOpen(true);
                            }}
                            className="md:absolute cursor-pointer bg-linear-to-b from-[#B088F4] to-[#E3E3E3] px-3 py-4 rounded-[10px] flex items-center justify-between gap-3 min-w-min z-10 text-[#171717]"
                        >
                            <span className="md:font-bold font-medium text-base md:text-lg whitespace-nowrap">{currencyLabel(getCurrency)}</span>
                            <ChevronDown width={18} height={18}/>
                        </button>
                        <input
                            type="number"
                            value={getAmount}
                            readOnly
                            className="w-full px-3 py-3 md:h-15 md:ml-4 md:border md:border-gray-300 md:rounded-xl text-right font-bold text-xl max-md:outline-none pr-4 text-[#171717]"
                        />
                    </div>
                    {pairLimits.reserve !== null && (
                        <p className="mt-1.5 text-xs text-neutral-500 text-right">
                            {t.reserve}: {formatLimit(pairLimits.reserve)} {currencyLabel(getCurrency)}
                        </p>
                    )}
                </div>

                {/* Location */}
                <div>
                    <label className="text-sm text-center md:text-start text-[#171717] mb-2 block font-medium">
                        {t.locationLabel}
                    </label>
                    <button
                        type="button"
                        onClick={() => setIsLocationSelectorOpen(true)}
                        className="w-full px-4 py-3 cursor-pointer md:h-15 max-md:h-16.5 md:border md:border-gray-300 md:rounded-xl max-md:border max-md:border-gray-500 max-md:rounded-[10px] flex items-center justify-between font-semibold text-[#171717]"
                    >
                        <span>{localizedCountryName(location, locale)}, {localizedCityName(location, locale)}</span>
                        <span className="text-gray-400">▼</span>
                    </button>
                </div>

                {/* Реквизиты получения и подсказки по оплате: зависят от категорий валют */}
                <PayoutFields
                    giveCategory={giveCategory}
                    getCategory={getCategory}
                    getChain={getChain}
                    city={localizedCityName(location, locale)}
                    values={payout}
                    errors={payoutErrors}
                    onChange={(patch) => {
                        setPayout((prev) => ({...prev, ...patch}));
                        setPayoutErrors((prev) => {
                            const next = {...prev};
                            for (const key of Object.keys(patch)) delete next[key as PayoutField];
                            return next;
                        });
                    }}
                />

                {/* Контакты клиента */}
                <div className="grid gap-4 sm:grid-cols-2">
                    <label className="text-sm font-medium sm:col-span-2">
                        {t.telegramLabel} <span className="text-red-600">*</span>
                        <input
                            required
                            value={telegram}
                            onChange={(e) => setTelegram(e.target.value)}
                            autoComplete="username"
                            placeholder={t.telegramPlaceholder}
                            className="mt-2 w-full rounded-xl border border-gray-300 px-4 py-3 text-[#171717] outline-none focus:border-[#7134C2]"
                        />
                    </label>

                    <label className="text-sm font-medium">
                        {t.phoneLabel}
                        <input
                            type="tel"
                            inputMode="numeric"
                            value={phone}
                            onChange={handlePhoneChange}
                            autoComplete="tel"
                            placeholder={t.phonePlaceholder}
                            className="mt-2 w-full rounded-xl border border-gray-300 px-4 py-3 text-[#171717] outline-none focus:border-[#7134C2]"
                        />
                    </label>

                    <label className="text-sm font-medium">
                        {t.emailLabel}
                        <input
                            type="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            autoComplete="email"
                            placeholder={t.emailPlaceholder}
                            className="mt-2 w-full rounded-xl border border-gray-300 px-4 py-3 text-[#171717] outline-none focus:border-[#7134C2]"
                        />
                    </label>
                </div>

                {/* Блок предварительной AML-проверки под Obmify */}
                <div className="rounded-2xl border border-purple-200/80 bg-purple-50/50 p-4 sm:p-5 space-y-3.5">
                    <div className="flex items-start gap-2.5">
                        <ShieldAlert className="w-5 h-5 text-[#7134C2] shrink-0 mt-0.5"/>
                        <div className="text-xs text-neutral-700 leading-relaxed">
                            <span className="font-bold text-[#171717] block mb-0.5">{t.amlBannerTitle}</span>
                            {t.amlBannerDesc}{" "}
                            <Link
                                href="/aml-policy"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-semibold text-[#7134C2] hover:underline inline-flex items-center gap-0.5"
                            >
                                {t.amlPolicyLink}
                            </Link>.
                        </div>
                    </div>

                    <div className="space-y-2.5 pt-1 text-xs text-neutral-800">
                        <label
                            className="flex items-start gap-2.5 cursor-pointer p-2 rounded-lg hover:bg-white/70 transition-colors">
                            <input
                                type="radio"
                                name="amlOption"
                                value="passed"
                                checked={amlOption === "passed"}
                                onChange={() => setAmlOption("passed")}
                                className="mt-0.5 accent-[#7134C2] w-4 h-4 cursor-pointer"
                            />
                            <span className="leading-snug">{t.amlOption1}</span>
                        </label>

                        <label
                            className="flex items-start gap-2.5 cursor-pointer p-2 rounded-lg hover:bg-white/70 transition-colors">
                            <input
                                type="radio"
                                name="amlOption"
                                value="not_passed"
                                checked={amlOption === "not_passed"}
                                onChange={() => setAmlOption("not_passed")}
                                className="mt-0.5 accent-[#7134C2] w-4 h-4 cursor-pointer"
                            />
                            <span className="leading-snug">{t.amlOption2}</span>
                        </label>
                    </div>
                </div>

                {/* Обязательный чекбокс согласия */}
                <div className="pt-0.5">
                    <label className="flex items-start gap-2.5 cursor-pointer text-xs text-neutral-700 select-none">
                        <input
                            type="checkbox"
                            checked={termsAccepted}
                            onChange={(e) => setTermsAccepted(e.target.checked)}
                            className="mt-0.5 accent-[#7134C2] w-4 h-4 rounded cursor-pointer"
                        />
                        <span className="leading-relaxed">
                            {t.termsConsentPre}{" "}
                            <Link
                                href="/terms"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-semibold text-[#7134C2] hover:underline"
                            >
                                {t.termsLink}
                            </Link>{" "}
                            {t.andText}{" "}
                            <Link
                                href="/aml-policy"
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-semibold text-[#7134C2] hover:underline"
                            >
                                {t.amlPolicyLink}
                            </Link>
                            {t.termsConsentPost}
                            <span className="text-red-600 font-bold ml-1">*</span>
                        </span>
                    </label>
                </div>

                {contactError && <p role="alert" className="text-sm text-red-600 font-medium">{contactError}</p>}
                {warningNotice && (
                    <div role="alert"
                         className="rounded-xl border border-amber-500/50 bg-amber-500/10 p-3.5 text-xs text-amber-800">
                        <span className="font-semibold block mb-0.5">{t.attention}</span>
                        {warningNotice}
                    </div>
                )}

                {/* Action */}
                <div>
                    <button
                        type="submit"
                        disabled={isSubmitting || Boolean(limitError)}
                        className="w-full py-4 rounded-xl bg-[#171717] text-[#F0F0F0] font-getvoip uppercase font-bold text-lg hover:bg-black transition-colors cursor-pointer disabled:opacity-60"
                    >
                        {isSubmitting ? (
                            <span className="flex items-center justify-center gap-2">
                                <Loader2 className="h-5 w-5 animate-spin"/> {t.submitting}
                            </span>
                        ) : (
                            t.reviewBtn
                        )}
                    </button>
                </div>
            </form>

            <CurrencySelector
                isOpen={isGiveSelectorOpen || isGetSelectorOpen}
                onOpenChange={(open) => {
                    setIsGiveSelectorOpen(open);
                    setIsGetSelectorOpen(open);
                }}
                selectedCurrency={activeSelector === 'give' ? giveCurrency : getCurrency}
                currencies={availableCurrencies}
                onSelect={(c) => {
                    if (activeSelector === 'give') setGiveCurrency(c);
                    else setGetCurrency(c);
                    setIsGiveSelectorOpen(false);
                    setIsGetSelectorOpen(false);
                }}
            />
            <OrderReviewDialog
                open={reviewOpen}
                onOpenChange={setReviewOpen}
                data={review}
                submitting={isSubmitting}
                error={reviewError}
                onConfirm={submitRequest}
            />
            <LocationSelector
                isOpen={isLocationSelectorOpen}
                onOpenChange={setIsLocationSelectorOpen}
                selectedLocation={location}
                locations={availableLocations}
                onSelect={(l) => {
                    setLocation(l);
                    setIsLocationSelectorOpen(false);
                }}
            />
        </div>
    );
}
