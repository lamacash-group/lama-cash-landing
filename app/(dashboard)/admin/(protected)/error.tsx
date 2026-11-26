"use client";

import { useEffect } from "react";
import { AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function AdminProtectedError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    if (error?.message === "UNAUTHORIZED") {
      window.location.assign("/admin/login?reason=session_expired");
    }
  }, [error]);

  const isUnauthorized = error?.message === "UNAUTHORIZED";

  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center p-6 text-center">
      <div className="mb-4 rounded-full bg-red-950/50 p-3 border border-red-800/50 text-red-400">
        <AlertCircle className="h-8 w-8" />
      </div>
      <h2 className="text-xl font-bold text-white">
        {isUnauthorized ? "Сессия завершена" : "Произошла ошибка загрузки раздела"}
      </h2>
      <p className="mt-2 max-w-md text-sm text-neutral-400">
        {isUnauthorized
          ? "Доступ был отозван или срок сессии истёк. Перенаправляем на страницу входа..."
          : error.message || "Не удалось загрузить данные административной панели."}
      </p>
      <div className="mt-6 flex gap-3">
        {isUnauthorized ? (
          <Button onClick={() => window.location.assign("/admin/login?reason=session_expired")}>
            Войти снова
          </Button>
        ) : (
          <Button variant="outline" onClick={() => reset()}>
            Повторить попытку
          </Button>
        )}
      </div>
    </div>
  );
}
