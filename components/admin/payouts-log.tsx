"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { markPayoutPaid, rejectPayout } from "@/actions/admin/payouts";
import type { PayoutAdminRow } from "@/lib/partners/partner-service";
import { PAYOUT_STATUS_CLASSES, PAYOUT_STATUS_LABELS, formatDateTime, formatUsd } from "@/lib/partners/labels";

type StatusFilter = "ALL" | "PENDING" | "PAID" | "REJECTED";

function PendingActions({ payout, onDone }: { payout: PayoutAdminRow; onDone: (text: string, isError: boolean) => void }) {
  const router = useRouter();
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  async function decide(kind: "paid" | "reject") {
    if (kind === "paid" && !window.confirm(`Подтвердить выплату ${formatUsd(payout.amount)} партнёру ${payout.partner.name}?`)) return;
    setBusy(true);
    try {
      const input = { payoutId: payout.id, comment };
      const result = kind === "paid" ? await markPayoutPaid(input) : await rejectPayout(input);
      if (!result.ok) {
        if (result.error === "UNAUTHORIZED" || result.error === "FORBIDDEN") {
          window.location.assign("/admin/login?reason=session_expired");
          return;
        }
        onDone(result.error, true);
        return;
      }
      onDone(kind === "paid" ? "Выплата подтверждена." : "Запрос отклонён, сумма возвращена в баланс партнёра.", false);
      router.refresh();
    } catch {
      onDone("Не удалось связаться с сервером. Попробуйте позже.", true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 flex flex-col gap-2 md:flex-row md:items-center">
      <Input
        value={comment}
        onChange={(e) => setComment(e.target.value)}
        placeholder="Комментарий: tx hash выплаты или причина отклонения"
        className="border-neutral-700 bg-neutral-950 text-white md:flex-1"
      />
      <div className="flex gap-2">
        <Button size="sm" disabled={busy} onClick={() => decide("paid")}>Выплачено</Button>
        <Button size="sm" variant="destructive" disabled={busy || comment.trim().length < 3} onClick={() => decide("reject")} title="Укажите причину в комментарии">
          Отклонить
        </Button>
      </div>
    </div>
  );
}

export function PayoutsLog({ payouts }: { payouts: PayoutAdminRow[] }) {
  const [filter, setFilter] = useState<StatusFilter>("ALL");
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);

  const visible = useMemo(
    () => (filter === "ALL" ? payouts : payouts.filter((payout) => payout.status === filter)),
    [filter, payouts],
  );
  const pendingCount = payouts.filter((payout) => payout.status === "PENDING").length;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <select
          value={filter}
          onChange={(e) => setFilter(e.target.value as StatusFilter)}
          className="rounded-lg border border-neutral-700 bg-neutral-950 px-3 py-2 text-sm text-white"
        >
          <option value="ALL">Все статусы</option>
          <option value="PENDING">Ожидают ({pendingCount})</option>
          <option value="PAID">Выплачено</option>
          <option value="REJECTED">Отклонено</option>
        </select>
        {message && (
          <span role="status" className={`text-sm ${message.isError ? "font-medium text-red-400" : "text-emerald-400"}`}>
            {message.text}
          </span>
        )}
      </div>

      <div className="rounded-xl border border-neutral-800">
        {visible.length === 0 && <div className="p-6 text-center text-sm text-neutral-500">Запросов на вывод нет.</div>}
        {visible.map((payout) => (
          <div key={payout.id} className="border-b border-neutral-800 p-4 text-sm text-neutral-200 last:border-0">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-base font-semibold text-white">{formatUsd(payout.amount)}</span>
                  <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${PAYOUT_STATUS_CLASSES[payout.status]}`}>
                    {PAYOUT_STATUS_LABELS[payout.status]}
                  </span>
                  <span className="text-neutral-400">
                    {payout.partner.name} <code className="text-xs text-neutral-500">({payout.partner.code})</code>
                  </span>
                </div>
                <div className="text-xs text-neutral-500">Создан: {formatDateTime(payout.createdAt)}</div>
              </div>
              {payout.processedAt && (
                <div className="text-right text-xs text-neutral-500">
                  <div>Обработан: {formatDateTime(payout.processedAt)}</div>
                  {payout.processedBy && <div>{payout.processedBy}</div>}
                </div>
              )}
            </div>
            <div className="mt-2 grid gap-1 text-xs">
              <div>
                <span className="text-neutral-500">Реквизиты: </span>
                <span className="break-all font-mono text-neutral-200">{payout.payoutDetails}</span>
              </div>
              {payout.partnerComment && (
                <div><span className="text-neutral-500">Комментарий партнёра: </span>{payout.partnerComment}</div>
              )}
              {payout.adminComment && (
                <div><span className="text-neutral-500">Комментарий учредителя: </span>{payout.adminComment}</div>
              )}
            </div>
            {payout.status === "PENDING" && (
              <PendingActions payout={payout} onDone={(text, isError) => setMessage({ text, isError })} />
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
