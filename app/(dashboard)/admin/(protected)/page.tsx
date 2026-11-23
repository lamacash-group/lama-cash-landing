import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { RequestTable } from "@/components/admin/request-table";
import { getRequests } from "@/lib/requests";

export const dynamic = "force-dynamic";

export default async function AdminDashboardPage() {
  const requests = await getRequests();

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
            Exchange Requests
          </h1>
          <p className="text-sm text-neutral-400 mt-1">
            CRM заявок и AML-проверок с фиксацией действий в PostgreSQL
          </p>
        </div>
      </div>

      <Card className="border-neutral-800 bg-neutral-900/50 backdrop-blur-sm">
        <CardHeader className="border-b border-neutral-800 pb-4">
          <CardTitle className="text-lg font-semibold text-white flex items-center gap-2">
            <span>Входящие заявки</span>
            <span className="text-xs font-normal py-0.5 px-2 rounded-full bg-neutral-800 text-neutral-300">
              {requests.length} total
            </span>
          </CardTitle>
        </CardHeader>
        <CardContent className="pt-4">
          <RequestTable initialRequests={requests} />
        </CardContent>
      </Card>
    </div>
  );
}
