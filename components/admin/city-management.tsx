"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Pencil, Plus, Save, Search, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createCity, toggleCity, updateCity } from "@/actions/admin/cities";
import { normalizeLocationText } from "@/lib/rates/location-names";

type CountryOption = { id: string; name: string; isActive: boolean };

type CityRow = {
  id: string;
  countryId: string;
  countryName: string;
  name: string;
  nameRu: string | null;
  nameEn: string | null;
  exchangeCode: string | null;
  sortOrder: number;
  isActive: boolean;
  rulesCount: number;
};

type FormState = { countryId: string; name: string; nameRu: string; nameEn: string; exchangeCode: string; sortOrder: string };

const inputClass = "h-9 bg-neutral-950 border-neutral-700 text-white text-sm";
const DEFAULT_SORT_ORDER = "100";
const emptyForm = (countryId = ""): FormState => ({
  countryId,
  name: "",
  nameRu: "",
  nameEn: "",
  exchangeCode: "",
  sortOrder: DEFAULT_SORT_ORDER,
});

export function CityManagement({ countries, cities }: { countries: CountryOption[]; cities: CityRow[] }) {
  const router = useRouter();
  const defaultCountryId = countries.find((c) => c.name === "Україна")?.id ?? countries[0]?.id ?? "";
  const [busy, setBusy] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm(defaultCountryId));
  const [query, setQuery] = useState("");

  const visible = useMemo(() => {
    const q = normalizeLocationText(query);
    if (!q) return cities;
    return cities.filter((city) =>
      [city.name, city.nameRu, city.nameEn, city.exchangeCode, city.countryName].some(
        (value) => value && normalizeLocationText(value).includes(q),
      ),
    );
  }, [cities, query]);

  const withoutCode = cities.filter((c) => c.isActive && !c.exchangeCode);

  async function run(key: string, operation: () => Promise<{ ok: true } | { ok: false; error: string }>, success: string) {
    setBusy(key);
    try {
      const result = await operation();
      if (!result.ok) {
        toast.error(result.error);
        return false;
      }
      toast.success(success);
      router.refresh();
      return true;
    } finally {
      setBusy(null);
    }
  }

  function startEdit(row: CityRow) {
    setEditingId(row.id);
    setForm({
      countryId: row.countryId,
      name: row.name,
      nameRu: row.nameRu ?? "",
      nameEn: row.nameEn ?? "",
      exchangeCode: row.exchangeCode ?? "",
      sortOrder: String(row.sortOrder),
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEdit() {
    setEditingId(null);
    setForm((prev) => emptyForm(prev.countryId));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const sortOrder = Number(form.sortOrder.trim() || DEFAULT_SORT_ORDER);
    const payload = {
      countryId: form.countryId,
      name: form.name,
      nameRu: form.nameRu || null,
      nameEn: form.nameEn || null,
      exchangeCode: form.exchangeCode || null,
      sortOrder: Number.isFinite(sortOrder) ? sortOrder : Number.NaN,
    };
    const saved = editingId
      ? await run("save", () => updateCity(editingId, payload), `${form.name.trim()}: сохранено`)
      : await run("save", () => createCity(payload), `${form.name.trim()} добавлен`);
    if (saved) {
      setEditingId(null);
      setForm((prev) => emptyForm(prev.countryId));
    }
  }

  return (
    <div className="space-y-4">
      {withoutCode.length > 0 && (
        <div className="rounded-lg border border-amber-700/50 bg-amber-950/20 p-3 text-xs text-amber-200">
          Без кода Obmify ({withoutCode.length}): <span className="font-semibold">{withoutCode.map((c) => c.name).join(", ")}</span>.
          В калькуляторе на сайте эти города есть, но наличные в них не попадают в XML-фид.
        </div>
      )}

      <Card className="border-neutral-800 bg-neutral-900/50">
        <CardHeader className="pb-3">
          <CardTitle className="text-base text-white">{editingId ? "Изменить город" : "Добавить город"}</CardTitle>
          <p className="text-xs text-neutral-400">
            Код Obmify берётся из{" "}
            <a
              href="https://www.bestchange.ru/wiki/rates.html"
              target="_blank"
              rel="noreferrer"
              className="text-[#41B4F2] hover:underline"
            >
              справочника городов BestChange
            </a>{" "}
            (KIEV, VINN, HRK). Порядок: чем меньше число, тем выше город в списке; при одинаковом порядке города идут по
            алфавиту. Страну у существующего города поменять нельзя.
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="grid gap-2 md:grid-cols-[160px_1fr_1fr_1fr] lg:grid-cols-[160px_1fr_1fr_1fr_130px_90px_auto]">
            <select
              aria-label="Страна"
              required
              disabled={Boolean(editingId)}
              value={form.countryId}
              onChange={(e) => setForm((p) => ({ ...p, countryId: e.target.value }))}
              className="h-9 rounded-md border border-neutral-700 bg-neutral-950 px-3 text-sm text-white disabled:opacity-60"
            >
              {countries.map((country) => (
                <option key={country.id} value={country.id}>
                  {country.name}{country.isActive ? "" : " (выкл.)"}
                </option>
              ))}
            </select>
            <Input className={inputClass} required aria-label="Название по-украински" placeholder="Назва (укр.): Біла Церква"
                   value={form.name} onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))} />
            <Input className={inputClass} aria-label="Название по-русски" placeholder="Название (рус.): Белая Церковь"
                   value={form.nameRu} onChange={(e) => setForm((p) => ({ ...p, nameRu: e.target.value }))} />
            <Input className={inputClass} aria-label="Название по-английски" placeholder="Name (EN): Bila Tserkva"
                   value={form.nameEn} onChange={(e) => setForm((p) => ({ ...p, nameEn: e.target.value }))} />
            <Input className={`${inputClass} font-mono uppercase`} aria-label="Код Obmify" placeholder="Код Obmify"
                   value={form.exchangeCode} onChange={(e) => setForm((p) => ({ ...p, exchangeCode: e.target.value.toUpperCase() }))} />
            <Input className={inputClass} aria-label="Порядок" type="number" min={0} max={9999} step={1} placeholder="100"
                   value={form.sortOrder} onChange={(e) => setForm((p) => ({ ...p, sortOrder: e.target.value }))} />
            <div className="flex gap-2">
              <Button type="submit" size="sm" disabled={busy === "save"} className="h-9 flex-1 bg-[#7134C2] text-white hover:bg-[#7134C2]/80">
                {busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : editingId ? <Save className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                {editingId ? "Сохранить" : "Добавить"}
              </Button>
              {editingId && (
                <Button type="button" size="sm" variant="outline" className="h-9" onClick={cancelEdit}>
                  <X className="h-4 w-4" /> Отмена
                </Button>
              )}
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="relative max-w-xs">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" />
        <Input className={`${inputClass} pl-9`} aria-label="Поиск города" placeholder="Поиск: город, код, страна"
               value={query} onChange={(e) => setQuery(e.target.value)} />
      </div>

      <div className="overflow-x-auto rounded-lg border border-neutral-800">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="bg-neutral-950/80 text-xs uppercase tracking-wide text-neutral-500">
            <tr>
              <th className="p-3 font-medium">Страна</th>
              <th className="p-3 font-medium">Город</th>
              <th className="p-3 font-medium">Код Obmify</th>
              <th className="p-3 font-medium">Порядок</th>
              <th className="p-3 font-medium">Правил комиссий</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-800 text-neutral-200">
            {visible.length === 0 && (
              <tr><td colSpan={6} className="p-6 text-center text-neutral-500">{cities.length ? "Ничего не найдено." : "Городов пока нет."}</td></tr>
            )}
            {visible.map((row) => (
              <tr key={row.id} className={row.isActive ? "" : "opacity-50"}>
                <td className="p-3 text-xs text-neutral-400">{row.countryName}</td>
                <td className="p-3">
                  <div className="font-semibold text-white">{row.name}</div>
                  <div className="text-xs text-neutral-400">
                    {[row.nameRu ?? "рус. —", row.nameEn ?? "EN —"].join(" · ")}
                  </div>
                  {!row.isActive && <div className="text-xs text-neutral-500">выключен</div>}
                </td>
                <td className="p-3 font-mono text-xs">
                  {row.exchangeCode ?? <span className="font-sans text-amber-300/80">нет, не в фиде</span>}
                </td>
                <td className="p-3 text-xs text-neutral-400">{row.sortOrder}</td>
                <td className="p-3 text-xs text-neutral-400">{row.rulesCount || "—"}</td>
                <td className="p-3">
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="outline" aria-label={`Изменить ${row.name}`} onClick={() => startEdit(row)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button size="sm" variant="outline" disabled={busy === `toggle-${row.id}`}
                            onClick={() => {
                              if (row.isActive && !window.confirm(`Выключить ${row.name}? Город пропадёт из калькулятора и фида, заявки на него создать будет нельзя. Включить можно обратно в любой момент.`)) return;
                              void run(`toggle-${row.id}`, () => toggleCity(row.id, !row.isActive), row.isActive ? `${row.name} выключен` : `${row.name} включён`);
                            }}>
                      {busy === `toggle-${row.id}` && <Loader2 className="h-4 w-4 animate-spin" />}
                      {row.isActive ? "Выключить" : "Включить"}
                    </Button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
