"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  createPaymentRequisite,
  deletePaymentRequisite,
  togglePaymentRequisite,
  updatePaymentRequisite,
} from "@/actions/admin/payment-requisites";
import { REQUEST_STATUS_LABELS } from "@/lib/partners/labels";

type CurrencyOption = { id: string; ticker: string; name: string; isActive: boolean };

type RequisiteRow = {
  id: string;
  currencyId: string;
  currencyTicker: string;
  account: string;
  holderName: string | null;
  instructions: string | null;
  label: string | null;
  isActive: boolean;
  timesAssigned: number;
  lastAssignedAt: string | null;
  lastRequest: { id: string; number: number; status: string } | null;
};

type FormState = { currencyId: string; account: string; holderName: string; instructions: string; label: string };

const inputClass = "h-9 bg-neutral-950 border-neutral-700 text-white text-sm";
const emptyForm = (currencyId = ""): FormState => ({ currencyId, account: "", holderName: "", instructions: "", label: "" });

function formatDate(value: string | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("ru-RU", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

export function PaymentRequisitesManagement({ currencies, requisites }: { currencies: CurrencyOption[]; requisites: RequisiteRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm(currencies[0]?.id));

  const activeByCurrency = new Map<string, number>();
  for (const row of requisites) if (row.isActive) activeByCurrency.set(row.currencyId, (activeByCurrency.get(row.currencyId) ?? 0) + 1);
  const withoutRequisites = currencies.filter((c) => c.isActive && !activeByCurrency.has(c.id));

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

  function startEdit(row: RequisiteRow) {
    setEditingId(row.id);
    setForm({
      currencyId: row.currencyId,
      account: row.account,
      holderName: row.holderName ?? "",
      instructions: row.instructions ?? "",
      label: row.label ?? "",
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelEdit() {
    setEditingId(null);
    setForm((prev) => emptyForm(prev.currencyId));
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const payload = {
      currencyId: form.currencyId,
      account: form.account,
      holderName: form.holderName || null,
      instructions: form.instructions || null,
      label: form.label || null,
    };
    const saved = editingId
      ? await run("save", () => updatePaymentRequisite(editingId, payload), "Реквизиты сохранены")
      : await run("save", () => createPaymentRequisite(payload), "Реквизиты добавлены");
    if (saved) {
      setEditingId(null);
      setForm((prev) => emptyForm(prev.currencyId));
    }
  }

  if (currencies.length === 0) {
    return (
      <Card className="border-neutral-800 bg-neutral-900/50">
        <CardContent className="p-6 text-sm text-neutral-400">
          Нет валют категории «Платёжка». Задайте категорию валютам Wise, Revolut, PayPal и т.п. в разделе{" "}
          <Link href="/admin/calculator" className="text-cyan-300 hover:underline">Комиссии</Link>.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {withoutRequisites.length > 0 && (
        <div className="rounded-lg border border-amber-700/50 bg-amber-950/20 p-3 text-xs text-amber-200">
          Без активных реквизитов: <span className="font-semibold">{withoutRequisites.map((c) => c.ticker).join(", ")}</span>.
          Заявки с этими валютами приходят как «Новые», реквизиты клиенту отправляете вручную в Telegram.
        </div>
      )}

      <Card className="border-neutral-800 bg-neutral-900/50">
        <CardHeader className="pb-3">
          <CardTitle className="text-base text-white">{editingId ? "Изменить реквизиты" : "Добавить реквизиты"}</CardTitle>
          <p className="text-xs text-neutral-400">
            Клиент увидит реквизиты, получателя и подсказку. Подпись видна только менеджерам. Уже выданные заявкам реквизиты
            не меняются: у заявки хранится их копия.
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="grid gap-2 md:grid-cols-[160px_1fr_1fr]">
            <select
              aria-label="Валюта"
              required
              value={form.currencyId}
              onChange={(e) => setForm((p) => ({ ...p, currencyId: e.target.value }))}
              className="h-9 rounded-md border border-neutral-700 bg-neutral-950 px-3 text-sm text-white"
            >
              {currencies.map((currency) => (
                <option key={currency.id} value={currency.id}>
                  {currency.ticker}{currency.isActive ? "" : " (выкл.)"}
                </option>
              ))}
            </select>
            <Input className={`${inputClass} font-mono`} required placeholder="Карта, IBAN, email или @tag"
                   value={form.account} onChange={(e) => setForm((p) => ({ ...p, account: e.target.value }))} />
            <Input className={inputClass} placeholder="Получатель (как в банке)"
                   value={form.holderName} onChange={(e) => setForm((p) => ({ ...p, holderName: e.target.value }))} />
            <textarea
              aria-label="Подсказка клиенту"
              placeholder="Подсказка клиенту (необязательно): только Friends & Family, в комментарии номер заявки…"
              value={form.instructions}
              maxLength={500}
              rows={2}
              onChange={(e) => setForm((p) => ({ ...p, instructions: e.target.value }))}
              className="rounded-md border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-white placeholder:text-neutral-500 md:col-span-2"
            />
            <div className="flex flex-col gap-2">
              <Input className={inputClass} placeholder="Подпись для себя (Wise Ивана…)"
                     value={form.label} onChange={(e) => setForm((p) => ({ ...p, label: e.target.value }))} />
              <div className="flex gap-2">
                <Button type="submit" size="sm" disabled={busy === "save"} className="flex-1 bg-[#7134C2] text-white hover:bg-[#7134C2]/80">
                  {busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : editingId ? <Save className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                  {editingId ? "Сохранить" : "Добавить"}
                </Button>
                {editingId && (
                  <Button type="button" size="sm" variant="outline" onClick={cancelEdit}>
                    <X className="h-4 w-4" /> Отмена
                  </Button>
                )}
              </div>
            </div>
          </form>
        </CardContent>
      </Card>

      <div className="overflow-x-auto rounded-lg border border-neutral-800">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="bg-neutral-950/80 text-xs uppercase tracking-wide text-neutral-500">
            <tr>
              <th className="p-3 font-medium">Валюта</th>
              <th className="p-3 font-medium">Реквизиты</th>
              <th className="p-3 font-medium">Подсказка клиенту</th>
              <th className="p-3 font-medium">Выдано</th>
              <th className="p-3 font-medium">Последняя заявка</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-800 text-neutral-200">
            {requisites.length === 0 && (
              <tr><td colSpan={6} className="p-6 text-center text-neutral-500">Реквизитов пока нет.</td></tr>
            )}
            {requisites.map((row) => (
              <tr key={row.id} className={row.isActive ? "" : "opacity-50"}>
                <td className="p-3 font-semibold text-white">
                  {row.currencyTicker}
                  {!row.isActive && <div className="text-xs font-normal text-neutral-500">выключены</div>}
                </td>
                <td className="p-3">
                  <div className="font-mono text-xs break-all">{row.account}</div>
                  <div className="text-xs text-neutral-400">{[row.holderName, row.label ? `«${row.label}»` : null].filter(Boolean).join(" · ") || "—"}</div>
                </td>
                <td className="max-w-xs p-3 text-xs whitespace-pre-line text-neutral-400">{row.instructions ?? "—"}</td>
                <td className="p-3 text-xs text-neutral-400">
                  {row.timesAssigned} раз
                  <div className="text-neutral-500">{formatDate(row.lastAssignedAt)}</div>
                </td>
                <td className="p-3 text-xs">
                  {row.lastRequest ? (
                    <Link href={`/admin/requests/${row.lastRequest.id}`} className="text-cyan-300 hover:underline">
                      #{row.lastRequest.number} · {REQUEST_STATUS_LABELS[row.lastRequest.status] ?? row.lastRequest.status}
                    </Link>
                  ) : "—"}
                </td>
                <td className="p-3">
                  <div className="flex justify-end gap-2">
                    <Button size="sm" variant="outline" aria-label="Изменить" onClick={() => startEdit(row)}>
                      <Pencil className="h-4 w-4" />
                    </Button>
                    <Button size="sm" variant="outline" disabled={busy === `toggle-${row.id}`}
                            onClick={() => run(`toggle-${row.id}`, () => togglePaymentRequisite(row.id), row.isActive ? "Реквизиты выключены" : "Реквизиты включены")}>
                      {row.isActive ? "Выключить" : "Включить"}
                    </Button>
                    <Button size="sm" variant="outline" aria-label="Удалить" disabled={busy === `delete-${row.id}`}
                            className="text-red-400 hover:text-red-300"
                            onClick={() => {
                              if (window.confirm(`Удалить реквизиты ${row.currencyTicker} ${row.account}? Новым заявкам они выдаваться не будут, у старых заявок копия останется.`)) {
                                void run(`delete-${row.id}`, () => deletePaymentRequisite(row.id), "Реквизиты удалены");
                              }
                            }}>
                      <Trash2 className="h-4 w-4" />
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
