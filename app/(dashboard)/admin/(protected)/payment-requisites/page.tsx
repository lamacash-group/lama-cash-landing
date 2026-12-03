import { requirePageStaff } from "@/lib/auth/require-staff";
import { db } from "@/lib/db";
import { PaymentRequisitesManagement } from "@/components/admin/payment-requisites-management";
import { ORDER_TTL_MINUTES } from "@/lib/requests/order-flow";

export const dynamic = "force-dynamic";

export default async function AdminPaymentRequisitesPage() {
  await requirePageStaff();
  const [currencies, requisites] = await Promise.all([
    db.calculatorCurrency.findMany({
      where: { assetCategory: "PAYMENT" },
      orderBy: [{ isActive: "desc" }, { ticker: "asc" }],
      select: { id: true, ticker: true, name: true, isActive: true },
    }),
    db.paymentRequisite.findMany({
      orderBy: [{ currency: { ticker: "asc" } }, { createdAt: "asc" }],
      include: {
        currency: { select: { ticker: true } },
        requests: { select: { id: true, number: true, status: true }, orderBy: { createdAt: "desc" }, take: 1 },
      },
    }),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Реквизиты для оплаты</h1>
        <p className="mt-1 max-w-3xl text-sm text-neutral-400">
          Куда клиенты платят, когда отдают Wise, Revolut, PayPal, Payoneer и другие платёжки. Реквизиты выдаются заявкам по очереди,
          клиент видит их на странице заявки вместе с таймером на {ORDER_TTL_MINUTES} минут и кнопкой «Я оплатил». Поступление вы сверяете вручную
          по сумме и отправителю. Если у валюты нет активных реквизитов, заявка приходит как «Новая» без таймера, и реквизиты
          вы отправляете клиенту в Telegram. Для наличных реквизиты не нужны: встречу согласует оператор.
        </p>
      </div>
      <PaymentRequisitesManagement
        currencies={currencies}
        requisites={requisites.map((row) => ({
          id: row.id,
          currencyId: row.currencyId,
          currencyTicker: row.currency.ticker,
          account: row.account,
          holderName: row.holderName,
          instructions: row.instructions,
          label: row.label,
          isActive: row.isActive,
          timesAssigned: row.timesAssigned,
          lastAssignedAt: row.lastAssignedAt?.toISOString() ?? null,
          lastRequest: row.requests[0] ?? null,
        }))}
      />
    </div>
  );
}
