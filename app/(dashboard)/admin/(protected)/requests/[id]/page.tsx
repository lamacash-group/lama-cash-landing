import Link from "next/link";
import {notFound} from "next/navigation";
import {ArrowLeft} from "lucide-react";
import {requirePageStaff} from "@/lib/auth/require-staff";
import {getRequestById} from "@/lib/requests";
import {RequestDetailForm} from "@/components/admin/request-detail-form";
import {RequestPaymentPanel} from "@/components/admin/request-payment-panel";
import {getRequestDepositTransactions} from "@/lib/payments/deposit-admin";
import {getWestWalletConfig} from "@/lib/payments/westwallet/client";
import {db} from "@/lib/db";

export const dynamic = "force-dynamic";

export default async function AdminRequestPage({params}: { params: Promise<{ id: string }> }) {
    const {id} = await params;
    const [request, staff] = await Promise.all([getRequestById(id), requirePageStaff()]);
    if (!request) notFound();
    const [transactions, depositRow] = await Promise.all([
        getRequestDepositTransactions(request.id),
        request.depositAddressId
            ? db.depositAddress.findUnique({where: {id: request.depositAddressId}, select: {source: true}})
            : Promise.resolve(null),
    ]);
    const processingAddress = depositRow?.source === "WESTWALLET" || depositRow?.source === "WESTWALLET_MOCK";
    const canSimulate = depositRow?.source === "WESTWALLET_MOCK" && getWestWalletConfig().mode === "mock" && process.env.NODE_ENV !== "production";
    return <div className="space-y-6">
        <Link href="/admin"
              className="inline-flex items-center gap-2 text-sm text-neutral-400 hover:text-white">
            <ArrowLeft
                className="h-4 w-4"/>
            Назад к заявкам
        </Link>
        <div>
            <h1 className="text-2xl font-bold text-white">Заявка #{request.number}</h1>
            <p
                className="mt-1 text-sm text-neutral-400">{request.giveAmount} {request.giveCurrency} → {request.getAmount} {request.getCurrency} · {request.locationCity ?? "Локация не указана"}
            </p>
        </div>
        <RequestDetailForm request={request} isFounder={staff.role === "FOUNDER"}/>
        {(request.giveCategory === "CRYPTO" || transactions.length > 0) && (
            <RequestPaymentPanel
                requestId={request.id}
                giveAmount={request.giveAmount}
                processingAddress={processingAddress}
                canSimulate={canSimulate}
                transactions={transactions}
            />
        )}
    </div>;
}
