// Клиентобезопасные подписи и форматтеры для ЛК партнёра и админки (без импорта Prisma).

export const COMMISSION_MODEL_LABELS: Record<string, string> = {
  PERCENT_OF_PROFIT: "% от прибыли (комиссии сервиса)",
  PERCENT_OF_VOLUME: "% от объёма обмена",
};

export const COMMISSION_MODEL_SHORT: Record<string, string> = {
  PERCENT_OF_PROFIT: "от прибыли",
  PERCENT_OF_VOLUME: "от объёма",
};

export const REQUEST_STATUS_LABELS: Record<string, string> = {
  NEW: "Новая",
  AWAITING_PAYMENT: "Ждёт оплату",
  PAYMENT_CHECK: "Проверка оплаты",
  IN_PROGRESS: "Выплата",
  COMPLETED: "Выполнена",
  REJECTED: "Отклонена",
  CANCELLED: "Отменена клиентом",
  EXPIRED: "Истёк срок",
};

export const REQUEST_STATUS_CLASSES: Record<string, string> = {
  NEW: "bg-sky-950/60 text-sky-300 border-sky-800/60",
  AWAITING_PAYMENT: "bg-violet-950/60 text-violet-300 border-violet-800/60",
  PAYMENT_CHECK: "bg-fuchsia-950/60 text-fuchsia-300 border-fuchsia-800/60",
  IN_PROGRESS: "bg-amber-950/60 text-amber-300 border-amber-800/60",
  COMPLETED: "bg-emerald-950/60 text-emerald-300 border-emerald-800/60",
  REJECTED: "bg-red-950/60 text-red-300 border-red-800/60",
  CANCELLED: "bg-neutral-900 text-neutral-400 border-neutral-700",
  EXPIRED: "bg-neutral-900 text-neutral-400 border-neutral-700",
};

export const PAYOUT_STATUS_LABELS: Record<string, string> = {
  PENDING: "Ожидает",
  PAID: "Выплачено",
  REJECTED: "Отклонено",
};

export const PAYOUT_STATUS_CLASSES: Record<string, string> = {
  PENDING: "bg-amber-950/60 text-amber-300 border-amber-800/60",
  PAID: "bg-emerald-950/60 text-emerald-300 border-emerald-800/60",
  REJECTED: "bg-red-950/60 text-red-300 border-red-800/60",
};

export function formatUsd(value: string | number): string {
  const num = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(num)) return "—";
  return `${num.toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} USD`;
}

export function formatDateTime(iso: string): string {
  return new Date(iso).toLocaleString("ru-RU", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
