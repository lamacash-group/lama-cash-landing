"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2, Plus, Save } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  applyWestWalletMinDeposits,
  createCalculatorCurrency,
  updateCityExchangeCode,
  updateCurrencySettings,
} from "@/actions/admin/calculator";
import type { CalculatorAdminData } from "@/lib/rates/calculator-types";
import { FEED_PARAMS, FEED_PARAM_META, sanitizeFeedParams } from "@/lib/rates/feed-params";

type AdminCurrency = CalculatorAdminData["currencies"][number];
type AdminCity = CalculatorAdminData["cities"][number];

type RowState = {
  rateTicker: string;
  network: string;
  exchangeCode: string;
  minAmount: string;
  maxAmount: string;
  reserve: string;
  feedParams: string[];
  isActive: boolean;
};

const categoryLabels: Record<string, string> = { CRYPTO: "Крипта", CASH: "Наличные", PAYMENT: "Платёжка" };

/** В БД минимум ниже депозита WestWallet (или пуст): в форме сразу подставлен минимум WestWallet, его нужно сохранить. */
function belowDepositFloor(c: AdminCurrency): boolean {
  return c.minDeposit !== null && (c.minAmount === null || c.minAmount < c.minDeposit);
}

function toRow(c: AdminCurrency): RowState {
  return {
    rateTicker: c.rateTicker ?? "",
    network: c.network ?? "",
    exchangeCode: c.exchangeCode ?? "",
    minAmount: (belowDepositFloor(c) ? c.minDeposit : c.minAmount)?.toString() ?? "",
    maxAmount: c.maxAmount?.toString() ?? "",
    reserve: c.reserve?.toString() ?? "",
    feedParams: sanitizeFeedParams(c.feedParams),
    isActive: c.isActive,
  };
}

function textOrNull(value: string): string | null {
  const v = value.trim();
  return v ? v : null;
}

/** "" → null (без ограничения); иначе число. undefined = ошибка ввода. */
function amountOrNull(value: string): number | null | undefined {
  const v = value.trim().replace(/\s/g, "").replace(",", ".");
  if (!v) return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : undefined;
}

const cellInput = "h-8 bg-neutral-950 border-neutral-700 text-white text-xs px-2";

export function CurrencySettingsManagement({
  currencies,
  cities,
}: {
  currencies: AdminCurrency[];
  cities: AdminCity[];
}) {
  const router = useRouter();
  const [rows, setRows] = useState<Record<string, RowState>>(() =>
    Object.fromEntries(currencies.map((c) => [c.id, toRow(c)])),
  );
  const [cityCodes, setCityCodes] = useState<Record<string, string>>(() =>
    Object.fromEntries(cities.map((c) => [c.id, c.exchangeCode ?? ""])),
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [newCurrency, setNewCurrency] = useState({
    ticker: "",
    name: "",
    assetCategory: "CRYPTO" as "CRYPTO" | "CASH" | "PAYMENT",
    rateTicker: "",
    network: "",
    exchangeCode: "",
    copyIconFromId: "",
  });

  // Валюта, добавленная после монтирования, ещё не имеет строки в state: берём значения из props
  const rowOf = (c: AdminCurrency) => rows[c.id] ?? toRow(c);
  const isDirty = (c: AdminCurrency) => belowDepositFloor(c) || JSON.stringify(rowOf(c)) !== JSON.stringify(toRow(c));
  const patchRow = (c: AdminCurrency, patch: Partial<RowState>) =>
    setRows((prev) => ({ ...prev, [c.id]: { ...(prev[c.id] ?? toRow(c)), ...patch } }));

  async function saveCurrency(c: AdminCurrency) {
    const row = rowOf(c);
    const minAmount = amountOrNull(row.minAmount);
    const maxAmount = amountOrNull(row.maxAmount);
    const reserve = amountOrNull(row.reserve);
    if (minAmount === undefined || maxAmount === undefined || reserve === undefined) {
      toast.error(`${c.ticker}: мин, макс и резерв должны быть неотрицательными числами или пустыми`);
      return;
    }
    // minDeposit посчитан по сохранённым тикеру курса и сети. Если их меняют, минимум WestWallet может стать
    // другим: тогда решает сервер, он считает по новым значениям.
    const sameMapping = textOrNull(row.rateTicker) === c.rateTicker && textOrNull(row.network) === c.network;
    if (sameMapping && c.minDeposit !== null && (minAmount === null || minAmount < c.minDeposit)) {
      toast.error(`${c.ticker}: минимум не может быть меньше минимального депозита WestWallet (${c.minDeposit})`);
      return;
    }
    setBusy(`currency-${c.id}`);
    try {
      const result = await updateCurrencySettings({
        currencyId: c.id,
        rateTicker: textOrNull(row.rateTicker),
        network: textOrNull(row.network),
        exchangeCode: textOrNull(row.exchangeCode),
        minAmount,
        maxAmount,
        reserve,
        feedParams: row.feedParams,
        isActive: row.isActive,
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`${c.ticker}: настройки сохранены`);
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  async function applyMinDeposits() {
    setBusy("min-deposits");
    try {
      const result = await applyWestWalletMinDeposits();
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      if (result.changed.length) toast.success(`Минимумы обновлены: ${result.changed.map((x) => `${x.ticker} → ${x.minAmount}`).join(", ")}`);
      if (result.conflicts.length) {
        toast.error(`Не изменены, максимум меньше минимума WestWallet: ${result.conflicts.join(", ")}. Поднимите максимум вручную.`);
      }
      if (!result.changed.length && !result.conflicts.length) toast.success("Все минимумы уже не ниже WestWallet");
      // Сбрасываем только обновлённые строки: несохранённые правки в остальных остаются
      const changedIds = new Set(result.changed.map((x) => x.id));
      setRows((prev) => Object.fromEntries(Object.entries(prev).filter(([id]) => !changedIds.has(id))));
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  async function saveCity(city: AdminCity) {
    setBusy(`city-${city.id}`);
    try {
      const result = await updateCityExchangeCode({ cityId: city.id, exchangeCode: textOrNull(cityCodes[city.id] ?? "") });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`${city.name}: код сохранён`);
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    setBusy("create");
    try {
      const result = await createCalculatorCurrency({
        ticker: newCurrency.ticker,
        name: newCurrency.name,
        assetCategory: newCurrency.assetCategory,
        rateTicker: textOrNull(newCurrency.rateTicker),
        network: textOrNull(newCurrency.network),
        exchangeCode: textOrNull(newCurrency.exchangeCode),
        copyIconFromId: textOrNull(newCurrency.copyIconFromId),
      });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success(`Валюта ${newCurrency.ticker.toUpperCase()} добавлена`);
      setNewCurrency({ ticker: "", name: "", assetCategory: "CRYPTO", rateTicker: "", network: "", exchangeCode: "", copyIconFromId: "" });
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-4">
      <Card className="border-neutral-800 bg-neutral-900/50">
        <CardHeader className="pb-3 flex flex-col md:flex-row md:items-start justify-between gap-3">
          <div>
            <CardTitle className="text-white text-base">Сети, коды Obmify, лимиты и резервы</CardTitle>
            <p className="text-xs text-neutral-400 mt-1 max-w-3xl">
              Мин и макс задаются в единицах валюты и действуют на обе стороны: и на сумму «Отдаю», и на сумму «Получаю».
              Резерв ограничивает, сколько этой валюты клиент может получить. Пустое поле означает «без ограничения».
              Для крипты минимум не может быть ниже минимального депозита WestWallet (подпись «WestWallet ≥ …» под полем):
              меньший платёж процессинг не зачислит, и сайт всё равно применяет этот минимум.
              Калькулятор /rates и сервер проверяют лимиты одной функцией. В XML-фид попадают только валюты с кодом Obmify.
              Метки фида: <span className="text-neutral-300">manual</span> ставится всегда, остальные добавляются к направлениям с этой валютой
              (cardverify только когда валюту отдают, delivery только когда получают).
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {currencies.some(belowDepositFloor) && (
              <Button
                size="sm"
                disabled={busy === "min-deposits"}
                onClick={applyMinDeposits}
                className="h-8 bg-amber-500/90 hover:bg-amber-500 text-black text-xs"
                title="Поднять минимум до минимального депозита WestWallet у всех валют, где он ниже или пуст"
              >
                {busy === "min-deposits" && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" />}
                Применить минимумы WestWallet
              </Button>
            )}
            <a href="/export/rates.xml" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-[#41B4F2] hover:underline">
              rates.xml <ExternalLink className="h-3 w-3" />
            </a>
            <a href="/api/exchange-directions" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-[#41B4F2] hover:underline">
              JSON <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </CardHeader>
        <CardContent>
          <div className="overflow-x-auto rounded-lg border border-neutral-800">
            <table className="w-full text-xs text-left">
              <thead className="bg-neutral-950/80 text-neutral-400">
                <tr>
                  <th className="p-2 font-medium">Валюта</th>
                  <th className="p-2 font-medium">Код Obmify</th>
                  <th className="p-2 font-medium">Тикер курса</th>
                  <th className="p-2 font-medium">Сеть</th>
                  <th className="p-2 font-medium">Мин</th>
                  <th className="p-2 font-medium">Макс</th>
                  <th className="p-2 font-medium">Резерв</th>
                  <th className="p-2 font-medium">Метки фида</th>
                  <th className="p-2 font-medium">Активна</th>
                  <th className="p-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800">
                {currencies.map((c) => {
                  const row = rowOf(c);
                  const dirty = isDirty(c);
                  return (
                    <tr key={c.id} className={c.isActive ? "" : "opacity-60"}>
                      <td className="p-2 whitespace-nowrap">
                        <div className="font-semibold text-white">{c.ticker}</div>
                        <div className="text-neutral-500">{c.name} · {categoryLabels[c.assetCategory] ?? c.assetCategory}</div>
                      </td>
                      <td className="p-2 min-w-28">
                        <Input className={cellInput} value={row.exchangeCode} placeholder="USDTTRC20" onChange={(e) => patchRow(c, { exchangeCode: e.target.value.toUpperCase() })} />
                      </td>
                      <td className="p-2 min-w-20">
                        <Input className={cellInput} value={row.rateTicker} placeholder={c.ticker} onChange={(e) => patchRow(c, { rateTicker: e.target.value.toUpperCase() })} />
                      </td>
                      <td className="p-2 min-w-20">
                        <Input className={cellInput} value={row.network} placeholder="—" onChange={(e) => patchRow(c, { network: e.target.value.toUpperCase() })} />
                      </td>
                      <td className="p-2 min-w-24">
                        <Input className={cellInput} inputMode="decimal" value={row.minAmount} placeholder="∞" onChange={(e) => patchRow(c, { minAmount: e.target.value })} />
                        {c.minDeposit !== null && (
                          <div
                            className={`mt-1 text-[10px] whitespace-nowrap ${belowDepositFloor(c) ? "text-amber-400" : "text-neutral-500"}`}
                            title="Минимальный депозит WestWallet: меньший платёж процессинг не зачислит"
                          >
                            WestWallet ≥ {c.minDeposit}
                            {belowDepositFloor(c) && " · сохраните"}
                          </div>
                        )}
                      </td>
                      <td className="p-2 min-w-24">
                        <Input className={cellInput} inputMode="decimal" value={row.maxAmount} placeholder="∞" onChange={(e) => patchRow(c, { maxAmount: e.target.value })} />
                      </td>
                      <td className="p-2 min-w-24">
                        <Input className={cellInput} inputMode="decimal" value={row.reserve} placeholder="не задан" onChange={(e) => patchRow(c, { reserve: e.target.value })} />
                      </td>
                      <td className="p-2 min-w-44">
                        <div className="flex flex-wrap gap-1">
                          {FEED_PARAMS.map((param) => {
                            const on = row.feedParams.includes(param);
                            return (
                              <button
                                key={param}
                                type="button"
                                title={FEED_PARAM_META[param].hint}
                                aria-pressed={on}
                                onClick={() => patchRow(c, {
                                  feedParams: sanitizeFeedParams(on ? row.feedParams.filter((p) => p !== param) : [...row.feedParams, param]),
                                })}
                                className={`rounded border px-1.5 py-0.5 text-[10px] cursor-pointer ${on ? "border-[#5EF6BA]/60 bg-[#5EF6BA]/10 text-[#5EF6BA]" : "border-neutral-700 text-neutral-500 hover:text-neutral-300"}`}
                              >
                                {FEED_PARAM_META[param].label}
                              </button>
                            );
                          })}
                        </div>
                      </td>
                      <td className="p-2 text-center">
                        <input type="checkbox" className="h-4 w-4 accent-[#5EF6BA] cursor-pointer" checked={row.isActive} onChange={(e) => patchRow(c, { isActive: e.target.checked })} />
                      </td>
                      <td className="p-2">
                        <Button
                          size="sm"
                          disabled={!dirty || busy === `currency-${c.id}`}
                          onClick={() => saveCurrency(c)}
                          className="h-8 bg-[#7134C2] hover:bg-[#7134C2]/80 text-white text-xs"
                        >
                          {busy === `currency-${c.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="border-neutral-800 bg-neutral-900/50">
          <CardHeader className="pb-3">
            <CardTitle className="text-white text-base">Новая позиция валюты</CardTitle>
            <p className="text-xs text-neutral-400 mt-1">
              Например, USDT ERC20: тикер USDTERC20, тикер курса USDT, сеть ERC20, код Obmify USDTERC20.
              Комиссии для новой позиции настраиваются отдельно, по умолчанию действуют базовые категории.
            </p>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="grid grid-cols-2 gap-2 text-xs">
              <Input className={cellInput} required placeholder="Тикер (USDTERC20)" value={newCurrency.ticker} onChange={(e) => setNewCurrency((p) => ({ ...p, ticker: e.target.value.toUpperCase() }))} />
              <Input className={cellInput} required placeholder="Название (Tether ERC20)" value={newCurrency.name} onChange={(e) => setNewCurrency((p) => ({ ...p, name: e.target.value }))} />
              <select
                className="h-8 rounded-md bg-neutral-950 border border-neutral-700 text-white px-2"
                value={newCurrency.assetCategory}
                onChange={(e) => setNewCurrency((p) => ({ ...p, assetCategory: e.target.value as "CRYPTO" | "CASH" | "PAYMENT" }))}
              >
                <option value="CRYPTO">Крипта</option>
                <option value="CASH">Наличные</option>
                <option value="PAYMENT">Платёжка</option>
              </select>
              <Input className={cellInput} placeholder="Код Obmify" value={newCurrency.exchangeCode} onChange={(e) => setNewCurrency((p) => ({ ...p, exchangeCode: e.target.value.toUpperCase() }))} />
              <Input className={cellInput} placeholder="Тикер курса (USDT)" value={newCurrency.rateTicker} onChange={(e) => setNewCurrency((p) => ({ ...p, rateTicker: e.target.value.toUpperCase() }))} />
              <Input className={cellInput} placeholder="Сеть (ERC20)" value={newCurrency.network} onChange={(e) => setNewCurrency((p) => ({ ...p, network: e.target.value.toUpperCase() }))} />
              <select
                className="h-8 rounded-md bg-neutral-950 border border-neutral-700 text-white px-2 col-span-2"
                value={newCurrency.copyIconFromId}
                onChange={(e) => setNewCurrency((p) => ({ ...p, copyIconFromId: e.target.value }))}
              >
                <option value="">Иконка: без иконки</option>
                {currencies.map((c) => (
                  <option key={c.id} value={c.id}>Иконка как у {c.ticker}</option>
                ))}
              </select>
              <div className="col-span-2 flex justify-end">
                <Button type="submit" size="sm" disabled={busy === "create"} className="bg-[#7134C2] hover:bg-[#7134C2]/80 text-white text-xs">
                  {busy === "create" ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <Plus className="h-3.5 w-3.5 mr-1.5" />}
                  Добавить валюту
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card className="border-neutral-800 bg-neutral-900/50">
          <CardHeader className="pb-3">
            <CardTitle className="text-white text-base">Коды городов Obmify</CardTitle>
            <p className="text-xs text-neutral-400 mt-1">
              Наличные попадают в фид отдельной строкой на каждый город с кодом. Этот же код принимают ссылки
              вида <span className="text-neutral-300">/rates?to=CASHUSD_C_KIEV</span> или <span className="text-neutral-300">?city=KIEV</span>.
            </p>
          </CardHeader>
          <CardContent className="space-y-1.5">
            {cities.map((city) => {
              const dirty = (cityCodes[city.id] ?? "") !== (city.exchangeCode ?? "");
              return (
                <div key={city.id} className="flex items-center gap-2 text-xs">
                  <span className="w-40 truncate text-neutral-300">{city.country.name}, {city.name}</span>
                  <Input
                    className={`${cellInput} flex-1`}
                    value={cityCodes[city.id] ?? ""}
                    placeholder="KIEV"
                    onChange={(e) => setCityCodes((p) => ({ ...p, [city.id]: e.target.value.toUpperCase() }))}
                  />
                  <Button
                    size="sm"
                    disabled={!dirty || busy === `city-${city.id}`}
                    onClick={() => saveCity(city)}
                    className="h-8 bg-[#7134C2] hover:bg-[#7134C2]/80 text-white text-xs"
                  >
                    {busy === `city-${city.id}` ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Save className="h-3.5 w-3.5" />}
                  </Button>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
