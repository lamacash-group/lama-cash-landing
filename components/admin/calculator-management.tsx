"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Loader2,
  Plus,
  Save,
  ToggleLeft,
  ToggleRight,
  RotateCcw,
  SlidersHorizontal,
  TableProperties,
  ArrowRightLeft,
  Layers,
  Info,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  createCommissionRule,
  toggleCommissionRule,
  updateCommissionRule,
  updateBaseCategories,
  saveInlineCurrencyRule,
} from "@/actions/admin/calculator";
import { calculateExchangeWithFee } from "@/lib/rates/fee-calculator";
import type { CalculatorAdminData } from "@/lib/rates/calculator-types";
import { CurrencySettingsManagement } from "@/components/admin/currency-settings-management";

interface PairFormState {
  giveCurrencyId: string;
  getCurrencyId: string;
  countryId: string;
  cityId: string;
  feePercent: string;
}

export function CalculatorManagement({ data }: { data: CalculatorAdminData }) {
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<"matrix" | "pairs" | "limits">("matrix");

  // 4 Базовые категории
  const [baseCategories, setBaseCategories] = useState(data.baseCategories);
  const [baseCategoriesSaved, setBaseCategoriesSaved] = useState(true);

  // Селектор области действия (Scope) для таблицы валют
  const [scopeCountryId, setScopeCountryId] = useState("");
  const [scopeCityId, setScopeCityId] = useState("");

  // Поиск по таблице валют
  const [currencySearch, setCurrencySearch] = useState("");

  // Редактирование в Inline-таблице (currencyId -> { give: string, get: string })
  const [inlineValues, setInlineValues] = useState<Record<string, { give: string; get: string }>>({});
  const [modifiedCurrencies, setModifiedCurrencies] = useState<Set<string>>(new Set());

  // Форма точечного правила по паре
  const [pairForm, setPairForm] = useState<PairFormState>({
    giveCurrencyId: data.currencies[0]?.id ?? "",
    getCurrencyId: data.currencies[1]?.id ?? "",
    countryId: "",
    cityId: "",
    feePercent: "1.0",
  });
  const [editingPairRuleId, setEditingPairRuleId] = useState<string | null>(null);

  // Фильтр и поиск по точечным правилам
  const [pairSearch, setPairSearch] = useState("");
  const [pairActiveOnly, setPairActiveOnly] = useState(true);

  // Симулятор расчёта
  const [simulator, setSimulator] = useState({
    amount: "1000",
    giveId: data.currencies[0]?.id ?? "",
    getId: data.currencies[1]?.id ?? "",
    countryId: "",
    cityId: "",
  });

  const [busy, setBusy] = useState<string | null>(null);

  // Список городов для выбранной страны в Scope
  const scopeCities = useMemo(
    () => data.cities.filter((c) => !scopeCountryId || c.countryId === scopeCountryId),
    [data.cities, scopeCountryId]
  );

  // Список городов для симулятора
  const simulatorCities = useMemo(
    () => data.cities.filter((c) => !simulator.countryId || c.countryId === simulator.countryId),
    [data.cities, simulator.countryId]
  );

  // Быстрый поиск существующего правила для валюты в текущем Scope
  const findRuleInScope = (currencyId: string, side: "GIVE" | "GET") => {
    return data.rules.find(
      (r) =>
        r.currencyId === currencyId &&
        r.side === side &&
        !r.giveCurrencyId &&
        !r.getCurrencyId &&
        (scopeCityId ? r.cityId === scopeCityId : scopeCountryId ? r.countryId === scopeCountryId && !r.cityId : !r.countryId && !r.cityId)
    );
  };

  // Поиск унаследованного правила (если в текущем скоупе не задано)
  const findInheritedRule = (currencyId: string, side: "GIVE" | "GET") => {
    if (scopeCityId) {
      const countryRule = data.rules.find(
        (r) => r.currencyId === currencyId && r.side === side && !r.giveCurrencyId && !r.getCurrencyId && r.countryId === scopeCountryId && !r.cityId
      );
      if (countryRule) return { rule: countryRule, level: "Из страны" };
    }
    if (scopeCityId || scopeCountryId) {
      const baseRule = data.rules.find(
        (r) => r.currencyId === currencyId && r.side === side && !r.giveCurrencyId && !r.getCurrencyId && !r.countryId && !r.cityId
      );
      if (baseRule) return { rule: baseRule, level: "Из базы" };
    }
    return null;
  };

  // Сохранение 4 базовых категорий
  const handleSaveBaseCategories = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy("categories");
    try {
      await updateBaseCategories(baseCategories);
      setBaseCategoriesSaved(true);
      toast.success("Базовые категории сохранены");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Ошибка сохранения категорий");
    } finally {
      setBusy(null);
    }
  };

  // Редактирование значения в ячейке inline-таблицы
  const handleInlineChange = (currencyId: string, side: "give" | "get", val: string) => {
    setInlineValues((prev) => {
      const current = prev[currencyId] ?? {
        give: findRuleInScope(currencyId, "GIVE")?.feePercent !== undefined ? String(findRuleInScope(currencyId, "GIVE")?.feePercent) : "",
        get: findRuleInScope(currencyId, "GET")?.feePercent !== undefined ? String(findRuleInScope(currencyId, "GET")?.feePercent) : "",
      };
      return {
        ...prev,
        [currencyId]: {
          ...current,
          [side]: val,
        },
      };
    });
    setModifiedCurrencies((prev) => new Set(prev).add(currencyId));
  };

  // Сохранить строку валюты в текущем Scope
  const handleSaveInlineRow = async (currencyId: string) => {
    const vals = inlineValues[currencyId];
    const currentGiveRule = findRuleInScope(currencyId, "GIVE");
    const currentGetRule = findRuleInScope(currencyId, "GET");

    const giveRaw = vals?.give !== undefined ? vals.give.trim() : (currentGiveRule ? String(currentGiveRule.feePercent) : "");
    const getRaw = vals?.get !== undefined ? vals.get.trim() : (currentGetRule ? String(currentGetRule.feePercent) : "");

    const giveFeePercent = giveRaw === "" ? null : Number(giveRaw);
    const getFeePercent = getRaw === "" ? null : Number(getRaw);

    if (giveFeePercent !== null && (isNaN(giveFeePercent) || giveFeePercent < 0 || giveFeePercent > 100)) {
      toast.error("Комиссия «Отдаю» должна быть от 0 до 100%");
      return;
    }
    if (getFeePercent !== null && (isNaN(getFeePercent) || getFeePercent < 0 || getFeePercent > 100)) {
      toast.error("Комиссия «Получаю» должна быть от 0 до 100%");
      return;
    }

    setBusy(`save-${currencyId}`);
    try {
      await saveInlineCurrencyRule({
        currencyId,
        countryId: scopeCountryId || null,
        cityId: scopeCityId || null,
        giveFeePercent,
        getFeePercent,
      });
      setModifiedCurrencies((prev) => {
        const next = new Set(prev);
        next.delete(currencyId);
        return next;
      });
      toast.success("Переопределения сохранены");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Ошибка сохранения");
    } finally {
      setBusy(null);
    }
  };

  // Сбросить строку валюты к базовой категории (удалить переопределения)
  const handleResetInlineRow = async (currencyId: string) => {
    setBusy(`save-${currencyId}`);
    try {
      await saveInlineCurrencyRule({
        currencyId,
        countryId: scopeCountryId || null,
        cityId: scopeCityId || null,
        giveFeePercent: null,
        getFeePercent: null,
      });
      setInlineValues((prev) => {
        const next = { ...prev };
        delete next[currencyId];
        return next;
      });
      setModifiedCurrencies((prev) => {
        const next = new Set(prev);
        next.delete(currencyId);
        return next;
      });
      toast.success("Переопределения сброшены к категории");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Ошибка сброса");
    } finally {
      setBusy(null);
    }
  };

  // Массовое сохранение всех изменённых строк
  const handleSaveAllModified = async () => {
    if (modifiedCurrencies.size === 0) return;
    setBusy("save-all");
    try {
      for (const currencyId of Array.from(modifiedCurrencies)) {
        const vals = inlineValues[currencyId];
        const currentGiveRule = findRuleInScope(currencyId, "GIVE");
        const currentGetRule = findRuleInScope(currencyId, "GET");

        const giveRaw = vals?.give !== undefined ? vals.give.trim() : (currentGiveRule ? String(currentGiveRule.feePercent) : "");
        const getRaw = vals?.get !== undefined ? vals.get.trim() : (currentGetRule ? String(currentGetRule.feePercent) : "");

        const giveFeePercent = giveRaw === "" ? null : Number(giveRaw);
        const getFeePercent = getRaw === "" ? null : Number(getRaw);

        await saveInlineCurrencyRule({
          currencyId,
          countryId: scopeCountryId || null,
          cityId: scopeCityId || null,
          giveFeePercent,
          getFeePercent,
        });
      }
      setModifiedCurrencies(new Set());
      setInlineValues({});
      toast.success("Все изменённые строки сохранены");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Ошибка при сохранении строк");
    } finally {
      setBusy(null);
    }
  };

  // Сохранение точечного правила по паре
  const handleSavePairRule = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pairForm.giveCurrencyId === pairForm.getCurrencyId) {
      toast.error("Валюты отдаю и получаю должны различаться");
      return;
    }
    const fee = Number(pairForm.feePercent);
    if (isNaN(fee) || fee < 0 || fee > 100) {
      toast.error("Комиссия должна быть от 0 до 100%");
      return;
    }

    setBusy("pair-form");
    try {
      const payload = {
        currencyId: pairForm.giveCurrencyId,
        side: "GIVE" as const,
        giveCurrencyId: pairForm.giveCurrencyId,
        getCurrencyId: pairForm.getCurrencyId,
        countryId: pairForm.countryId || null,
        cityId: pairForm.cityId || null,
        feePercent: fee,
      };

      if (editingPairRuleId) {
        await updateCommissionRule(editingPairRuleId, payload);
      } else {
        await createCommissionRule(payload);
      }

      setEditingPairRuleId(null);
      setPairForm({
        giveCurrencyId: data.currencies[0]?.id ?? "",
        getCurrencyId: data.currencies[1]?.id ?? "",
        countryId: "",
        cityId: "",
        feePercent: "1.0",
      });
      toast.success("Точечное правило для пары сохранено");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Ошибка сохранения правила");
    } finally {
      setBusy(null);
    }
  };

  // Переключение активности правила
  const handleToggleRule = async (id: string) => {
    setBusy(`toggle-${id}`);
    try {
      await toggleCommissionRule(id);
      toast.success("Статус правила обновлён");
      router.refresh();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Ошибка переключения");
    } finally {
      setBusy(null);
    }
  };

  // Фильтрация валют для инлайн-таблицы
  const filteredCurrencies = useMemo(() => {
    const q = currencySearch.trim().toLowerCase();
    if (!q) return data.currencies;
    return data.currencies.filter((c) => c.ticker.toLowerCase().includes(q) || c.name.toLowerCase().includes(q));
  }, [data.currencies, currencySearch]);

  // Фильтрация точечных правил
  const pairRules = useMemo(() => {
    return data.rules.filter((r) => {
      const isPair = Boolean(r.giveCurrencyId && r.getCurrencyId);
      if (!isPair) return false;
      if (pairActiveOnly && !r.isActive) return false;
      if (!pairSearch) return true;
      const q = pairSearch.toLowerCase();
      const txt = `${r.giveCurrency?.ticker} ${r.getCurrency?.ticker} ${r.country?.name ?? ""} ${r.city?.name ?? ""}`.toLowerCase();
      return txt.includes(q);
    });
  }, [data.rules, pairActiveOnly, pairSearch]);

  // Расчёт симулятора
  const simGiveCurrency = data.currencies.find((c) => c.id === simulator.giveId);
  const simGetCurrency = data.currencies.find((c) => c.id === simulator.getId);

  const simulationRules = useMemo(
    () => data.rules.filter((r) => r.isActive).map((r) => ({ ...r, feePercent: Number(r.feePercent) })),
    [data.rules]
  );

  const simulation = useMemo(() => {
    return calculateExchangeWithFee({
      amount: Number(simulator.amount) || 0,
      giveCurrencyId: simGiveCurrency?.ticker ?? "USDT",
      getCurrencyId: simGetCurrency?.ticker ?? "USD",
      giveRateInUsd: 1,
      getRateInUsd: 1,
      countryId: simulator.countryId || null,
      cityId: simulator.cityId || null,
      rules: simulationRules,
      baseCategories,
      giveAssetCategory: simGiveCurrency?.assetCategory,
      getAssetCategory: simGetCurrency?.assetCategory,
    });
  }, [
    simulator.amount,
    simGiveCurrency?.ticker,
    simGiveCurrency?.assetCategory,
    simGetCurrency?.ticker,
    simGetCurrency?.assetCategory,
    simulator.countryId,
    simulator.cityId,
    simulationRules,
    baseCategories,
  ]);

  const assetCategoryLabels: Record<string, string> = {
    CRYPTO: "Крипта",
    CASH: "Наличные",
    PAYMENT: "Платёжка",
  };

  return (
    <div className="space-y-6">
      {/* ШАПКА: Режим расчёта комиссий */}
      <Card className="border-neutral-800 bg-neutral-900/70 backdrop-blur-md">
        <CardContent className="p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="rounded-lg bg-[#7134C2]/20 p-2 text-[#5EF6BA] border border-[#7134C2]/40">
              <SlidersHorizontal className="h-5 w-5" />
            </div>
            <div>
              <span className="font-semibold text-white">Режим расчёта комиссий</span>
              <p className="text-xs text-neutral-400 mt-0.5">
                Используются 4 базовые категории, переопределения валют по городам и точечные правила для пар.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* СЕКЦИЯ 1: Четыре базовые категории */}
      <Card className="border-neutral-800 bg-neutral-900/50">
        <CardHeader className="pb-3 flex flex-row items-center justify-between">
          <div>
            <CardTitle className="text-white text-base flex items-center gap-2">
              <Layers className="h-4 w-4 text-[#41B4F2]" />
              Пять базовых категорий
            </CardTitle>
            <p className="text-xs text-neutral-400 mt-1">
              Если для валюты или пары нет локального переопределения, автоматически применяется ставка направления:
            </p>
          </div>
          {!baseCategoriesSaved && (
            <span className="text-xs text-amber-400 animate-pulse font-medium">Есть несохранённые изменения</span>
          )}
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveBaseCategories} className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-3">
              <div className="rounded-xl border border-neutral-800 bg-neutral-950/60 p-3.5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-neutral-300">Крипта → Наличные</span>
                    <span className="text-[10px] uppercase font-bold text-[#5EF6BA] bg-[#5EF6BA]/10 px-1.5 py-0.5 rounded">
                      C2C
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-500 mt-1">USDT/BTC/ETH → USD/EUR/UAH</p>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <Input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={baseCategories.CRYPTO_TO_CASH}
                    onChange={(e) => {
                      setBaseCategories({ ...baseCategories, CRYPTO_TO_CASH: Number(e.target.value) || 0 });
                      setBaseCategoriesSaved(false);
                    }}
                    className="border-neutral-700 bg-neutral-900 text-white font-mono text-sm h-9"
                  />
                  <span className="text-sm font-semibold text-neutral-400">%</span>
                </div>
              </div>

              <div className="rounded-xl border border-neutral-800 bg-neutral-950/60 p-3.5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-neutral-300">Наличные → Крипта</span>
                    <span className="text-[10px] uppercase font-bold text-[#41B4F2] bg-[#41B4F2]/10 px-1.5 py-0.5 rounded">
                      C2C
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-500 mt-1">USD/EUR/UAH → USDT/BTC/ETH</p>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <Input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={baseCategories.CASH_TO_CRYPTO}
                    onChange={(e) => {
                      setBaseCategories({ ...baseCategories, CASH_TO_CRYPTO: Number(e.target.value) || 0 });
                      setBaseCategoriesSaved(false);
                    }}
                    className="border-neutral-700 bg-neutral-900 text-white font-mono text-sm h-9"
                  />
                  <span className="text-sm font-semibold text-neutral-400">%</span>
                </div>
              </div>

              <div className="rounded-xl border border-neutral-800 bg-neutral-950/60 p-3.5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-neutral-300">Крипта → Платёжки / Банки</span>
                    <span className="text-[10px] uppercase font-bold text-purple-400 bg-purple-500/10 px-1.5 py-0.5 rounded">
                      PAY
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-500 mt-1">USDT → Wise, Revolut, PayPal; а также наличные ↔ платёжки</p>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <Input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={baseCategories.CRYPTO_PAYMENT}
                    onChange={(e) => {
                      setBaseCategories({ ...baseCategories, CRYPTO_PAYMENT: Number(e.target.value) || 0 });
                      setBaseCategoriesSaved(false);
                    }}
                    className="border-neutral-700 bg-neutral-900 text-white font-mono text-sm h-9"
                  />
                  <span className="text-sm font-semibold text-neutral-400">%</span>
                </div>
              </div>

              <div className="rounded-xl border border-neutral-800 bg-neutral-950/60 p-3.5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-neutral-300">Платёжки / Банки → Крипта</span>
                    <span className="text-[10px] uppercase font-bold text-purple-400 bg-purple-500/10 px-1.5 py-0.5 rounded">
                      PAY
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-500 mt-1">Wise, Revolut, PayPal → USDT/BTC/ETH</p>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <Input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={baseCategories.PAYMENT_TO_CRYPTO}
                    onChange={(e) => {
                      setBaseCategories({ ...baseCategories, PAYMENT_TO_CRYPTO: Number(e.target.value) || 0 });
                      setBaseCategoriesSaved(false);
                    }}
                    className="border-neutral-700 bg-neutral-900 text-white font-mono text-sm h-9"
                  />
                  <span className="text-sm font-semibold text-neutral-400">%</span>
                </div>
              </div>

              <div className="rounded-xl border border-neutral-800 bg-neutral-950/60 p-3.5 flex flex-col justify-between">
                <div>
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-neutral-300">Крипта → Крипта</span>
                    <span className="text-[10px] uppercase font-bold text-amber-400 bg-amber-500/10 px-1.5 py-0.5 rounded">
                      C2C
                    </span>
                  </div>
                  <p className="text-[11px] text-neutral-500 mt-1">BTC ↔ USDT, ETH ↔ USDT</p>
                </div>
                <div className="mt-3 flex items-center gap-2">
                  <Input
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={baseCategories.CRYPTO_TO_CRYPTO}
                    onChange={(e) => {
                      setBaseCategories({ ...baseCategories, CRYPTO_TO_CRYPTO: Number(e.target.value) || 0 });
                      setBaseCategoriesSaved(false);
                    }}
                    className="border-neutral-700 bg-neutral-900 text-white font-mono text-sm h-9"
                  />
                  <span className="text-sm font-semibold text-neutral-400">%</span>
                </div>
              </div>
            </div>

            <div className="flex justify-end pt-1">
              <Button
                type="submit"
                size="sm"
                disabled={busy === "categories" || baseCategoriesSaved}
                className="bg-[#7134C2] hover:bg-[#7134C2]/80 text-white font-medium text-xs"
              >
                {busy === "categories" ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Save className="h-3.5 w-3.5 mr-1.5" />}
                Сохранить базовые категории
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {/* Вкладки: 1) Таблица валют по городам  2) Точечные правила для пар */}
      <div className="flex border-b border-neutral-800 gap-4 text-sm font-medium">
        <button
          onClick={() => setActiveTab("matrix")}
          className={`pb-3 flex items-center gap-2 border-b-2 transition-colors cursor-pointer ${
            activeTab === "matrix"
              ? "border-[#5EF6BA] text-white"
              : "border-transparent text-neutral-400 hover:text-neutral-200"
          }`}
        >
          <TableProperties className="h-4 w-4" />
          Таблица валют по городам
        </button>
        <button
          onClick={() => setActiveTab("pairs")}
          className={`pb-3 flex items-center gap-2 border-b-2 transition-colors cursor-pointer ${
            activeTab === "pairs"
              ? "border-[#5EF6BA] text-white"
              : "border-transparent text-neutral-400 hover:text-neutral-200"
          }`}
        >
          <ArrowRightLeft className="h-4 w-4" />
          Точечные правила для пар
        </button>
        <button
          onClick={() => setActiveTab("limits")}
          className={`pb-3 flex items-center gap-2 border-b-2 transition-colors cursor-pointer ${
            activeTab === "limits"
              ? "border-[#5EF6BA] text-white"
              : "border-transparent text-neutral-400 hover:text-neutral-200"
          }`}
        >
          <Wallet className="h-4 w-4" />
          Валюты, лимиты и резервы
        </button>
      </div>

      {/* ВКЛАДКА 1: Таблица валют по городам */}
      {activeTab === "matrix" && (
        <Card className="border-neutral-800 bg-neutral-900/50">
          <CardHeader className="pb-3 flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div>
              <CardTitle className="text-white text-base">Инлайн-переопределение ставок для валют</CardTitle>
              <p className="text-xs text-neutral-400 mt-0.5">
                Пустое значение = берётся ставка базовой категории. Введённое число = точный процент для выбранной локации.
              </p>
            </div>
            {modifiedCurrencies.size > 0 && (
              <Button
                size="sm"
                disabled={busy === "save-all"}
                onClick={handleSaveAllModified}
                className="bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
              >
                {busy === "save-all" ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Save className="h-3.5 w-3.5 mr-1.5" />}
                Сохранить все изменения ({modifiedCurrencies.size})
              </Button>
            )}
          </CardHeader>

          <CardContent className="space-y-4">
            {/* Панель фильтров Scope (Страна / Город) */}
            <div className="flex flex-wrap items-center gap-3 p-3 rounded-xl border border-neutral-800 bg-neutral-950/60">
              <span className="text-xs font-semibold text-neutral-300">Область действия:</span>

              <select
                value={scopeCountryId}
                onChange={(e) => {
                  setScopeCountryId(e.target.value);
                  setScopeCityId("");
                  setInlineValues({});
                  setModifiedCurrencies(new Set());
                }}
                className="rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-xs text-white outline-none"
              >
                <option value="">Все страны (Глобально)</option>
                {data.countries.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <select
                value={scopeCityId}
                disabled={!scopeCountryId}
                onChange={(e) => {
                  setScopeCityId(e.target.value);
                  setInlineValues({});
                  setModifiedCurrencies(new Set());
                }}
                className="rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-1.5 text-xs text-white outline-none disabled:opacity-40"
              >
                <option value="">Все города страны</option>
                {scopeCities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>

              <div className="ml-auto flex items-center gap-2">
                <Input
                  placeholder="Поиск валюты..."
                  value={currencySearch}
                  onChange={(e) => setCurrencySearch(e.target.value)}
                  className="h-8 w-44 text-xs border-neutral-700 bg-neutral-900 text-white"
                />
              </div>
            </div>

            {/* Таблица валют */}
            <div className="overflow-x-auto rounded-xl border border-neutral-800">
              <table className="w-full min-w-[700px] text-left text-sm text-neutral-200">
                <thead className="border-b border-neutral-800 bg-neutral-950/70 text-xs uppercase tracking-wide text-neutral-400">
                  <tr>
                    <th className="p-3">Валюта</th>
                    <th className="p-3 w-44">Комиссия «Отдаю (GIVE)»</th>
                    <th className="p-3 w-44">Комиссия «Получаю (GET)»</th>
                    <th className="p-3 w-40">Статус источника</th>
                    <th className="p-3 text-right">Действия</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-800/60 font-rubik">
                  {filteredCurrencies.map((currency) => {
                    const currentGiveRule = findRuleInScope(currency.id, "GIVE");
                    const currentGetRule = findRuleInScope(currency.id, "GET");

                    const inheritedGive = findInheritedRule(currency.id, "GIVE");
                    const inheritedGet = findInheritedRule(currency.id, "GET");

                    const localVal = inlineValues[currency.id];
                    const giveInputValue =
                      localVal?.give !== undefined
                        ? localVal.give
                        : currentGiveRule
                        ? String(currentGiveRule.feePercent)
                        : "";

                    const getInputValue =
                      localVal?.get !== undefined
                        ? localVal.get
                        : currentGetRule
                        ? String(currentGetRule.feePercent)
                        : "";

                    const isModified = modifiedCurrencies.has(currency.id);
                    const isBusy = busy === `save-${currency.id}`;

                    const hasExplicitRule = Boolean(currentGiveRule || currentGetRule);

                    return (
                      <tr key={currency.id} className="hover:bg-white/[0.02] transition-colors">
                        {/* Валюта + спокойный серый текст типа актива */}
                        <td className="p-3">
                          <div className="flex items-center gap-2">
                            <span className="font-semibold text-white">{currency.ticker}</span>
                            <span className="text-xs text-neutral-500">{currency.name}</span>
                            <span className="text-xs text-zinc-400 font-normal">
                              ({assetCategoryLabels[currency.assetCategory] || currency.assetCategory})
                            </span>
                          </div>
                        </td>

                        {/* GIVE комиссия */}
                        <td className="p-3">
                          <div className="flex items-center gap-1.5">
                            <Input
                              type="number"
                              min="0"
                              max="100"
                              step="0.01"
                              placeholder={
                                inheritedGive
                                  ? `${inheritedGive.rule.feePercent}% (${inheritedGive.level})`
                                  : "По категории"
                              }
                              value={giveInputValue}
                              onChange={(e) => handleInlineChange(currency.id, "give", e.target.value)}
                              className={`h-8 w-32 font-mono text-xs border-neutral-700 bg-neutral-950 text-white ${
                                giveInputValue !== "" ? "border-[#5EF6BA]/50 text-[#5EF6BA]" : "placeholder:text-neutral-600"
                              }`}
                            />
                            <span className="text-xs text-neutral-500">%</span>
                          </div>
                        </td>

                        {/* GET комиссия */}
                        <td className="p-3">
                          <div className="flex items-center gap-1.5">
                            <Input
                              type="number"
                              min="0"
                              max="100"
                              step="0.01"
                              placeholder={
                                inheritedGet
                                  ? `${inheritedGet.rule.feePercent}% (${inheritedGet.level})`
                                  : "По категории"
                              }
                              value={getInputValue}
                              onChange={(e) => handleInlineChange(currency.id, "get", e.target.value)}
                              className={`h-8 w-32 font-mono text-xs border-neutral-700 bg-neutral-950 text-white ${
                                getInputValue !== "" ? "border-[#41B4F2]/50 text-[#41B4F2]" : "placeholder:text-neutral-600"
                              }`}
                            />
                            <span className="text-xs text-neutral-500">%</span>
                          </div>
                        </td>

                        {/* Источник ставки */}
                        <td className="p-3 text-xs">
                          {hasExplicitRule ? (
                            <span className="text-[#5EF6BA] font-medium">Свой % (локально)</span>
                          ) : inheritedGive || inheritedGet ? (
                            <span className="text-amber-300/80">
                              {inheritedGive?.level ?? inheritedGet?.level}
                            </span>
                          ) : (
                            <span className="text-neutral-500">По категории</span>
                          )}
                        </td>

                        {/* Кнопки строки */}
                        <td className="p-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={isBusy || !isModified}
                              onClick={() => handleSaveInlineRow(currency.id)}
                              className="h-7 px-2.5 text-xs text-[#5EF6BA] hover:bg-[#5EF6BA]/10 cursor-pointer disabled:opacity-30"
                            >
                              {isBusy ? <Loader2 className="h-3 w-3 animate-spin" /> : <Save className="h-3 w-3 mr-1" />}
                              Сохранить
                            </Button>

                            {hasExplicitRule && (
                              <Button
                                size="sm"
                                variant="ghost"
                                disabled={isBusy}
                                onClick={() => handleResetInlineRow(currency.id)}
                                title="Сбросить локальные ставки к базовой категории"
                                className="h-7 px-2 text-xs text-neutral-400 hover:text-white hover:bg-neutral-800"
                              >
                                <RotateCcw className="h-3 w-3" />
                              </Button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ВКЛАДКА 2: Точечные правила для пар */}
      {activeTab === "pairs" && (
        <div className="space-y-4">
          <Card className="border-neutral-800 bg-neutral-900/50">
            <CardHeader className="pb-3">
              <CardTitle className="text-white text-base">
                {editingPairRuleId ? "Редактировать точечное правило" : "Добавить точечное правило для пары"}
              </CardTitle>
              <p className="text-xs text-neutral-400">
                Точечное правило на конкретную пару имеет абсолютный высший приоритет над категориями и таблицей валют.
              </p>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSavePairRule} className="grid grid-cols-1 md:grid-cols-5 gap-3">
                <label className="text-xs text-neutral-400">
                  Отдаю:
                  <select
                    value={pairForm.giveCurrencyId}
                    onChange={(e) => setPairForm({ ...pairForm, giveCurrencyId: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-950 px-2 py-2 text-sm text-white"
                  >
                    {data.currencies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.ticker} ({c.name})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="text-xs text-neutral-400">
                  Получаю:
                  <select
                    value={pairForm.getCurrencyId}
                    onChange={(e) => setPairForm({ ...pairForm, getCurrencyId: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-950 px-2 py-2 text-sm text-white"
                  >
                    {data.currencies.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.ticker} ({c.name})
                      </option>
                    ))}
                  </select>
                </label>

                <label className="text-xs text-neutral-400">
                  Страна:
                  <select
                    value={pairForm.countryId}
                    onChange={(e) => setPairForm({ ...pairForm, countryId: e.target.value, cityId: "" })}
                    className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-950 px-2 py-2 text-sm text-white"
                  >
                    <option value="">Все страны</option>
                    {data.countries.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="text-xs text-neutral-400">
                  Город:
                  <select
                    value={pairForm.cityId}
                    disabled={!pairForm.countryId}
                    onChange={(e) => setPairForm({ ...pairForm, cityId: e.target.value })}
                    className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-950 px-2 py-2 text-sm text-white disabled:opacity-40"
                  >
                    <option value="">Все города</option>
                    {data.cities
                      .filter((c) => !pairForm.countryId || c.countryId === pairForm.countryId)
                      .map((c) => (
                        <option key={c.id} value={c.id}>
                          {c.name}
                        </option>
                      ))}
                  </select>
                </label>

                <div className="flex items-end gap-2">
                  <label className="text-xs text-neutral-400 flex-1">
                    Комиссия, %:
                    <Input
                      required
                      type="number"
                      min="0"
                      max="100"
                      step="0.01"
                      value={pairForm.feePercent}
                      onChange={(e) => setPairForm({ ...pairForm, feePercent: e.target.value })}
                      className="mt-1 border-neutral-700 bg-neutral-950 text-white"
                    />
                  </label>
                  <Button
                    type="submit"
                    disabled={busy === "pair-form"}
                    className="bg-[#7134C2] hover:bg-[#7134C2]/80 text-white font-medium text-xs h-10"
                  >
                    {busy === "pair-form" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
                    {editingPairRuleId ? "Сохранить" : "Добавить"}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>

          {/* Список существующих правил по парам */}
          <Card className="border-neutral-800 bg-neutral-900/50">
            <CardHeader className="pb-3 flex flex-row items-center justify-between">
              <CardTitle className="text-white text-base">Существующие правила для пар</CardTitle>
              <div className="flex items-center gap-2">
                <Input
                  placeholder="Поиск пары..."
                  value={pairSearch}
                  onChange={(e) => setPairSearch(e.target.value)}
                  className="h-8 w-40 text-xs border-neutral-700 bg-neutral-950 text-white"
                />
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setPairActiveOnly(!pairActiveOnly)}
                  className="h-8 text-xs border-neutral-700 text-neutral-300"
                >
                  {pairActiveOnly ? <ToggleRight className="h-3.5 w-3.5 mr-1 text-[#5EF6BA]" /> : <ToggleLeft className="h-3.5 w-3.5 mr-1" />}
                  {pairActiveOnly ? "Активные" : "Все"}
                </Button>
              </div>
            </CardHeader>
            <CardContent>
              <div className="overflow-x-auto rounded-xl border border-neutral-800">
                <table className="w-full text-left text-sm text-neutral-200">
                  <thead className="border-b border-neutral-800 bg-neutral-950/70 text-xs uppercase tracking-wide text-neutral-400">
                    <tr>
                      <th className="p-3">Пара обмена</th>
                      <th className="p-3">Локация</th>
                      <th className="p-3">Комиссия</th>
                      <th className="p-3">Статус</th>
                      <th className="p-3 text-right">Действия</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-800/60 font-rubik">
                    {pairRules.map((rule) => (
                      <tr key={rule.id} className="hover:bg-white/[0.02]">
                        <td className="p-3 font-semibold text-white">
                          {rule.giveCurrency?.ticker} → {rule.getCurrency?.ticker}
                        </td>
                        <td className="p-3 text-xs text-neutral-400">
                          {rule.city?.name ?? rule.country?.name ?? "Все локации (глобально)"}
                        </td>
                        <td className="p-3 font-mono font-medium text-[#5EF6BA]">{rule.feePercent.toFixed(2)}%</td>
                        <td className="p-3 text-xs">
                          <span className={rule.isActive ? "text-emerald-300" : "text-neutral-500"}>
                            {rule.isActive ? "Активно" : "Отключено"}
                          </span>
                        </td>
                        <td className="p-3 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <Button
                              size="sm"
                              variant="outline"
                              onClick={() => {
                                setEditingPairRuleId(rule.id);
                                setPairForm({
                                  giveCurrencyId: rule.giveCurrencyId ?? "",
                                  getCurrencyId: rule.getCurrencyId ?? "",
                                  countryId: rule.countryId ?? "",
                                  cityId: rule.cityId ?? "",
                                  feePercent: String(rule.feePercent),
                                });
                              }}
                              className="h-7 text-xs border-neutral-700"
                            >
                              Изменить
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              disabled={busy === `toggle-${rule.id}`}
                              onClick={() => handleToggleRule(rule.id)}
                              className="h-7 text-xs text-neutral-400 hover:text-white"
                            >
                              {busy === `toggle-${rule.id}` ? (
                                <Loader2 className="h-3 w-3 animate-spin" />
                              ) : rule.isActive ? (
                                "Отключить"
                              ) : (
                                "Включить"
                              )}
                            </Button>
                          </div>
                        </td>
                      </tr>
                    ))}
                    {pairRules.length === 0 && (
                      <tr>
                        <td colSpan={5} className="p-6 text-center text-sm text-neutral-500">
                          Точечных правил не найдено.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}

      {/* ВКЛАДКА 3: Сети, коды Obmify, лимиты и резервы */}
      {activeTab === "limits" && <CurrencySettingsManagement currencies={data.currencies} cities={data.cities} />}

      {/* СИМУЛЯТОР РАСЧЁТА */}
      <Card className="border-neutral-800 bg-neutral-900/60">
        <CardHeader className="pb-3">
          <CardTitle className="text-white text-base flex items-center gap-2">
            <Info className="h-4 w-4 text-[#5EF6BA]" />
            Проверка расчёта (Симулятор)
          </CardTitle>
          <p className="text-xs text-neutral-400">
            Проверьте, какая итоговая комиссия и сумма применится для клиента прямо сейчас:
          </p>
        </CardHeader>
        <CardContent>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
            <div>
              <span className="text-xs text-neutral-400">Сумма отдачи:</span>
              <Input
                type="number"
                value={simulator.amount}
                onChange={(e) => setSimulator({ ...simulator, amount: e.target.value })}
                className="mt-1 border-neutral-700 bg-neutral-950 text-white font-mono"
              />
            </div>

            <div>
              <span className="text-xs text-neutral-400">Отдаю:</span>
              <select
                value={simulator.giveId}
                onChange={(e) => setSimulator({ ...simulator, giveId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-950 px-2 py-2 text-sm text-white"
              >
                {data.currencies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.ticker} ({assetCategoryLabels[c.assetCategory] || c.assetCategory})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="text-xs text-neutral-400">Получаю:</span>
              <select
                value={simulator.getId}
                onChange={(e) => setSimulator({ ...simulator, getId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-950 px-2 py-2 text-sm text-white"
              >
                {data.currencies.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.ticker} ({assetCategoryLabels[c.assetCategory] || c.assetCategory})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="text-xs text-neutral-400">Страна:</span>
              <select
                value={simulator.countryId}
                onChange={(e) => setSimulator({ ...simulator, countryId: e.target.value, cityId: "" })}
                className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-950 px-2 py-2 text-sm text-white"
              >
                <option value="">Все страны</option>
                {data.countries.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <span className="text-xs text-neutral-400">Город:</span>
              <select
                value={simulator.cityId}
                disabled={!simulator.countryId}
                onChange={(e) => setSimulator({ ...simulator, cityId: e.target.value })}
                className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-950 px-2 py-2 text-sm text-white disabled:opacity-40"
              >
                <option value="">Все города</option>
                {simulatorCities.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="mt-4 rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3.5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-sm text-emerald-200">
            <div>
              <span className="font-semibold text-white">Итог к получению: </span>
              <span className="font-mono text-base font-bold text-[#5EF6BA]">
                {simulation.getAmount} {simGetCurrency?.ticker}
              </span>
              <span className="text-xs text-emerald-300/80 ml-2">
                (Комиссия: {simulation.feePercent.toFixed(2)}%)
              </span>
            </div>
            <div className="text-xs text-emerald-300/70 font-mono">
              Источник: {simulation.source}
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
