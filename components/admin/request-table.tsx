"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AlertTriangle, ArrowRight, Search } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import type { getRequests } from "@/lib/requests";

type RequestRow = Awaited<ReturnType<typeof getRequests>>[number];

const statusLabels: Record<RequestRow["status"], string> = {
  NEW: "Новая",
  IN_PROGRESS: "В работе",
  COMPLETED: "Выполнена",
  REJECTED: "Отклонена",
};

export function RequestTable({ initialRequests }: { initialRequests: RequestRow[] }) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<"ALL" | RequestRow["status"]>("ALL");
  const [attentionOnly, setAttentionOnly] = useState(false);

  const requests = useMemo(() => initialRequests.filter((request) => {
    const query = search.trim().toLowerCase();
    const matchesSearch = !query || [request.id, request.telegramUsername, request.email, request.phone, request.walletAddress]
      .some((value) => value?.toLowerCase().includes(query));
    return matchesSearch && (status === "ALL" || request.status === status) && (!attentionOnly || request.requiresAttention);
  }), [attentionOnly, initialRequests, search, status]);

  return (
    <div className="w-full space-y-4">
      <div className="flex flex-col gap-3 lg:flex-row">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-500" />
          <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Поиск по ID, Telegram, email или кошельку" className="border-neutral-700 bg-neutral-950 pl-9 text-white" />
        </div>
        <select value={status} onChange={(event) => setStatus(event.target.value as typeof status)} className="rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-white">
          <option value="ALL">Все статусы</option>
          <option value="NEW">Новые</option>
          <option value="IN_PROGRESS">В работе</option>
          <option value="COMPLETED">Выполненные</option>
          <option value="REJECTED">Отклонённые</option>
        </select>
        <button type="button" onClick={() => setAttentionOnly((value) => !value)} className={`rounded-lg border px-3 py-2 text-sm transition-colors ${attentionOnly ? "border-amber-400 bg-amber-400/10 text-amber-300" : "border-neutral-700 text-neutral-300 hover:bg-neutral-800"}`}>
          Только требуют внимания
        </button>
      </div>

      <div className="overflow-x-auto rounded-lg border border-neutral-800">
        <div className="grid min-w-[850px] grid-cols-[1.5fr_1.4fr_1.2fr_1fr_1fr_1fr_auto] gap-3 border-b border-neutral-800 bg-neutral-950/70 p-4 text-xs font-semibold uppercase tracking-wide text-neutral-500">
          <div>ID / контакт</div><div>Обмен</div><div>Создана</div><div>Риск</div><div>Статус</div><div>Ответственный</div><div />
        </div>
        {requests.length === 0 && <p className="p-8 text-center text-sm text-neutral-500">Заявки не найдены.</p>}
        {requests.map((request) => {
          const riskClass = request.riskColor === "red" ? "text-red-300 bg-red-500/10 border-red-500/30" : request.riskColor === "yellow" ? "text-amber-300 bg-amber-500/10 border-amber-500/30" : "text-emerald-300 bg-emerald-500/10 border-emerald-500/30";
          return <div key={request.id} className="grid min-w-[850px] grid-cols-[1.5fr_1.4fr_1.2fr_1fr_1fr_1fr_auto] items-center gap-3 border-b border-neutral-800 p-4 text-sm text-neutral-200 last:border-0 hover:bg-white/[0.03]">
            <div className="min-w-0"><Link href={`/admin/requests/${request.id}`} className="font-medium text-white hover:text-cyan-300">#{request.id}</Link><div className="truncate text-xs text-neutral-500">{request.telegramUsername}{request.email ? ` · ${request.email}` : ""}</div></div>
            <div className="font-medium">{request.giveAmount} {request.giveCurrency} <span className="text-neutral-600">→</span> {request.getAmount} {request.getCurrency}</div>
            <div className="text-xs text-neutral-400">{new Intl.DateTimeFormat("uk-UA", { dateStyle: "short", timeStyle: "short" }).format(new Date(request.createdAt))}</div>
            <div><span className={`inline-flex rounded-full border px-2 py-1 text-xs font-semibold ${riskClass}`}>{request.amlRiskPercent == null ? "Не проверен" : `${request.amlRiskPercent}%`}</span></div>
            <div><Badge variant="outline" className="border-neutral-700 text-neutral-300">{statusLabels[request.status]}</Badge></div>
            <div className="truncate text-xs text-neutral-400">{request.assignedTo?.name ?? "Не назначен"}</div>
            <div className="flex items-center gap-2">{request.requiresAttention && <span title={(request.attentionReasons as string[]).join(", ")}><AlertTriangle className="h-4 w-4 text-amber-300" /></span>}<Link href={`/admin/requests/${request.id}`} className="text-neutral-400 hover:text-white"><ArrowRight className="h-4 w-4" /></Link></div>
          </div>;
        })}
      </div>
    </div>
  );
}
