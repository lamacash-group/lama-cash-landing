"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Loader2, Plus } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { createDepositAddress, releaseDepositAddress, toggleDepositAddress } from "@/actions/admin/deposit-addresses";
import { REQUEST_STATUS_LABELS } from "@/lib/partners/labels";
import { DEPOSIT_SOURCE_LABELS } from "@/lib/payments/deposit-labels";

type AddressRow = {
  id: string;
  network: string;
  address: string;
  memo: string | null;
  label: string | null;
  isReusable: boolean;
  source: string;
  externalCurrency: string | null;
  isActive: boolean;
  timesAssigned: number;
  lastAssignedAt: string | null;
  lockedByRequestId: string | null;
  lastRequest: { id: string; number: number; status: string } | null;
};

const inputClass = "h-9 bg-neutral-950 border-neutral-700 text-white text-sm";

export function DepositAddressesManagement({ addresses }: { addresses: AddressRow[] }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [form, setForm] = useState({ network: "TRC20", address: "", memo: "", label: "", isReusable: true });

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

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    const created = await run(
      "create",
      () => createDepositAddress({ ...form, memo: form.memo || null, label: form.label || null }),
      "Адрес добавлен",
    );
    if (created) setForm((prev) => ({ ...prev, address: "", memo: "", label: "" }));
  }

  return (
    <div className="space-y-4">
      <Card className="border-neutral-800 bg-neutral-900/50">
        <CardHeader className="pb-3">
          <CardTitle className="text-base text-white">Добавить адрес</CardTitle>
          <p className="text-xs text-neutral-400">
            Сеть указывается так же, как у валюты: TRC20 для USDT TRC20 и TRX, ERC20 для USDT ERC20 и ETH, BTC для биткоина.
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleCreate} className="grid gap-2 md:grid-cols-[120px_1fr_140px_180px_auto_auto] md:items-center">
            <Input className={inputClass} required placeholder="TRC20" value={form.network} onChange={(e) => setForm((p) => ({ ...p, network: e.target.value.toUpperCase() }))} />
            <Input className={`${inputClass} font-mono`} required placeholder="Адрес кошелька" value={form.address} onChange={(e) => setForm((p) => ({ ...p, address: e.target.value.trim() }))} />
            <Input className={inputClass} placeholder="Memo (если нужен)" value={form.memo} onChange={(e) => setForm((p) => ({ ...p, memo: e.target.value }))} />
            <Input className={inputClass} placeholder="Подпись (тестовый, Binance…)" value={form.label} onChange={(e) => setForm((p) => ({ ...p, label: e.target.value }))} />
            <label className="flex items-center gap-2 text-xs text-neutral-300 whitespace-nowrap">
              <input type="checkbox" className="h-4 w-4 accent-[#5EF6BA]" checked={form.isReusable} onChange={(e) => setForm((p) => ({ ...p, isReusable: e.target.checked }))} />
              Общий
            </label>
            <Button type="submit" size="sm" disabled={busy === "create"} className="bg-[#7134C2] text-white hover:bg-[#7134C2]/80">
              {busy === "create" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              Добавить
            </Button>
          </form>
        </CardContent>
      </Card>

      <div className="overflow-x-auto rounded-lg border border-neutral-800">
        <table className="w-full min-w-[860px] text-left text-sm">
          <thead className="bg-neutral-950/80 text-xs uppercase tracking-wide text-neutral-500">
            <tr>
              <th className="p-3 font-medium">Сеть</th>
              <th className="p-3 font-medium">Источник</th>
              <th className="p-3 font-medium">Адрес</th>
              <th className="p-3 font-medium">Тип</th>
              <th className="p-3 font-medium">Выдан</th>
              <th className="p-3 font-medium">Последняя заявка</th>
              <th className="p-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-800 text-neutral-200">
            {addresses.length === 0 && (
              <tr><td colSpan={7} className="p-6 text-center text-neutral-500">Адресов пока нет. Без них заявки с оплатой криптой создаются без адреса, реквизиты отправляет оператор.</td></tr>
            )}
            {addresses.map((row) => (
              <tr key={row.id} className={row.isActive ? "" : "opacity-50"}>
                <td className="p-3 font-semibold text-white">{row.network}</td>
                <td className="p-3 text-xs">
                  <span className={row.source === "WESTWALLET" ? "text-emerald-300" : row.source === "WESTWALLET_MOCK" ? "text-amber-300" : "text-neutral-300"}>
                    {DEPOSIT_SOURCE_LABELS[row.source] ?? row.source}
                  </span>
                  {row.externalCurrency && <div className="text-neutral-500">{row.externalCurrency}</div>}
                </td>
                <td className="p-3">
                  <div className="font-mono text-xs break-all">{row.address}</div>
                  <div className="text-xs text-neutral-500">{[row.label, row.memo ? `memo ${row.memo}` : null].filter(Boolean).join(" · ")}</div>
                </td>
                <td className="p-3 text-xs">
                  {row.isReusable ? <span className="text-amber-300">Общий</span> : row.lockedByRequestId ? <span className="text-neutral-400">Занят</span> : <span className="text-emerald-300">Свободен</span>}
                </td>
                <td className="p-3 text-xs text-neutral-400">{row.timesAssigned} раз</td>
                <td className="p-3 text-xs">
                  {row.lastRequest ? (
                    <Link href={`/admin/requests/${row.lastRequest.id}`} className="text-cyan-300 hover:underline">
                      #{row.lastRequest.number} · {REQUEST_STATUS_LABELS[row.lastRequest.status] ?? row.lastRequest.status}
                    </Link>
                  ) : "—"}
                </td>
                <td className="p-3">
                  <div className="flex justify-end gap-2">
                    {!row.isReusable && row.lockedByRequestId && (
                      <Button size="sm" variant="outline" disabled={busy === `release-${row.id}`} onClick={() => run(`release-${row.id}`, () => releaseDepositAddress(row.id), "Адрес возвращён в пул")}>
                        Освободить
                      </Button>
                    )}
                    <Button size="sm" variant="outline" disabled={busy === `toggle-${row.id}`} onClick={() => run(`toggle-${row.id}`, () => toggleDepositAddress(row.id), row.isActive ? "Адрес выключен" : "Адрес включён")}>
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
