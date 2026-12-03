import Link from "next/link";
import { requirePageStaff } from "@/lib/auth/require-staff";
import { countDepositTransactionsToReview, listDepositTransactions } from "@/lib/payments/deposit-admin";
import { DepositTransactionsTable } from "@/components/admin/deposit-transactions-table";

export const dynamic = "force-dynamic";

type Props = { searchParams: Promise<{ filter?: string }> };

/** Входящие платежи от процессинга. По умолчанию — требующие разбора: недоплата, переплата, поздняя оплата, неизвестный адрес, inspection. */
export default async function AdminPaymentsPage({ searchParams }: Props) {
  await requirePageStaff();
  const { filter: rawFilter } = await searchParams;
  const filter = rawFilter === "all" ? "all" : "review";
  const [rows, toReview] = await Promise.all([listDepositTransactions(filter), countDepositTransactionsToReview()]);

  const tab = (value: "review" | "all", label: string) => (
    <Link
      href={value === "review" ? "/admin/payments" : "/admin/payments?filter=all"}
      className={`rounded-md px-3 py-1.5 text-sm ${filter === value ? "bg-neutral-800 text-white" : "text-neutral-400 hover:text-white"}`}
    >
      {label}
    </Link>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Входящие платежи</h1>
        <p className="mt-1 max-w-3xl text-sm text-neutral-400">
          Транзакции, которые прислал WestWallet (IPN, сверка по расписанию, проверка со страницы заявки). Если платёж пришёл вовремя
          и сумма совпала, заявка сама переходит в «Проверка оплаты». Всё остальное система не двигает: разберите платёж в заявке
          (подтвердите оплату, верните средства, свяжитесь с клиентом) и отметьте его здесь.
        </p>
      </div>
      <div className="flex gap-2">
        {tab("review", `Требует разбора${toReview > 0 ? ` (${toReview})` : ""}`)}
        {tab("all", "Все")}
      </div>
      <DepositTransactionsTable rows={rows} emptyText={filter === "review" ? "Нечего разбирать." : "Входящих транзакций пока нет."} />
    </div>
  );
}
