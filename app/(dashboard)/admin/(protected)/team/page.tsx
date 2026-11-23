import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { db } from "@/lib/db";
import { TeamManagement } from "@/components/admin/team-management";
import { requireFounder } from "@/lib/auth/require-staff";

export const dynamic = "force-dynamic";

export default async function AdminTeamPage() {
  const [, users] = await Promise.all([requireFounder(), db.user.findMany({ select: { id: true, name: true, email: true, role: true, isActive: true, createdAt: true }, orderBy: { createdAt: "asc" } })]);
  return <div className="space-y-6"><div><h1 className="text-2xl font-bold text-white">Команда</h1><p className="mt-1 text-sm text-neutral-400">Управление менеджерами и мгновенная инвалидация их сессий.</p></div><Card className="border-neutral-800 bg-neutral-900/50"><CardHeader><CardTitle className="text-white">Staff accounts</CardTitle></CardHeader><CardContent><TeamManagement users={users} /></CardContent></Card></div>;
}
