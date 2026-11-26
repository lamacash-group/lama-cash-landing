import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { requirePageFounder } from "@/lib/auth/require-staff";
import { getPartnersAdminList } from "@/lib/partners/partner-service";
import { PartnersManagement } from "@/components/admin/partners-management";

export const dynamic = "force-dynamic";

export default async function AdminPartnersPage() {
  await requirePageFounder();
  const partners = await getPartnersAdminList();

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Партнёры</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Реферальные партнёры, их доступ в ЛК (/partner), условия вознаграждения и баланс. Суммы — в USD (USDT-эквивалент).
        </p>
      </div>
      <Card className="border-neutral-800 bg-neutral-900/50">
        <CardHeader>
          <CardTitle className="text-white">Партнёрская программа</CardTitle>
        </CardHeader>
        <CardContent>
          <PartnersManagement partners={partners} />
        </CardContent>
      </Card>
    </div>
  );
}
