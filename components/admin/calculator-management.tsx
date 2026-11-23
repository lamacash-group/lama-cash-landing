"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Plus, Save, ToggleLeft, ToggleRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createCommissionRule, toggleCommissionRule, updateCommissionRule } from "@/actions/admin/calculator";
import { calculateExchangeWithFee } from "@/lib/rates/fee-calculator";
import type { CalculatorAdminData } from "@/lib/rates/calculator-types";

type Rule = CalculatorAdminData["rules"][number];
type FormState = { currencyId: string; side: "GIVE" | "GET"; countryId: string; cityId: string; giveCurrencyId: string; getCurrencyId: string; feePercent: string };

const blankForm: FormState = { currencyId: "", side: "GIVE", countryId: "", cityId: "", giveCurrencyId: "", getCurrencyId: "", feePercent: "0" };

export function CalculatorManagement({ data }: { data: CalculatorAdminData }) {
  const router = useRouter();
  const [form, setForm] = useState<FormState>({ ...blankForm, currencyId: data.currencies[0]?.id ?? "" });
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [activeOnly, setActiveOnly] = useState(true);
  const [filterCountry, setFilterCountry] = useState("");
  const [filterCity, setFilterCity] = useState("");
  const [filterCurrency, setFilterCurrency] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [simulator, setSimulator] = useState({ amount: "1000", giveId: data.currencies[0]?.id ?? "", getId: data.currencies[1]?.id ?? "", countryId: data.countries[0]?.id ?? "", cityId: data.cities[0]?.id ?? "" });

  const filteredCities = data.cities.filter((city) => !filterCountry || city.countryId === filterCountry);
  const simulatorCities = data.cities.filter((city) => !simulator.countryId || city.countryId === simulator.countryId);
  const rules = useMemo(() => data.rules.filter((rule) => {
    const text = `${rule.currency.ticker} ${rule.country?.name ?? ""} ${rule.city?.name ?? ""} ${rule.side}`.toLowerCase();
    return (!activeOnly || rule.isActive) && (!search || text.includes(search.toLowerCase())) && (!filterCountry || rule.countryId === filterCountry) && (!filterCity || rule.cityId === filterCity) && (!filterCurrency || rule.currencyId === filterCurrency);
  }), [activeOnly, data.rules, filterCity, filterCountry, filterCurrency, search]);

  async function saveRule(event: React.FormEvent) {
    event.preventDefault();
    setBusy("form"); setMessage(null);
    try {
      const input = { currencyId: form.currencyId, side: form.side, countryId: form.countryId || null, cityId: form.cityId || null, giveCurrencyId: form.giveCurrencyId || null, getCurrencyId: form.getCurrencyId || null, feePercent: Number(form.feePercent) };
      if (editingId) await updateCommissionRule(editingId, input); else await createCommissionRule(input);
      setForm({ ...blankForm, currencyId: data.currencies[0]?.id ?? "" }); setEditingId(null); setMessage("Комиссия сохранена."); router.refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Не удалось сохранить правило"); } finally { setBusy(null); }
  }

  function editRule(rule: Rule) {
    setEditingId(rule.id); setForm({ currencyId: rule.currencyId, side: rule.side, countryId: rule.countryId ?? "", cityId: rule.cityId ?? "", giveCurrencyId: rule.giveCurrencyId ?? "", getCurrencyId: rule.getCurrencyId ?? "", feePercent: String(rule.feePercent) });
  }

  async function toggle(id: string) {
    setBusy(id); setMessage(null);
    try { await toggleCommissionRule(id); router.refresh(); } catch (error) { setMessage(error instanceof Error ? error.message : "Не удалось изменить статус"); } finally { setBusy(null); }
  }

  const simulationRules = data.rules.filter((rule) => rule.isActive).map((rule) => ({ ...rule, feePercent: Number(rule.feePercent) }));
  const simulation = calculateExchangeWithFee({ amount: Number(simulator.amount) || 0, giveCurrencyId: simulator.giveId, getCurrencyId: simulator.getId, giveRateInUsd: 1, getRateInUsd: 1, countryId: simulator.countryId, cityId: simulator.cityId, rules: simulationRules });

  return <div className="space-y-6">
    {message && <p role="status" className="rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-neutral-200">{message}</p>}
    <form onSubmit={saveRule} className="space-y-4 rounded-xl border border-neutral-800 bg-neutral-900/60 p-4">
      <div className="flex items-center justify-between"><h2 className="font-semibold text-white">{editingId ? "Редактировать правило" : "Новое правило"}</h2>{editingId && <Button type="button" variant="ghost" onClick={() => { setEditingId(null); setForm({ ...blankForm, currencyId: data.currencies[0]?.id ?? "" }); }}>Отмена</Button>}</div>
      <div className="grid gap-3 md:grid-cols-4">
        <Select label="Валюта / сторона" value={form.currencyId} onChange={(value) => setForm({ ...form, currencyId: value })} options={data.currencies.map((currency) => [currency.id, `${currency.ticker} · ${form.side}`])} />
        <Select label="Сторона" value={form.side} onChange={(value) => setForm({ ...form, side: value as "GIVE" | "GET" })} options={[["GIVE", "Отдаю (GIVE)"], ["GET", "Получаю (GET)"]]} />
        <Select label="Страна (все — по умолчанию)" value={form.countryId} onChange={(value) => setForm({ ...form, countryId: value, cityId: "" })} options={[["", "Все страны"], ...data.countries.map((country) => [country.id, country.name])]} />
        <Select label="Город" value={form.cityId} onChange={(value) => setForm({ ...form, cityId: value })} options={[["", "Все города"], ...data.cities.filter((city) => !form.countryId || city.countryId === form.countryId).map((city) => [city.id, `${city.country.name} · ${city.name}`])]} />
        <Select label="Отдаю (опциональная пара)" value={form.giveCurrencyId} onChange={(value) => setForm({ ...form, giveCurrencyId: value })} options={[["", "Любая пара"], ...data.currencies.map((currency) => [currency.id, currency.ticker])]} />
        <Select label="Получаю (опциональная пара)" value={form.getCurrencyId} onChange={(value) => setForm({ ...form, getCurrencyId: value })} options={[["", "Любая пара"], ...data.currencies.map((currency) => [currency.id, currency.ticker])]} />
        <label className="text-xs text-neutral-400">Комиссия, %<Input required type="number" min="0" max="100" step="0.01" value={form.feePercent} onChange={(event) => setForm({ ...form, feePercent: event.target.value })} className="mt-1 border-neutral-700 bg-neutral-950 text-white" /></label>
        <Button type="submit" disabled={busy === "form"} className="self-end">{busy === "form" ? <Loader2 className="animate-spin" /> : editingId ? <Save /> : <Plus />}{editingId ? "Сохранить" : "Добавить"}</Button>
      </div>
      <p className="text-xs text-neutral-500">Порядок: город + пара → город + валюта → страна + пара → страна + валюта → базовая валюта → 0%.</p>
    </form>

    <section className="rounded-xl border border-neutral-800 bg-neutral-900/60 p-4"><h2 className="mb-3 font-semibold text-white">Проверка расчёта</h2><div className="grid gap-3 md:grid-cols-6"><Input type="number" value={simulator.amount} onChange={(event) => setSimulator({ ...simulator, amount: event.target.value })} className="border-neutral-700 bg-neutral-950 text-white" placeholder="Сумма" /><Select value={simulator.giveId} onChange={(value) => setSimulator({ ...simulator, giveId: value })} options={data.currencies.map((currency) => [currency.id, `Отдаю ${currency.ticker}`])} /><Select value={simulator.getId} onChange={(value) => setSimulator({ ...simulator, getId: value })} options={data.currencies.map((currency) => [currency.id, `Получаю ${currency.ticker}`])} /><Select value={simulator.countryId} onChange={(value) => setSimulator({ ...simulator, countryId: value, cityId: "" })} options={data.countries.map((country) => [country.id, country.name])} /><Select value={simulator.cityId} onChange={(value) => setSimulator({ ...simulator, cityId: value })} options={simulatorCities.map((city) => [city.id, city.name])} /><div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-200">Итог: {simulation.getAmount} · Комиссия: {simulation.feePercent.toFixed(2)}%<div className="text-xs text-emerald-300/70">GIVE: {simulation.giveCommission.source} · GET: {simulation.getCommission.source}</div></div></div></section>

    <section className="overflow-x-auto rounded-xl border border-neutral-800"><div className="flex min-w-[800px] items-center gap-3 border-b border-neutral-800 bg-neutral-900/70 p-3"><Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Поиск" className="max-w-xs border-neutral-700 bg-neutral-950 text-white" /><select value={filterCountry} onChange={(event) => setFilterCountry(event.target.value)} className="rounded-lg border border-neutral-700 bg-neutral-950 px-2 py-2 text-sm text-white"><option value="">Все страны</option>{data.countries.map((country) => <option key={country.id} value={country.id}>{country.name}</option>)}</select><select value={filterCity} onChange={(event) => setFilterCity(event.target.value)} className="rounded-lg border border-neutral-700 bg-neutral-950 px-2 py-2 text-sm text-white"><option value="">Все города</option>{filteredCities.map((city) => <option key={city.id} value={city.id}>{city.name}</option>)}</select><select value={filterCurrency} onChange={(event) => setFilterCurrency(event.target.value)} className="rounded-lg border border-neutral-700 bg-neutral-950 px-2 py-2 text-sm text-white"><option value="">Все валюты</option>{data.currencies.map((currency) => <option key={currency.id} value={currency.id}>{currency.ticker}</option>)}</select><Button variant="outline" onClick={() => setActiveOnly(!activeOnly)}>{activeOnly ? <ToggleRight /> : <ToggleLeft />} {activeOnly ? "Активные" : "Все"}</Button></div><div className="min-w-[800px]">{rules.map((rule) => <div key={rule.id} className="grid grid-cols-[1.3fr_0.8fr_1.6fr_0.8fr_auto] items-center gap-3 border-b border-neutral-800 p-3 text-sm text-neutral-200 last:border-0"><div>{rule.currency.ticker} <span className="text-xs text-neutral-500">{rule.side}</span></div><div>{rule.feePercent.toFixed(2)}%</div><div className="text-xs text-neutral-400">{rule.city?.name ?? rule.country?.name ?? "Все локации"}{rule.giveCurrency && rule.getCurrency ? ` · ${rule.giveCurrency.ticker} → ${rule.getCurrency.ticker}` : " · любая пара"}</div><div className={rule.isActive ? "text-emerald-300" : "text-neutral-500"}>{rule.isActive ? "Активно" : "Отключено"}</div><div className="flex gap-2"><Button size="sm" variant="outline" onClick={() => editRule(rule)}>Изменить</Button><Button size="sm" variant="ghost" disabled={busy === rule.id} onClick={() => toggle(rule.id)}>{busy === rule.id ? <Loader2 className="animate-spin" /> : rule.isActive ? "Отключить" : "Включить"}</Button></div></div>)}{!rules.length && <p className="p-8 text-center text-sm text-neutral-500">Правила не найдены.</p>}</div></section>
  </div>;
}

function Select({ label, value, onChange, options }: { label?: string; value: string; onChange: (value: string) => void; options: string[][] }) { return <label className="text-xs text-neutral-400">{label}<select value={value} onChange={(event) => onChange(event.target.value)} className="mt-1 w-full rounded-lg border border-neutral-700 bg-neutral-950 px-2 py-2 text-sm text-white">{options.map(([optionValue, text]) => <option key={optionValue} value={optionValue}>{text}</option>)}</select></label>; }
