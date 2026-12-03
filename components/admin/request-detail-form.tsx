"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, ExternalLink, Loader2, ShieldCheck, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { claimRequest, completeRequest, confirmPayment, overrideHighRisk, rejectRequest, recheckAml, updateRequestNotes } from "@/actions/admin/requests";
import { REQUEST_STATUS_CLASSES, REQUEST_STATUS_LABELS } from "@/lib/partners/labels";

type Status = "NEW" | "AWAITING_PAYMENT" | "PAYMENT_CHECK" | "IN_PROGRESS" | "COMPLETED" | "REJECTED" | "CANCELLED" | "EXPIRED";
const FINAL_STATUSES: Status[] = ["COMPLETED", "REJECTED", "CANCELLED"];
const CONFIRMABLE_STATUSES: Status[] = ["NEW", "AWAITING_PAYMENT", "PAYMENT_CHECK", "EXPIRED"];
const CATEGORY_LABELS: Record<string, string> = { CRYPTO: "Крипта", CASH: "Наличные", PAYMENT: "Платёжка" };

function formatDate(value: Date | string | null | undefined): string {
  if (!value) return "—";
  return new Intl.DateTimeFormat("uk-UA", { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

type RequestDetails = {
  id: string;
  number: number;
  publicToken: string | null;
  status: Status;
  giveCategory: string | null;
  getCategory: string | null;
  expiresAt: Date | null;
  depositAddress: string | null;
  depositNetwork: string | null;
  depositMemo: string | null;
  paymentAccount: string | null;
  paymentHolder: string | null;
  paymentInstructions: string | null;
  clientTxHash: string | null;
  clientPaidAt: Date | null;
  paymentConfirmedAt: Date | null;
  cancelledAt: Date | null;
  recipientAccount: string | null;
  recipientName: string | null;
  walletMemo: string | null;
  locationCity: string | null;
  giveAmount: string;
  giveCurrency: string;
  getAmount: string;
  getCurrency: string;
  telegramUsername: string;
  phone: string | null;
  email: string | null;
  walletAddress: string | null;
  walletAsset: string | null;
  walletNetwork: string | null;
  comment: string | null;
  managerNotes: string | null;
  amlStatus: string;
  amlRiskPercent: string | null;
  amlProvider: string | null;
  assignedTo: { name: string; email: string } | null;
  founderOverrideBy: { name: string } | null;
  founderOverrideReason: string | null;
  attentionReasons: unknown;
  threshold: number;
  requiresAttention: boolean;
  amlChecks: Array<{ id: string; provider: string; status: string; riskPercent: string | null; createdAt: Date; checkedBy: { name: string } | null; errorCode: string | null }>;
  rateSnapshot: unknown;
  partner?: { id: string; name: string; code: string } | null;
  referralCode?: string | null;
  partnerRewardAmount?: string | null;
};

export function RequestDetailForm({ request, isFounder }: { request: RequestDetails; isFounder: boolean }) {
  const router = useRouter();
  const [walletAddress, setWalletAddress] = useState(request.walletAddress ?? "");
  const [walletAsset, setWalletAsset] = useState(request.walletAsset ?? "");
  const [walletNetwork, setWalletNetwork] = useState(request.walletNetwork ?? "");
  const [comment, setComment] = useState(request.comment ?? "");
  const [managerNotes, setManagerNotes] = useState(request.managerNotes ?? "");
  const [reason, setReason] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  async function run(label: string, operation: () => Promise<unknown>) {
    setBusy(label);
    setMessage(null);
    try {
      await operation();
      setMessage("Сохранено");
      router.refresh();
    } catch (error) {
      if (error instanceof Error && error.message === "UNAUTHORIZED") {
        setMessage("Сессия завершена. Перенаправляем на вход...");
        window.location.assign("/admin/login?reason=session_expired");
        return;
      }
      setMessage(error instanceof Error ? error.message : "Операция не выполнена");
    } finally {
      setBusy(null);
    }
  }

  const locked = FINAL_STATUSES.includes(request.status);
  const canConfirmPayment = CONFIRMABLE_STATUSES.includes(request.status);
  const orderUrl = request.publicToken ? `/order/${request.publicToken}` : null;
  const highRisk = request.amlRiskPercent != null && Number(request.amlRiskPercent) > request.threshold;
  const attentionText = Array.isArray(request.attentionReasons)
    ? request.attentionReasons.map(String).join(", ")
    : "проверьте данные";
  const rateSnapshot = request.rateSnapshot && typeof request.rateSnapshot === "object" ? request.rateSnapshot as { feePercent?: number; feeSources?: string[]; feeRuleIds?: string[]; clientAmlPrecheck?: string; clientTermsAccepted?: boolean } : {};

  const clientAmlPrecheckLabel =
    rateSnapshot.clientAmlPrecheck === "passed"
      ? "Підтверджено клієнтом (упевнений у чистоті)"
      : rateSnapshot.clientAmlPrecheck === "not_passed"
      ? "Попередньо не пройдено (погоджено на KYC при високому ризику)"
      : "Не вказано";

  return <div className="space-y-6">
    {message && <div role="status" className="rounded-lg border border-neutral-700 bg-neutral-900 px-4 py-3 text-sm text-neutral-200">{message}</div>}
    <div className="flex flex-wrap items-center gap-3">
      <span className={`rounded-full border px-3 py-1 text-xs font-semibold ${REQUEST_STATUS_CLASSES[request.status] ?? ""}`}>{REQUEST_STATUS_LABELS[request.status] ?? request.status}</span>
      {request.status === "AWAITING_PAYMENT" && request.expiresAt && <span className="text-xs text-neutral-400">Курс зафиксирован до {formatDate(request.expiresAt)}</span>}
      {request.status === "EXPIRED" && <span className="text-xs text-amber-300">Срок оплаты истёк. Если платёж всё же пришёл, подтвердите его вручную.</span>}
      {orderUrl && <a href={orderUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:underline">Страница заявки клиента <ExternalLink className="h-3 w-3" /></a>}
    </div>

    <section className="rounded-xl border border-neutral-800 bg-neutral-950/50 p-4">
      <h2 className="mb-4 flex items-center gap-2 font-semibold text-white"><Wallet className="h-4 w-4 text-cyan-300" />Оплата и реквизиты</h2>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Info label="Направление" value={`${CATEGORY_LABELS[request.giveCategory ?? ""] ?? "—"} → ${CATEGORY_LABELS[request.getCategory ?? ""] ?? "—"}`} />
        {request.giveCategory === "CRYPTO" && <Info label="Адрес депозита (клиент платит сюда)" value={request.depositAddress ? `${request.depositAddress} · ${request.depositNetwork ?? ""}${request.depositMemo ? ` · memo ${request.depositMemo}` : ""}` : "Не выдан: пришлите клиенту реквизиты вручную"} mono />}
        {request.giveCategory === "CASH" && <Info label="Приём оплаты" value={`Наличные, ${request.locationCity ?? "город не указан"}: договоритесь о встрече`} />}
        {request.giveCategory === "PAYMENT" && (
          <Info
            label="Реквизиты для оплаты (клиент платит сюда)"
            value={request.paymentAccount
              ? [request.paymentAccount, request.paymentHolder, request.paymentInstructions].filter(Boolean).join(" · ")
              : "Не выданы (нет активных реквизитов): пришлите клиенту реквизиты в Telegram"}
            mono
          />
        )}
        <Info label="Клиент сообщил об оплате" value={request.clientPaidAt ? formatDate(request.clientPaidAt) : "—"} />
        <Info label={request.giveCategory === "CRYPTO" ? "TXID клиента" : "Данные платежа от клиента"} value={request.clientTxHash ?? "—"} mono={request.giveCategory === "CRYPTO"} />
        <Info label="Оплата подтверждена" value={formatDate(request.paymentConfirmedAt)} />
        {request.cancelledAt && <Info label="Отменена клиентом" value={formatDate(request.cancelledAt)} />}
        {request.getCategory === "PAYMENT" && <Info label="Реквизиты получателя" value={`${request.recipientAccount ?? "—"} · ${request.recipientName ?? "—"}`} mono />}
        {request.getCategory === "CRYPTO" && request.walletMemo && <Info label="Memo кошелька клиента" value={request.walletMemo} mono />}
        {request.getCategory === "CASH" && <Info label="Выдача наличных" value={request.locationCity ?? "—"} />}
      </div>
    </section>
    <div className="grid gap-4 sm:grid-cols-2">
      <Info label="Telegram" value={request.telegramUsername} />
      <Info label="Телефон" value={request.phone ?? "—"} />
      <Info label="Email" value={request.email ?? "—"} />
      <Info label="Назначен" value={request.assignedTo ? `${request.assignedTo.name} (${request.assignedTo.email})` : "Не назначен"} />
      <Info label="Комиссия на момент заявки" value={`${Number(rateSnapshot.feePercent ?? 0).toFixed(2)}% · ${(rateSnapshot.feeSources ?? []).join(" + ") || "DEFAULT"}`} />
      <Info label="Попередній AML-статус клієнта" value={clientAmlPrecheckLabel} />
      {(request.partner || request.referralCode) && (
        <div className="sm:col-span-2 rounded-lg border border-cyan-800/50 bg-cyan-950/20 p-3">
          <div className="text-xs uppercase tracking-wide text-cyan-400 font-semibold">Партнёр / Источник</div>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-neutral-200">
            <span className="inline-flex items-center rounded-full bg-cyan-950 px-2.5 py-0.5 text-xs font-medium text-cyan-300 border border-cyan-700/60">
              {request.partner ? `${request.partner.name} (${request.partner.code})` : request.referralCode}
            </span>
            {request.partnerRewardAmount && (
              <span className="text-xs text-neutral-300">
                Вознаграждение: <strong className="text-white">{request.partnerRewardAmount} {request.giveCurrency}</strong>
              </span>
            )}
          </div>
        </div>
      )}
    </div>

    <section className="rounded-xl border border-neutral-800 bg-neutral-950/50 p-4">
      <h2 className="mb-4 flex items-center gap-2 font-semibold text-white"><ShieldCheck className="h-4 w-4 text-cyan-300" />Кошелёк и AML</h2>
      <div className="grid gap-4 md:grid-cols-3">
        <Field label="Адрес кошелька" value={walletAddress} onChange={setWalletAddress} className="md:col-span-3" />
        <Field label="Актив" value={walletAsset} onChange={setWalletAsset} placeholder="USDT" />
        <Field label="Сеть" value={walletNetwork} onChange={setWalletNetwork} placeholder="TRC20" />
      </div>
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button disabled={Boolean(busy) || locked} onClick={() => run("save", () => updateRequestNotes(request.id, { walletAddress, walletAsset, walletNetwork, comment, managerNotes }))}>{busy === "save" && <Loader2 className="animate-spin" />}Сохранить данные</Button>
        <Button variant="outline" disabled={Boolean(busy) || locked || !walletAddress.trim()} onClick={() => run("aml", () => recheckAml(request.id))}>{busy === "aml" && <Loader2 className="animate-spin" />} {request.amlStatus === "NOT_CHECKED" ? "Проверить AML" : "Проверить ещё раз"}</Button>
        <span className={`rounded-full border px-3 py-1 text-xs ${request.amlStatus === "HIGH_RISK" || request.amlStatus === "ERROR" ? "border-red-500/40 text-red-300" : request.amlStatus === "REVIEW" ? "border-amber-500/40 text-amber-300" : "border-emerald-500/40 text-emerald-300"}`}>{request.amlStatus}{request.amlRiskPercent ? ` · ${request.amlRiskPercent}%` : ""}{request.amlProvider === "mock" ? " · Demo AML" : ""}</span>
      </div>
    </section>

    <section className="rounded-xl border border-neutral-800 bg-neutral-950/50 p-4">
      <h2 className="mb-4 font-semibold text-white">Комментарий и заметки менеджера</h2>
      <div className="grid gap-4 md:grid-cols-2">
        <TextArea label="Комментарий клиента" value={comment} onChange={setComment} />
        <TextArea label="Внутренние заметки" value={managerNotes} onChange={setManagerNotes} />
      </div>
    </section>

    {request.requiresAttention && <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-200"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><span>Требует внимания: {attentionText}</span></div>}

    <section className="flex flex-wrap gap-3 rounded-xl border border-neutral-800 bg-neutral-950/50 p-4">
      {!request.assignedTo && !locked && <Button variant="outline" disabled={Boolean(busy)} onClick={() => run("claim", () => claimRequest(request.id))}>{busy === "claim" && <Loader2 className="animate-spin" />}Взять в работу</Button>}
      {canConfirmPayment && <Button disabled={Boolean(busy)} onClick={() => run("confirm", () => confirmPayment(request.id))}>{busy === "confirm" && <Loader2 className="animate-spin" />}Оплата получена</Button>}
      {request.status === "IN_PROGRESS" && <Button disabled={Boolean(busy) || (highRisk && !request.founderOverrideBy)} onClick={() => run("complete", () => completeRequest(request.id))}>{busy === "complete" && <Loader2 className="animate-spin" />}Выплачено, завершить</Button>}
      {isFounder && highRisk && !request.founderOverrideBy && <Button variant="outline" disabled={Boolean(busy) || reason.trim().length < 3} onClick={() => run("override", () => overrideHighRisk(request.id, reason))}>{busy === "override" && <Loader2 className="animate-spin" />}Разрешить высокий риск</Button>}
      {!locked && <div className="flex min-w-[280px] flex-1 gap-2"><Input value={reason} onChange={(event) => setReason(event.target.value)} placeholder={isFounder && highRisk ? "Причина override / отклонения" : "Причина отклонения"} /><Button variant="destructive" disabled={Boolean(busy) || reason.trim().length < 3} onClick={() => run("reject", () => rejectRequest(request.id, reason))}>Отклонить</Button></div>}
    </section>

    {request.amlChecks.length > 0 && <section><h2 className="mb-3 font-semibold text-white">История AML</h2><div className="space-y-2">{request.amlChecks.map((check) => <div key={check.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-800 px-3 py-2 text-xs text-neutral-400"><span>{check.provider} · {check.status}{check.riskPercent ? ` · ${check.riskPercent}%` : ""}</span><span>{check.checkedBy?.name ?? "system"} · {new Intl.DateTimeFormat("uk-UA", { dateStyle: "short", timeStyle: "short" }).format(new Date(check.createdAt))}</span></div>)}</div></section>}
    {request.founderOverrideBy && <p className="flex items-center gap-2 text-sm text-emerald-300"><CheckCircle2 className="h-4 w-4" />Founder override: {request.founderOverrideBy.name} — {request.founderOverrideReason}</p>}
  </div>;
}

function Info({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) { return <div className="min-w-0"><div className="text-xs uppercase tracking-wide text-neutral-500">{label}</div><div className={`mt-1 text-sm text-neutral-200 break-all ${mono ? "font-mono text-xs" : ""}`}>{value}</div></div>; }
function Field({ label, value, onChange, placeholder, className = "" }: { label: string; value: string; onChange: (value: string) => void; placeholder?: string; className?: string }) { return <label className={`text-sm text-neutral-300 ${className}`}>{label}<Input value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="mt-2 border-neutral-700 bg-neutral-900 text-white" /></label>; }
function TextArea({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) { return <label className="text-sm text-neutral-300">{label}<textarea value={value} onChange={(event) => onChange(event.target.value)} rows={5} className="mt-2 w-full rounded-lg border border-neutral-700 bg-neutral-900 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400" /></label>; }
