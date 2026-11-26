"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, MousePointerClick, FileText, CircleCheck, Wallet } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { requestPayout } from "@/actions/partner/payouts";
import type { PartnerDashboardData } from "@/lib/partners/partner-service";
import {
  COMMISSION_MODEL_LABELS,
  PAYOUT_STATUS_CLASSES,
  PAYOUT_STATUS_LABELS,
  REQUEST_STATUS_CLASSES,
  REQUEST_STATUS_LABELS,
  formatDateTime,
  formatUsd,
} from "@/lib/partners/labels";

const cardClass = "border-neutral-800 bg-neutral-900/50";

function StatCard({ icon, label, value, hint }: { icon: React.ReactNode; label: string; value: string | number; hint?: string }) {
  return (
    <Card className={cardClass}>
      <CardContent className="flex items-start gap-3 p-4">
        <div className="rounded-lg border border-neutral-700/60 bg-neutral-800/60 p-2 text-[#41B4F2]">{icon}</div>
        <div>
          <div className="text-xs text-neutral-400">{label}</div>
          <div className="text-xl font-bold text-white">{value}</div>
          {hint && <div className="text-[11px] text-neutral-500">{hint}</div>}
        </div>
      </CardContent>
    </Card>
  );
}

function ReferralLinkCard({ link, code, cookieDays }: { link: string; code: string; cookieDays: number }) {
  const [copied, setCopied] = useState(false);

  async function copy() {
    await navigator.clipboard.writeText(link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Card className="border-purple-800/40 bg-[linear-gradient(10.25deg,#3C157F_-9.46%,#7134C2_40.87%,#171717_93.06%)]">
      <CardContent className="space-y-3 p-5">
        <div className="text-sm font-medium text-white/80">Ваша реферальная ссылка</div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <code className="flex-1 break-all rounded-lg border border-white/15 bg-black/30 px-3 py-2 text-sm text-white">{link}</code>
          <Button onClick={copy} className="cursor-pointer bg-white text-neutral-900 hover:bg-white/90">
            {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            {copied ? "Скопировано" : "Копировать"}
          </Button>
        </div>
        <p className="text-xs text-white/60">
          Параметр <code className="text-white/80">?ref={code}</code> можно добавить к любой странице сайта. Клиент закрепляется за вами на {cookieDays} дней после перехода.
        </p>
      </CardContent>
    </Card>
  );
}

function PayoutForm({ available, minPayout, disabledReason }: { available: string; minPayout: number; disabledReason: string | null }) {
  const router = useRouter();
  const [form, setForm] = useState({ amount: "", payoutDetails: "", partnerComment: "" });
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ text: string; isError: boolean } | null>(null);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const result = await requestPayout(form);
      if (!result.ok) {
        if (result.error === "UNAUTHORIZED") {
          window.location.assign("/partner/login?reason=session_expired");
          return;
        }
        setMessage({ text: result.error, isError: true });
        return;
      }
      setForm({ amount: "", payoutDetails: "", partnerComment: "" });
      setMessage({ text: "Запрос на вывод отправлен. Мы обработаем его в ближайшее время.", isError: false });
      router.refresh();
    } catch {
      setMessage({ text: "Не удалось связаться с сервером. Попробуйте позже.", isError: true });
    } finally {
      setBusy(false);
    }
  }

  const disabled = busy || Boolean(disabledReason);

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      {disabledReason && <p className="text-sm text-amber-300">{disabledReason}</p>}
      <div className="grid gap-3 md:grid-cols-[160px_1fr]">
        <div className="flex gap-2">
          <Input
            required
            type="number"
            min={minPayout}
            max={available}
            step="0.01"
            placeholder="Сумма, USD"
            value={form.amount}
            disabled={disabled}
            onChange={(e) => setForm({ ...form, amount: e.target.value })}
            className="border-neutral-700 bg-neutral-950 text-white"
          />
        </div>
        <Input
          required
          minLength={5}
          maxLength={500}
          placeholder="Реквизиты: адрес кошелька USDT и сеть (напр. TRC20)"
          value={form.payoutDetails}
          disabled={disabled}
          onChange={(e) => setForm({ ...form, payoutDetails: e.target.value })}
          className="border-neutral-700 bg-neutral-950 text-white"
        />
      </div>
      <Input
        maxLength={1000}
        placeholder="Комментарий (необязательно)"
        value={form.partnerComment}
        disabled={disabled}
        onChange={(e) => setForm({ ...form, partnerComment: e.target.value })}
        className="border-neutral-700 bg-neutral-950 text-white"
      />
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={disabled}>
          {busy ? "Отправляем…" : "Запросить вывод"}
        </Button>
        <button
          type="button"
          disabled={disabled}
          onClick={() => setForm({ ...form, amount: available })}
          className="cursor-pointer text-xs text-[#41B4F2] hover:underline disabled:cursor-not-allowed disabled:opacity-50"
        >
          Вывести всё ({formatUsd(available)})
        </button>
        <span className="text-xs text-neutral-500">Минимум {formatUsd(minPayout)}</span>
      </div>
      {message && (
        <p role="status" className={`text-sm ${message.isError ? "font-medium text-red-400" : "text-emerald-400"}`}>
          {message.text}
        </p>
      )}
    </form>
  );
}

export function PartnerDashboard({ data, minPayout, cookieDays }: { data: PartnerDashboardData; minPayout: number; cookieDays: number }) {
  const { partner, stats, balance } = data;
  const conversion = stats.clicksTotal > 0 ? ((stats.requestsTotal / stats.clicksTotal) * 100).toFixed(1) : "0.0";

  const payoutDisabledReason = data.hasPendingPayout
    ? "У вас есть запрос на вывод в обработке. Новый можно создать после решения по нему."
    : Number(balance.available) < minPayout
      ? `Доступный баланс меньше минимальной суммы вывода (${formatUsd(minPayout)}).`
      : null;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Здравствуйте, {partner.name}</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Ваше вознаграждение: <span className="text-white">{partner.commissionPercent}%</span>{" "}
          {COMMISSION_MODEL_LABELS[partner.commissionModel]?.replace(/^%\s*/, "")}. Начисляется после выполнения заявки.
        </p>
      </div>

      <ReferralLinkCard link={partner.referralLink} code={partner.code} cookieDays={cookieDays} />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard icon={<MousePointerClick className="h-4 w-4" />} label="Переходы по ссылке" value={stats.clicksTotal} hint={`${stats.clicks30d} за 30 дней`} />
        <StatCard icon={<FileText className="h-4 w-4" />} label="Приведённые заявки" value={stats.requestsTotal} hint={`Конверсия ${conversion}%`} />
        <StatCard icon={<CircleCheck className="h-4 w-4" />} label="Выполнено" value={stats.requestsCompleted} hint={`В работе: ${stats.requestsInWork} · Отклонено: ${stats.requestsRejected}`} />
        <StatCard icon={<Wallet className="h-4 w-4" />} label="Заработано всего" value={formatUsd(balance.earned)} hint={`Выплачено: ${formatUsd(balance.paid)}`} />
      </div>

      <Card className={cardClass}>
        <CardHeader>
          <CardTitle className="flex flex-wrap items-baseline justify-between gap-2 text-white">
            <span>Баланс и вывод</span>
            <span className="text-sm font-normal text-neutral-400">
              Доступно: <span className="text-lg font-bold text-[#5EF6BA]">{formatUsd(balance.available)}</span>
              {Number(balance.pending) > 0 && <span className="ml-2">· В обработке: {formatUsd(balance.pending)}</span>}
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-5">
          <PayoutForm available={balance.available} minPayout={minPayout} disabledReason={payoutDisabledReason} />

          {data.payouts.length > 0 && (
            <div className="overflow-x-auto rounded-xl border border-neutral-800">
              <div className="grid min-w-[640px] grid-cols-[1fr_1fr_1fr_2fr] gap-3 border-b border-neutral-800 p-3 text-xs uppercase tracking-wide text-neutral-500">
                <div>Дата</div>
                <div>Сумма</div>
                <div>Статус</div>
                <div>Реквизиты / комментарий</div>
              </div>
              {data.payouts.map((payout) => (
                <div key={payout.id} className="grid min-w-[640px] grid-cols-[1fr_1fr_1fr_2fr] items-start gap-3 border-b border-neutral-800 p-3 text-sm text-neutral-200 last:border-0">
                  <div className="text-xs text-neutral-400">{formatDateTime(payout.createdAt)}</div>
                  <div className="font-medium">{formatUsd(payout.amount)}</div>
                  <div>
                    <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${PAYOUT_STATUS_CLASSES[payout.status]}`}>
                      {PAYOUT_STATUS_LABELS[payout.status]}
                    </span>
                  </div>
                  <div className="text-xs">
                    <div className="break-all font-mono text-neutral-300">{payout.payoutDetails}</div>
                    {payout.adminComment && <div className="mt-1 text-neutral-500">{payout.adminComment}</div>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <Card className={cardClass}>
        <CardHeader>
          <CardTitle className="text-white">Приведённые заявки</CardTitle>
        </CardHeader>
        <CardContent>
          {data.requests.length === 0 ? (
            <p className="py-6 text-center text-sm text-neutral-500">
              Заявок пока нет. Поделитесь реферальной ссылкой — заявки клиентов появятся здесь.
            </p>
          ) : (
            <div className="overflow-x-auto rounded-xl border border-neutral-800">
              <div className="grid min-w-[720px] grid-cols-[1fr_0.8fr_1.6fr_1fr_1fr_1fr] gap-3 border-b border-neutral-800 p-3 text-xs uppercase tracking-wide text-neutral-500">
                <div>Дата</div>
                <div>№</div>
                <div>Обмен</div>
                <div>Город</div>
                <div>Статус</div>
                <div className="text-right">Вознагр.</div>
              </div>
              {data.requests.map((request) => (
                <div key={request.shortId + request.createdAt} className="grid min-w-[720px] grid-cols-[1fr_0.8fr_1.6fr_1fr_1fr_1fr] items-center gap-3 border-b border-neutral-800 p-3 text-sm text-neutral-200 last:border-0">
                  <div className="text-xs text-neutral-400">{formatDateTime(request.createdAt)}</div>
                  <div className="font-mono text-xs text-neutral-500">{request.shortId}</div>
                  <div>
                    {Number(request.giveAmount).toLocaleString("ru-RU")} {request.giveCurrency}
                    <span className="text-neutral-500"> → </span>
                    {Number(request.getAmount).toLocaleString("ru-RU")} {request.getCurrency}
                  </div>
                  <div className="text-xs text-neutral-400">{request.city ?? "—"}</div>
                  <div>
                    <span className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${REQUEST_STATUS_CLASSES[request.status]}`}>
                      {REQUEST_STATUS_LABELS[request.status]}
                    </span>
                  </div>
                  <div className="text-right font-medium">
                    {request.reward != null ? <span className="text-[#5EF6BA]">+{formatUsd(request.reward)}</span> : <span className="text-neutral-600">—</span>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
