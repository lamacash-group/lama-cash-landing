"use client";

import * as React from "react";
import { AlertCircle, Handshake, Info, Loader2, Lock, Mail } from "lucide-react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { partnerLoginAction } from "@/actions/partner/auth";

const inputClass =
  "bg-neutral-950 border-neutral-800 text-white placeholder:text-neutral-600 focus-visible:ring-[#5EF6BA]/50 focus-visible:border-[#5EF6BA]";

export function PartnerLoginForm({ reason }: { reason?: string }) {
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [isPending, startTransition] = React.useTransition();

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    const formData = new FormData();
    formData.set("email", email.trim().toLowerCase());
    formData.set("password", password);

    startTransition(async () => {
      try {
        const result = await partnerLoginAction(formData);
        if (result.error) {
          setError(result.error);
          return;
        }
        // Полный переход, чтобы сбросить Router Cache и подхватить новую сессию.
        window.location.assign("/partner");
      } catch {
        setError("Не удалось выполнить вход. Попробуйте позже.");
      }
    });
  }

  return (
    <Card className="border-neutral-800 bg-neutral-900/80 backdrop-blur-xl shadow-2xl">
      <CardHeader className="space-y-2 text-center pb-6">
        <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-xl border border-purple-500/20 bg-purple-600/10">
          <Handshake className="h-6 w-6 text-[#5EF6BA]" />
        </div>
        <CardTitle className="text-2xl font-bold tracking-tight text-white">Кабинет партнёра</CardTitle>
        <CardDescription className="text-sm text-neutral-400">
          Реферальная ссылка, статистика и выплаты LAMA CASH
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {reason === "session_expired" && !error && (
          <div className="flex items-start gap-2.5 rounded-lg border border-amber-800/50 bg-amber-950/40 p-3 text-xs text-amber-300">
            <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-400" />
            <span>Сессия завершена или доступ был отозван. Пожалуйста, войдите снова.</span>
          </div>
        )}
        {error && (
          <div className="flex items-start gap-2.5 rounded-lg border border-red-800/50 bg-red-950/40 p-3 text-xs text-red-300">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
            <span>{error}</span>
          </div>
        )}
        <form onSubmit={onSubmit} className="space-y-4">
          <div className="space-y-2">
            <label htmlFor="partner-email" className="flex items-center gap-1.5 text-xs font-medium text-neutral-300">
              <Mail className="h-3.5 w-3.5 text-neutral-400" />
              Email
            </label>
            <Input
              id="partner-email"
              type="email"
              required
              autoComplete="email"
              disabled={isPending}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="partner@example.com"
              className={inputClass}
            />
          </div>
          <div className="space-y-2">
            <label htmlFor="partner-password" className="flex items-center gap-1.5 text-xs font-medium text-neutral-300">
              <Lock className="h-3.5 w-3.5 text-neutral-400" />
              Пароль
            </label>
            <Input
              id="partner-password"
              type="password"
              required
              autoComplete="current-password"
              disabled={isPending}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className={inputClass}
            />
          </div>
          <Button
            type="submit"
            disabled={isPending}
            className="w-full cursor-pointer bg-linear-to-r from-purple-600 to-indigo-600 py-2.5 font-medium text-white shadow-lg shadow-purple-900/30 hover:from-purple-500 hover:to-indigo-500 disabled:opacity-50"
          >
            {isPending ? (
              <span className="flex items-center gap-2">
                <Loader2 className="h-4 w-4 animate-spin" />
                Входим...
              </span>
            ) : (
              "Войти"
            )}
          </Button>
          <p className="pt-1 text-center text-[11px] text-neutral-500">
            Доступ выдаёт команда LAMA CASH. Нет аккаунта — свяжитесь с нами в Telegram.
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
