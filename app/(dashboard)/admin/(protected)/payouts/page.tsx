import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePageFounder } from "@/lib/auth/require-staff";
import { getPayoutsAdminList } from "@/lib/partners/partner-service";
import { PayoutsLog } from "@/components/admin/payouts-log";

export const dynamic = "force-dynamic";

export default async function AdminPayoutsPage() {
  await requirePageFounder();
  const payouts = await getPayoutsAdminList();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Выплаты партнёрам</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Лог всех запросов на вывод. Подтвердите выплату после фактической отправки средств или отклоните с причиной — сумма вернётся в баланс партнёра.
        </p>
      </div>
      <Card className="border-neutral-800 bg-neutral-900/50">
        <CardHeader>
          <CardTitle className="text-white">Запросы на вывод</CardTitle>
        </CardHeader>
        <CardContent>
          <PayoutsLog payouts={payouts} />
        </CardContent>
      </Card>
    </div>
  );
}
