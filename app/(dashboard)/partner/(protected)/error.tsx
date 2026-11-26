"use client";

import { useEffect } from "react";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function PartnerProtectedError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const isUnauthorized = error?.message === "UNAUTHORIZED";

  useEffect(() => {
    if (isUnauthorized) window.location.assign("/partner/login?reason=session_expired");
  }, [isUnauthorized]);

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
      <div className="mb-4 rounded-full border border-red-800/50 bg-red-950/50 p-3 text-red-400">
        <AlertCircle className="h-8 w-8" />
      </div>
      <h2 className="text-xl font-bold text-white">
        {isUnauthorized ? "Сессия завершена" : "Не удалось загрузить кабинет"}
      </h2>
      <p className="mt-2 max-w-md text-sm text-neutral-400">
        {isUnauthorized ? "Перенаправляем на страницу входа..." : "Попробуйте обновить страницу чуть позже."}
      </p>
      {!isUnauthorized && (
        <Button variant="outline" className="mt-6" onClick={() => reset()}>
          Повторить попытку
        </Button>
      )}
    </div>
  );
}
