import {Card, CardContent, CardHeader, CardTitle} from "@/components/ui/card";
import {getRiskThreshold} from "@/lib/requests";
import {SettingsForm} from "@/components/admin/settings-form";
import {requirePageFounder} from "@/lib/auth/require-staff";

export const dynamic = "force-dynamic";

export default async function AdminSettingsPage() {
    const [, threshold] = await Promise.all([requirePageFounder(), getRiskThreshold()]);
    return <div className="space-y-6">
        <div>
            <h1 className="text-2xl font-bold text-white">Настройки CRM</h1>
            <p
                className="mt-1 text-sm text-neutral-400">Параметры workflow и AML-политики.</p>
        </div>
        <Card className="border-neutral-800 bg-neutral-900/50">
            <CardHeader>
                <CardTitle className="text-white">
                    Политика риска</CardTitle>
            </CardHeader>
            <CardContent>
                <SettingsForm initialThreshold={threshold}/>
            </CardContent>
        </Card>
    </div>;
}
