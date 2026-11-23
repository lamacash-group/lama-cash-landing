"use client";
import React, { useState, useEffect, useCallback } from "react";
import { currencies as fallbackCurrencies, locations as fallbackLocations, Currency } from "@/lib/data/calculator-mocks";
import { CurrencySelector } from "@/components/Rates/CurrencySelector";
import { LocationSelector } from "@/components/Rates/LocationSelector";
import { ChevronDown } from "lucide-react";
import { getExchangeRates } from "@/action/getRates";
import { CheckCircle2, Loader2 } from "lucide-react";
import type { CalculatorConfig } from "@/lib/rates/calculator-types";
import type { CalculatorLocationData } from "@/lib/rates/calculator-types";
import { calculateExchangeWithFee } from "@/lib/rates/fee-calculator";

const DEFAULT_RATES: Record<string, number> = {
    USD: 1,
    EUR: 1.08,
    UAH: 0.024,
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
    initialAmount?: string;
    variant?: "page" | "card";
    className?: string;
    sourcePage?: "rates" | "exchange" | "city" | "home";
    calculatorConfig?: CalculatorConfig;
}

function findCurrency(ticker: string | undefined, currencies: Currency[]): Currency | undefined {
    if (!ticker) return undefined;
    const clean = ticker.toUpperCase().trim();
    const exact = currencies.find((c) => c.ticker.toUpperCase() === clean);
    if (exact) return exact;
    return currencies.find((c) => clean.includes(c.ticker.toUpperCase()));
}

function findLocation(cityName: string | undefined, locations: CalculatorLocationData[]): CalculatorLocationData | undefined {
    if (!cityName) return undefined;
    const clean = cityName.toLowerCase().trim();
    return locations.find((l) => {
        const city = l.city.toLowerCase();
        return city === clean || clean.includes(city) || city.includes(clean);
    });
}

export default function Calculator({
    initialGiveTicker,
    initialGetTicker,
    initialCityName,
    initialAmount = "1000",
    className = "",
    calculatorConfig,
}: CalculatorProps = {}) {
    const availableCurrencies = calculatorConfig?.currencies ?? fallbackCurrencies;
    const availableLocations: CalculatorLocationData[] = calculatorConfig?.locations ?? fallbackLocations.map((location) => ({ ...location }));
    const defaultGive = findCurrency(initialGiveTicker, availableCurrencies) || availableCurrencies[3] || availableCurrencies[0];
    const defaultGet = findCurrency(initialGetTicker, availableCurrencies) || availableCurrencies[0] || availableCurrencies[1];
    const defaultLoc = findLocation(initialCityName, availableLocations) || availableLocations[0] || { ...fallbackLocations[0] };

    const [giveCurrency, setGiveCurrency] = useState<Currency>(defaultGive);
    const [getCurrency, setGetCurrency] = useState<Currency>(defaultGet);
    const [location, setLocation] = useState<CalculatorLocationData>(defaultLoc);

    const [giveAmount, setGiveAmount] = useState<string>(initialAmount);
    const [rates, setRates] = useState<Record<string, number>>(DEFAULT_RATES);
    const [telegram, setTelegram] = useState("");
    const [phone, setPhone] = useState("");
    const [email, setEmail] = useState("");
    const [contactError, setContactError] = useState("");
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [createdRequestId, setCreatedRequestId] = useState<string | null>(null);

    const [isGiveSelectorOpen, setIsGiveSelectorOpen] = useState(false);
    const [isGetSelectorOpen, setIsGetSelectorOpen] = useState(false);
    const [isLocationSelectorOpen, setIsLocationSelectorOpen] = useState(false);

    const [activeSelector, setActiveSelector] = useState<'give' | 'get' | null>(null);

    useEffect(() => {
        getExchangeRates().then((data) => {
            if (data) {
                setRates(data);
            }
        });
    }, []);

    const calculateExchange = useCallback((amount: number, giveTicker: string, getTicker: string) => {
        const currentRates = rates || DEFAULT_RATES;
        const giveRateInUsd = currentRates[giveTicker] || 1;
        const getRateInUsd = currentRates[getTicker] || 1;

        const finalAmountGet = calculateExchangeWithFee({
            amount,
            giveCurrencyId: giveTicker,
            getCurrencyId: getTicker,
            giveRateInUsd,
            getRateInUsd,
            countryId: location.countryId,
            cityId: location.id,
            rules: calculatorConfig?.rules ?? [],
        }).getAmount;

        if (finalAmountGet >= 100) {
            return finalAmountGet.toFixed(2);
        }
        return finalAmountGet.toFixed(4);
    }, [calculatorConfig?.rules, location.countryId, location.id, rates]);

    const getAmount = (() => {
        const amount = parseFloat(giveAmount.replace(/\s/g, "").replace(",", "."));
        if (isNaN(amount) || amount <= 0) return "0";
        return calculateExchange(amount, giveCurrency.ticker, getCurrency.ticker);
    })();

    const handleExchange = async (e: React.FormEvent) => {
        e.preventDefault();
        setContactError("");
        const normalizedTelegram = telegram.trim().replace(/^@+/, "");
        if (!/^[A-Za-z0-9_]{3,32}$/.test(normalizedTelegram)) {
            setContactError("Вкажіть коректний Telegram username (наприклад, @username).");
            return;
        }
        const amount = Number(giveAmount.replace(/\s/g, "").replace(",", "."));
        if (!Number.isFinite(amount) || amount <= 0) {
            setContactError("Вкажіть суму обміну більше нуля.");
            return;
        }
        setIsSubmitting(true);
        try {
            const response = await fetch("/api/exchange-requests", {
                method: "POST",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({
                    giveAmount: String(amount),
                    giveCurrency: giveCurrency.ticker,
                    getCurrency: getCurrency.ticker,
                    location: { country: location.country, city: location.city, countryId: location.countryId, cityId: location.id },
                    telegram: normalizedTelegram,
                    phone: phone.trim(),
                    email: email.trim(),
                    idempotencyKey: crypto.randomUUID(),
                }),
            });
            const result = await response.json();
            if (!response.ok) {
                setContactError(result?.error?.message ?? "Не вдалося надіслати заявку. Спробуйте ще раз.");
                return;
            }
            setCreatedRequestId(result.requestId);
        } catch {
            setContactError("Помилка з’єднання. Перевірте інтернет і спробуйте ще раз.");
        } finally {
            setIsSubmitting(false);
        }
    };

    if (createdRequestId) {
        return <div role="status" className={`bg-white/95 p-8 rounded-[1.75rem] text-[#171717] shadow-2xl ${className}`}>
            <CheckCircle2 className="w-10 h-10 text-emerald-600 mb-4" />
            <h2 className="text-2xl font-bold">Заявку надіслано</h2>
            <p className="mt-2 text-gray-600">Номер заявки: <strong>{createdRequestId}</strong>. Менеджер зв’яжеться з вами у Telegram.</p>
            <button type="button" onClick={() => setCreatedRequestId(null)} className="mt-6 text-sm font-semibold underline">Створити ще одну заявку</button>
        </div>;
    }

    return (
        <div className={`relative bg-white/95 backdrop-blur-xl font-rubik p-6 md:p-8 rounded-[1.75rem] border border-white/25 shadow-2xl shadow-black/30 w-full text-[#171717] ${className}`}>
            <form onSubmit={handleExchange} className="space-y-6">
                {/* Give */}
                <div>
                    <label className="text-sm text-center md:text-start text-[#171717] mb-2 block font-medium">Ви віддаєте</label>
                    <div className="flex max-md:border max-md:border-gray-500 max-md:rounded-[10px] p-1 bg-transparent items-center relative">
                        <button
                            type="button"
                            onClick={() => { setActiveSelector('give'); setIsGiveSelectorOpen(true); }}
                            className="md:absolute cursor-pointer bg-linear-to-b from-[#B088F4] to-[#E3E3E3] px-3 py-4 rounded-[10px] flex items-center justify-between gap-3 min-w-min z-10 text-[#171717]"
                        >
                            <span className="md:font-bold font-medium text-base md:text-lg">{giveCurrency.ticker}</span>
                            <ChevronDown width={18} height={18} />
                        </button>
                        <input
                            type="number"
                            value={giveAmount}
                            onChange={(e) => setGiveAmount(e.target.value)}
                            pattern="[0-9,. ]*"
                            className="w-full px-3 py-3 md:h-15 md:ml-4 md:border md:border-gray-300 md:rounded-xl text-right font-bold text-xl max-md:outline-none pr-4 text-[#171717]"
                        />
                    </div>
                </div>

                {/* Get */}
                <div>
                    <label className="text-sm text-center md:text-start text-[#171717] mb-2 block font-medium">Ви отримуєте</label>
                    <div className="flex max-md:border max-md:border-gray-500 max-md:rounded-[10px] p-1 bg-transparent items-center relative">
                        <button
                            type="button"
                            onClick={() => { setActiveSelector('get'); setIsGetSelectorOpen(true); }}
                            className="md:absolute cursor-pointer bg-linear-to-b from-[#B088F4] to-[#E3E3E3] px-3 py-4 rounded-[10px] flex items-center justify-between gap-3 min-w-min z-10 text-[#171717]"
                        >
                            <span className="md:font-bold font-medium text-base md:text-lg">{getCurrency.ticker}</span>
                            <ChevronDown width={18} height={18} />
                        </button>
                        <input
                            type="number"
                            value={getAmount}
                            readOnly
                            className="w-full px-3 py-3 md:h-15 md:ml-4 md:border md:border-gray-300 md:rounded-xl text-right font-bold text-xl max-md:outline-none pr-4 text-[#171717]"
                        />
                    </div>
                </div>

                {/* Location */}
                <div>
                    <label className="text-sm text-center md:text-start text-[#171717] mb-2 block font-medium">Локація</label>
                    <button
                        type="button"
                        onClick={() => setIsLocationSelectorOpen(true)}
                        className="w-full px-4 py-3 cursor-pointer md:h-15 max-md:h-16.5 md:border md:border-gray-300 md:rounded-xl max-md:border max-md:border-gray-500 max-md:rounded-[10px] flex items-center justify-between font-semibold text-[#171717]"
                    >
                        <span>{location.country}, {location.city}</span>
                        <span className="text-gray-400">▼</span>
                    </button>
                </div>

                <div className="grid gap-4 sm:grid-cols-2">
                    <label className="text-sm font-medium sm:col-span-2">Telegram <span className="text-red-600">*</span>
                        <input required value={telegram} onChange={(e) => setTelegram(e.target.value)} autoComplete="username" placeholder="@username" className="mt-2 w-full rounded-xl border border-gray-300 px-4 py-3 text-[#171717] outline-none focus:border-[#7134C2]" />
                    </label>
                    <label className="text-sm font-medium">Телефон (необов’язково)
                        <input type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} autoComplete="tel" placeholder="+380…" className="mt-2 w-full rounded-xl border border-gray-300 px-4 py-3 text-[#171717] outline-none focus:border-[#7134C2]" />
                    </label>
                    <label className="text-sm font-medium">Email (необов’язково)
                        <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" placeholder="name@example.com" className="mt-2 w-full rounded-xl border border-gray-300 px-4 py-3 text-[#171717] outline-none focus:border-[#7134C2]" />
                    </label>
                </div>
                {contactError && <p role="alert" className="text-sm text-red-600">{contactError}</p>}

                {/* Action */}
                <div>
                    <button
                        type="submit"
                        disabled={isSubmitting}
                        className="w-full py-4 rounded-xl bg-[#171717] text-[#F0F0F0] font-getvoip uppercase font-bold text-lg hover:bg-black transition-colors cursor-pointer disabled:opacity-60"
                    >
                        {isSubmitting ? <span className="flex items-center justify-center gap-2"><Loader2 className="h-5 w-5 animate-spin" /> Надсилаємо…</span> : "НАДІСЛАТИ ЗАЯВКУ"}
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
