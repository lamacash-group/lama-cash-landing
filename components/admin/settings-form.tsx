"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { updateRiskThreshold } from "@/actions/admin/settings";

export function SettingsForm({ initialThreshold }: { initialThreshold: number }) {
  const router = useRouter();
  const [value, setValue] = useState(String(initialThreshold));
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const result = await updateRiskThreshold(Number(value));
      setValue(String(result.value));
      setMessage("Порог риска обновлён.");
      router.refresh();
    } catch (error) {
      if (error instanceof Error && error.message === "UNAUTHORIZED") {
        setMessage("Сессия завершена. Перенаправляем на вход...");
        window.location.assign("/admin/login?reason=session_expired");
        return;
      }
      setMessage(error instanceof Error ? error.message : "Не удалось сохранить настройку");
    } finally {
      setBusy(false);
    }
  }

  return <form onSubmit={submit} className="max-w-lg space-y-4">
    <label className="block text-sm text-neutral-300">Порог риска, %<Input type="number" min="0" max="100" step="0.01" value={value} onChange={(event) => setValue(event.target.value)} className="mt-2 border-neutral-700 bg-neutral-950 text-white" /></label>
    <p className="text-xs text-neutral-500">Значения выше порога получают красный риск. Выполнение такой заявки требует founder override с причиной.</p>
    <Button type="submit" disabled={busy}>{busy ? "Сохраняем…" : "Сохранить порог"}</Button>
    {message && <p role="status" className="text-sm text-neutral-300">{message}</p>}
  </form>;
}
