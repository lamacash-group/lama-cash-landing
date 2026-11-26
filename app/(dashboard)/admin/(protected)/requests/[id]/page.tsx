import Link from "next/link";
import {notFound} from "next/navigation";
import {ArrowLeft} from "lucide-react";
import {requirePageStaff} from "@/lib/auth/require-staff";
import {getRequestById} from "@/lib/requests";
import {RequestDetailForm} from "@/components/admin/request-detail-form";

export const dynamic = "force-dynamic";

export default async function AdminRequestPage({params}: { params: Promise<{ id: string }> }) {
    const {id} = await params;
    const [request, staff] = await Promise.all([getRequestById(id), requirePageStaff()]);
    if (!request) notFound();
    return <div className="space-y-6">
        <Link href="/admin"
              className="inline-flex items-center gap-2 text-sm text-neutral-400 hover:text-white">
            <ArrowLeft
                className="h-4 w-4"/>
            Назад к заявкам
        </Link>
        <div>
            <h1 className="text-2xl font-bold text-white">Заявка #{request.id}</h1>
            <p
                className="mt-1 text-sm text-neutral-400">{request.giveAmount} {request.giveCurrency} → {request.getAmount} {request.getCurrency} · {request.locationCity ?? "Локация не указана"}
            </p>
        </div>
        <RequestDetailForm request={request} isFounder={staff.role === "FOUNDER"}/>
    </div>;
}
