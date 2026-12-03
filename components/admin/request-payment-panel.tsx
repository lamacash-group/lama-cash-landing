"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FlaskConical, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { checkRequestPaymentAction, simulateWestWalletPaymentAction } from "@/actions/admin/westwallet";
import { DepositTransactionsTable, type DepositTxRow } from "@/components/admin/deposit-transactions-table";

type Props = {
  requestId: string;
  giveAmount: string;
  /** Адрес депозита выдан из пула WestWallet: можно проверить платёж вручную. */
  processingAddress: boolean;
  /** mock-режим вне production: показываем имитацию платежа. */
  canSimulate: boolean;
  transactions: DepositTxRow[];
};

export function RequestPaymentPanel({ requestId, giveAmount, processingAddress, canSimulate, transactions }: Props) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [amount, setAmount] = useState(giveAmount);
  const openMock = transactions.find((tx) => tx.provider === "westwallet_mock" && tx.status !== "completed");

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
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-3 pb-3">
        <div>
          <CardTitle className="text-base text-white">Входящие транзакции</CardTitle>
          <p className="mt-1 text-xs text-neutral-400">
            {processingAddress
              ? "Адрес выдан WestWallet: платежи приходят IPN и сверкой по расписанию. Заявка переходит в «Проверка оплаты» автоматически, если сумма совпала и платёж пришёл вовремя."
              : "Адрес не из процессинга: поступление проверяется вручную."}
          </p>
        </div>
        {processingAddress && (
          <Button size="sm" variant="outline" disabled={busy === "check"} onClick={() => run("check", () => checkRequestPaymentAction(requestId))}>
            {busy === "check" ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Проверить сейчас
          </Button>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        <DepositTransactionsTable rows={transactions} showRequest={false} emptyText="Транзакций по адресу заявки пока нет." />

        {canSimulate && (
          <div className="rounded-lg border border-dashed border-amber-700/60 bg-amber-950/20 p-3">
            <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-amber-300">
              <FlaskConical className="h-4 w-4" /> Mock WestWallet: имитация платежа (только для разработки)
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Input className="h-8 w-40 border-neutral-700 bg-neutral-950 text-sm text-white" value={amount} onChange={(e) => setAmount(e.target.value)} aria-label="Сумма" />
              <Button size="sm" variant="outline" disabled={busy !== null}
                onClick={() => run("pending", () => simulateWestWalletPaymentAction({ requestId, amount, status: "pending", externalId: null }))}>
                Новый платёж (pending)
              </Button>
              {openMock && (
                <Button size="sm" variant="outline" disabled={busy !== null}
                  onClick={() => run("complete", () => simulateWestWalletPaymentAction({ requestId, amount: openMock.amount, status: "completed", externalId: openMock.externalId }))}>
                  Подтвердить #{openMock.externalId}
                </Button>
              )}
              <Button size="sm" variant="outline" disabled={busy !== null}
                onClick={() => run("completed", () => simulateWestWalletPaymentAction({ requestId, amount, status: "completed", externalId: null }))}>
                Сразу completed
              </Button>
              <Button size="sm" variant="outline" disabled={busy !== null}
                onClick={() => run("inspection", () => simulateWestWalletPaymentAction({ requestId, amount, status: "inspection", externalId: null }))}>
                Inspection
              </Button>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
