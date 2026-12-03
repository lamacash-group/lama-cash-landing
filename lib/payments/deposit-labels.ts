// Клиентобезопасные подписи для входящих транзакций (без импорта Prisma).

export const DEPOSIT_MATCH_LABELS: Record<string, string> = {
  PENDING: "Ждёт подтверждений",
  MATCHED: "Оплата принята",
  UNDERPAID: "Недоплата",
  OVERPAID: "Переплата / лишний платёж",
  LATE: "Поздняя оплата",
  UNKNOWN_ADDRESS: "Неизвестный адрес",
  INSPECTION: "Проверка WestWallet",
};

export const DEPOSIT_MATCH_CLASSES: Record<string, string> = {
  PENDING: "bg-sky-950/60 text-sky-300 border-sky-800/60",
  MATCHED: "bg-emerald-950/60 text-emerald-300 border-emerald-800/60",
  UNDERPAID: "bg-amber-950/60 text-amber-300 border-amber-800/60",
  OVERPAID: "bg-amber-950/60 text-amber-300 border-amber-800/60",
  LATE: "bg-orange-950/60 text-orange-300 border-orange-800/60",
  UNKNOWN_ADDRESS: "bg-red-950/60 text-red-300 border-red-800/60",
  INSPECTION: "bg-fuchsia-950/60 text-fuchsia-300 border-fuchsia-800/60",
};

export const DEPOSIT_SOURCE_LABELS: Record<string, string> = {
  MANUAL: "Вручную",
  WESTWALLET: "WestWallet",
  WESTWALLET_MOCK: "WestWallet (mock)",
};
