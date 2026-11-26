"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Copy, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { createPartner, createPartnerAccess, togglePartnerActive, updatePartner } from "@/actions/admin/partners";
import type { PartnerAdminRow } from "@/lib/partners/partner-service";
import { COMMISSION_MODEL_LABELS, COMMISSION_MODEL_SHORT, formatUsd } from "@/lib/partners/labels";

const inputClass = "border-neutral-700 bg-neutral-950 text-white";
const selectClass = "h-8 rounded-lg border border-neutral-700 bg-neutral-950 px-2.5 text-sm text-white";

type Feedback = { text: string; isError: boolean } | null;

const emptyCreateForm = {
  name: "",
  code: "",
  email: "",
  password: "",
  commissionModel: "PERCENT_OF_PROFIT",
  commissionPercent: "25",
};

function handleAuthError(error: string): boolean {
  if (error === "UNAUTHORIZED" || error === "FORBIDDEN") {
    window.location.assign("/admin/login?reason=session_expired");
    return true;
  }
  return false;
}

function CopyLinkButton({ link }: { link: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        await navigator.clipboard.writeText(link);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="inline-flex items-center gap-1 text-xs text-neutral-400 hover:text-white cursor-pointer"
      title={link}
    >
      {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
      {copied ? "Скопировано" : "Ссылка"}
    </button>
  );
}

function PartnerRow({
  partner,
  onFeedback,
}: {
  partner: PartnerAdminRow;
  onFeedback: (feedback: Feedback) => void;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"view" | "edit" | "access">("view");
  const [busy, setBusy] = useState(false);
  const [edit, setEdit] = useState({
    name: partner.name,
    commissionModel: partner.commissionModel as string,
    commissionPercent: partner.commissionPercent,
  });
  const [access, setAccess] = useState({ email: "", password: "" });

  async function run(action: () => Promise<{ ok: boolean; error?: string }>, success: string) {
    setBusy(true);
    onFeedback(null);
    try {
      const result = await action();
      if (!result.ok) {
        if (handleAuthError(result.error ?? "")) return;
        onFeedback({ text: result.error ?? "Ошибка.", isError: true });
        return;
      }
      onFeedback({ text: success, isError: false });
      setMode("view");
      router.refresh();
    } catch {
      onFeedback({ text: "Не удалось связаться с сервером. Попробуйте позже.", isError: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="border-b border-neutral-800 p-4 text-sm text-neutral-200 last:border-0">
      <div className="grid min-w-[960px] grid-cols-[1.4fr_1.6fr_1fr_1.1fr_1.3fr_auto] items-center gap-3">
        <div>
          <div className="font-medium text-white">{partner.name}</div>
          <div className="mt-0.5 flex items-center gap-2 text-xs text-neutral-500">
            <code className="rounded bg-neutral-800 px-1.5 py-0.5 text-neutral-300">?ref={partner.code}</code>
            <CopyLinkButton link={partner.referralLink} />
          </div>
        </div>
        <div className="text-xs">
          {partner.account ? (
            <span className="text-neutral-300">{partner.account.email}</span>
          ) : (
            <span className="text-amber-400">Нет доступа в ЛК</span>
          )}
          <div className={partner.isActive ? "text-emerald-400" : "text-red-400"}>
            {partner.isActive ? "Активен" : "Заблокирован"}
          </div>
        </div>
        <div>
          <div className="font-medium">{partner.commissionPercent}%</div>
          <div className="text-xs text-neutral-500">{COMMISSION_MODEL_SHORT[partner.commissionModel]}</div>
        </div>
        <div className="text-xs text-neutral-400">
          <div>Клики: <span className="text-neutral-200">{partner.clicks}</span></div>
          <div>
            Заявки: <span className="text-neutral-200">{partner.requests}</span>
            {" "}/ выполн.: <span className="text-neutral-200">{partner.completed}</span>
          </div>
        </div>
        <div className="text-xs text-neutral-400">
          <div>Начислено: <span className="text-neutral-200">{formatUsd(partner.balance.earned)}</span></div>
          <div>Выплачено: <span className="text-neutral-200">{formatUsd(partner.balance.paid)}</span></div>
          <div>Доступно: <span className="text-emerald-300">{formatUsd(partner.balance.available)}</span></div>
        </div>
        <div className="flex flex-col gap-1.5">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setMode(mode === "edit" ? "view" : "edit")}>
            Изменить
          </Button>
          {!partner.account && (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => setMode(mode === "access" ? "view" : "access")}>
              Выдать доступ
            </Button>
          )}
          <Button
            size="sm"
            variant={partner.isActive ? "destructive" : "outline"}
            disabled={busy}
            onClick={() =>
              run(
                () => togglePartnerActive(partner.id),
                partner.isActive ? "Партнёр заблокирован, реф-ссылка отключена." : "Партнёр активирован.",
              )
            }
          >
            {partner.isActive ? "Заблокировать" : "Активировать"}
          </Button>
        </div>
      </div>

      {mode === "edit" && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            run(() => updatePartner(partner.id, edit), "Условия партнёра обновлены.");
          }}
          className="mt-3 grid gap-3 rounded-xl border border-neutral-800 bg-neutral-950/60 p-3 md:grid-cols-[1.5fr_1.5fr_1fr_auto]"
        >
          <Input required value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} className={inputClass} placeholder="Название" />
          <select value={edit.commissionModel} onChange={(e) => setEdit({ ...edit, commissionModel: e.target.value })} className={selectClass}>
            {Object.entries(COMMISSION_MODEL_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <Input
            required
            type="number"
            min={0}
            max={100}
            step="0.01"
            value={edit.commissionPercent}
            onChange={(e) => setEdit({ ...edit, commissionPercent: e.target.value })}
            className={inputClass}
            placeholder="%"
          />
          <Button type="submit" disabled={busy}>{busy ? "Сохраняем…" : "Сохранить"}</Button>
          <p className="text-xs text-neutral-500 md:col-span-4">
            Новые условия применяются только к новым заявкам — у уже созданных процент зафиксирован.
          </p>
        </form>
      )}

      {mode === "access" && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            run(() => createPartnerAccess(partner.id, access), "Доступ в ЛК партнёра создан.");
          }}
          className="mt-3 grid gap-3 rounded-xl border border-neutral-800 bg-neutral-950/60 p-3 md:grid-cols-[1.5fr_1.5fr_auto]"
        >
          <Input required type="email" value={access.email} onChange={(e) => setAccess({ ...access, email: e.target.value })} className={inputClass} placeholder="Email для входа" />
          <Input required minLength={12} type="password" value={access.password} onChange={(e) => setAccess({ ...access, password: e.target.value })} className={inputClass} placeholder="Пароль (12+ символов)" />
          <Button type="submit" disabled={busy}>{busy ? "Создаём…" : "Создать доступ"}</Button>
        </form>
      )}
    </div>
  );
}

export function PartnersManagement({ partners }: { partners: PartnerAdminRow[] }) {
  const router = useRouter();
  const [form, setForm] = useState(emptyCreateForm);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<Feedback>(null);

  async function onCreate(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      const result = await createPartner(form);
      if (!result.ok) {
        if (handleAuthError(result.error)) return;
        setFeedback({ text: result.error, isError: true });
        return;
      }
      setForm(emptyCreateForm);
      setFeedback({ text: "Партнёр создан. Передайте ему email и пароль для входа на /partner/login.", isError: false });
      router.refresh();
    } catch {
      setFeedback({ text: "Не удалось связаться с сервером. Попробуйте позже.", isError: true });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={onCreate} className="space-y-3 rounded-xl border border-neutral-800 bg-neutral-900/50 p-4">
        <div className="text-sm font-medium text-white">Новый партнёр</div>
        <div className="grid gap-3 md:grid-cols-3">
          <Input required placeholder="Название (напр. Obmify)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={inputClass} />
          <Input
            required
            placeholder="Реф-код (напр. obmify)"
            pattern="[a-zA-Z0-9_\-]{2,40}"
            title="2–40 символов: латиница, цифры, «-» и «_»"
            value={form.code}
            onChange={(e) => setForm({ ...form, code: e.target.value.toLowerCase() })}
            className={inputClass}
          />
          <div className="flex gap-2">
            <select value={form.commissionModel} onChange={(e) => setForm({ ...form, commissionModel: e.target.value })} className={`${selectClass} flex-1`}>
              {Object.entries(COMMISSION_MODEL_LABELS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
            <Input
              required
              type="number"
              min={0}
              max={100}
              step="0.01"
              value={form.commissionPercent}
              onChange={(e) => setForm({ ...form, commissionPercent: e.target.value })}
              className={`${inputClass} w-24`}
              placeholder="%"
            />
          </div>
          <Input required type="email" placeholder="Email для входа в ЛК" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} className={inputClass} />
          <Input required minLength={12} type="password" placeholder="Пароль (12+ символов)" value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} className={inputClass} />
          <Button type="submit" disabled={busy}>{busy ? "Создаём…" : "Добавить партнёра"}</Button>
        </div>
        {form.code && (
          <p className="text-xs text-neutral-500">
            Реф-ссылка: <span className="text-neutral-300">https://lama-cash.com/?ref={form.code}</span>. Код нельзя изменить после создания.
          </p>
        )}
      </form>

      {feedback && (
        <p role="status" className={`text-sm ${feedback.isError ? "font-medium text-red-400" : "text-emerald-400"}`}>
          {feedback.text}
        </p>
      )}

      <div className="overflow-x-auto rounded-xl border border-neutral-800">
        <div className="grid min-w-[960px] grid-cols-[1.4fr_1.6fr_1fr_1.1fr_1.3fr_auto] gap-3 border-b border-neutral-800 p-4 text-xs uppercase tracking-wide text-neutral-500">
          <div>Партнёр</div>
          <div>Доступ в ЛК</div>
          <div>Вознаграждение</div>
          <div>Трафик</div>
          <div>Баланс</div>
          <div className="w-[120px]" />
        </div>
        {partners.length === 0 && <div className="p-6 text-center text-sm text-neutral-500">Партнёров пока нет.</div>}
        {partners.map((partner) => (
          <PartnerRow key={partner.id} partner={partner} onFeedback={setFeedback} />
        ))}
      </div>
    </div>
  );
}
