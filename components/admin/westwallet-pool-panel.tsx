"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, RefreshCw, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { syncWestWalletNowAction, topUpWestWalletPoolAction } from "@/actions/admin/westwallet";

export type WestWalletPoolView = {
  mode: "off" | "mock" | "live";
  ready: boolean;
  issues: string[];
  proxy: boolean;
  ipn: boolean;
  minFree: number;
  target: number;
  tolerancePercent: string;
  stats: Array<{ ticker: string; chain: string; currencies: string[]; free: number; assigned: number }>;
  /** Тикеры, которые WestWallet реально принимает (live): null — не проверялось. */
  remote: { active: string[]; error: string | null } | null;
};

const MODE_LABELS: Record<WestWalletPoolView["mode"], string> = {
  off: "выключен",
  mock: "mock (фейковые адреса, для разработки)",
  live: "live",
};

export function WestWalletPoolPanel({ view }: { view: WestWalletPoolView }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);

  async function run(key: string, operation: () => Promise<{ ok: true; message?: string } | { ok: false; error: string }>) {
    setBusy(key);
    try {
      const result = await operation();
      if (!result.ok) toast.error(result.error);
      else toast.success(result.message ?? "Готово");
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <Card className="border-neutral-800 bg-neutral-900/50">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 pb-3">
        <div className="space-y-1">
          <CardTitle className="text-base text-white">WestWallet</CardTitle>
          <p className="text-xs text-neutral-400">
            Режим: <span className={view.mode === "live" ? "text-emerald-300" : view.mode === "mock" ? "text-amber-300" : "text-neutral-300"}>{MODE_LABELS[view.mode]}</span>
            {view.mode !== "off" && <> · прокси: {view.proxy ? "да" : "нет (напрямую)"} · IPN: {view.ipn ? "да" : "нет, только сверка"} · допуск суммы ±{view.tolerancePercent}%</>}
          </p>
          <p className="text-xs text-neutral-500">
            Пул поддерживается автоматически: если свободных адресов меньше {view.minFree}, сверка по расписанию догенерирует до {view.target}.
          </p>
          {view.issues.map((issue) => <p key={issue} className="text-xs text-amber-300">⚠ {issue}</p>)}
          {view.remote?.error && <p className="text-xs text-red-300">Не удалось получить список валют WestWallet: {view.remote.error}</p>}
        </div>
        {view.ready && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" disabled={busy !== null} onClick={() => run("sync", syncWestWalletNowAction)}>
              {busy === "sync" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
              Сверить платежи
            </Button>
            <Button size="sm" disabled={busy !== null} onClick={() => run("topup", topUpWestWalletPoolAction)} className="bg-[#7134C2] text-white hover:bg-[#7134C2]/80">
              {busy === "topup" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
              Догенерировать адреса
            </Button>
          </div>
        )}
      </CardHeader>
      {view.mode !== "off" && (
        <CardContent>
          <div className="overflow-x-auto rounded-lg border border-neutral-800">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="bg-neutral-950/80 text-xs uppercase tracking-wide text-neutral-500">
                <tr>
                  <th className="p-3 font-medium">Тикер WestWallet</th>
                  <th className="p-3 font-medium">Сеть</th>
                  <th className="p-3 font-medium">Валюты калькулятора</th>
                  <th className="p-3 font-medium">Свободно</th>
                  <th className="p-3 font-medium">Выдано</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-800 text-neutral-200">
                {view.stats.length === 0 && (
                  <tr><td colSpan={5} className="p-4 text-center text-xs text-neutral-500">Нет активных крипто-валют, которые принимает WestWallet.</td></tr>
                )}
                {view.stats.map((row) => {
                  const inactive = view.remote && !view.remote.error && !view.remote.active.includes(row.ticker);
                  return (
                    <tr key={row.ticker}>
                      <td className="p-3 font-semibold text-white">
                        {row.ticker}
                        {inactive && <div className="text-xs font-normal text-red-300">не принимается WestWallet</div>}
                      </td>
                      <td className="p-3 text-xs">{row.chain}</td>
                      <td className="p-3 text-xs text-neutral-400">{row.currencies.join(", ")}</td>
                      <td className={`p-3 font-semibold ${row.free < view.minFree ? "text-amber-300" : "text-emerald-300"}`}>{row.free}</td>
                      <td className="p-3 text-neutral-400">{row.assigned}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </CardContent>
      )}
    </Card>
  );
}
