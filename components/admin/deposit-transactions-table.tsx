"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { reviewDepositTransactionAction } from "@/actions/admin/westwallet";
import { DEPOSIT_MATCH_CLASSES, DEPOSIT_MATCH_LABELS } from "@/lib/payments/deposit-labels";
import { REQUEST_STATUS_LABELS } from "@/lib/partners/labels";

export type DepositTxRow = {
  id: string;
  provider: string;
  externalId: string;
  address: string;
  memo: string | null;
  currency: string;
  amount: string;
  status: string;
  confirmations: number;
  txHash: string | null;
  matchResult: string;
  firstSeenAt: string;
  completedAt: string | null;
  reviewedAt: string | null;
  reviewedBy: string | null;
  reviewNote: string | null;
  request: { id: string; number: number; status: string; giveAmount: string; giveCurrency: string } | null;
};

const REVIEW = new Set(["UNDERPAID", "OVERPAID", "LATE", "UNKNOWN_ADDRESS", "INSPECTION"]);

function formatDate(value: string | null): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("uk-UA", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

export function DepositTransactionsTable({ rows, showRequest = true, emptyText }: { rows: DepositTxRow[]; showRequest?: boolean; emptyText: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  async function review(id: string) {
    setBusy(id);
    try {
      const result = await reviewDepositTransactionAction({ id, note: notes[id] ?? null });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      toast.success("Отмечено как разобранное");
      router.refresh();
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-neutral-800">
      <table className="w-full min-w-[900px] text-left text-sm">
        <thead className="bg-neutral-950/80 text-xs uppercase tracking-wide text-neutral-500">
          <tr>
            <th className="p-3 font-medium">Обнаружена</th>
            {showRequest && <th className="p-3 font-medium">Заявка</th>}
            <th className="p-3 font-medium">Сумма</th>
            <th className="p-3 font-medium">Статус сети</th>
            <th className="p-3 font-medium">Адрес / TX</th>
            <th className="p-3 font-medium">Результат</th>
            <th className="p-3 font-medium">Разбор</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-neutral-800 text-neutral-200">
          {rows.length === 0 && (
            <tr><td colSpan={showRequest ? 7 : 6} className="p-6 text-center text-neutral-500">{emptyText}</td></tr>
          )}
          {rows.map((row) => {
            const reviewable = REVIEW.has(row.matchResult);
            return (
              <tr key={row.id} className="align-top">
                <td className="p-3 text-xs text-neutral-400">
                  {formatDate(row.firstSeenAt)}
                  <div className="text-neutral-600">#{row.externalId}{row.provider === "westwallet_mock" ? " · mock" : ""}</div>
                </td>
                {showRequest && (
                  <td className="p-3 text-xs">
                    {row.request ? (
                      <Link href={`/admin/requests/${row.request.id}`} className="text-cyan-300 hover:underline">
                        #{row.request.number}
                      </Link>
                    ) : "—"}
                    {row.request && (
                      <div className="text-neutral-500">
                        {REQUEST_STATUS_LABELS[row.request.status] ?? row.request.status} · ждали {row.request.giveAmount} {row.request.giveCurrency}
                      </div>
                    )}
                  </td>
                )}
                <td className="p-3 font-semibold text-white whitespace-nowrap">{row.amount} {row.currency}</td>
                <td className="p-3 text-xs">
                  <div className={row.status === "completed" ? "text-emerald-300" : row.status === "inspection" ? "text-fuchsia-300" : "text-sky-300"}>{row.status}</div>
                  <div className="text-neutral-500">подтверждений: {row.confirmations}</div>
                </td>
                <td className="p-3 text-xs">
                  <div className="font-mono break-all">{row.address}{row.memo ? ` · tag ${row.memo}` : ""}</div>
                  {row.txHash && <div className="font-mono break-all text-neutral-500">{row.txHash}</div>}
                </td>
                <td className="p-3">
                  <span className={`inline-flex rounded-md border px-2 py-0.5 text-xs ${DEPOSIT_MATCH_CLASSES[row.matchResult] ?? ""}`}>
                    {DEPOSIT_MATCH_LABELS[row.matchResult] ?? row.matchResult}
                  </span>
                </td>
                <td className="p-3 text-xs">
                  {!reviewable ? (
                    <span className="text-neutral-600">не нужен</span>
                  ) : row.reviewedAt ? (
                    <div className="text-neutral-400">
                      <Check className="mr-1 inline h-3.5 w-3.5 text-emerald-400" />
                      {row.reviewedBy ?? "—"}, {formatDate(row.reviewedAt)}
                      {row.reviewNote && <div className="mt-1 text-neutral-500">{row.reviewNote}</div>}
                    </div>
                  ) : (
                    <div className="flex min-w-[220px] items-center gap-2">
                      <Input
                        className="h-8 border-neutral-700 bg-neutral-950 text-xs text-white"
                        placeholder="Что сделали (необязательно)"
                        value={notes[row.id] ?? ""}
                        onChange={(event) => setNotes((prev) => ({ ...prev, [row.id]: event.target.value }))}
                      />
                      <Button size="sm" variant="outline" disabled={busy === row.id} onClick={() => review(row.id)}>
                        {busy === row.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : "Разобрано"}
                      </Button>
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
