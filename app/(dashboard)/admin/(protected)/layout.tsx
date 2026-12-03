import { requirePageStaff } from "@/lib/auth/require-staff";
import { AdminNavbar } from "@/components/admin/admin-navbar";
import { countPendingPayouts } from "@/lib/partners/partner-service";
import { countDepositTransactionsToReview } from "@/lib/payments/deposit-admin";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AdminProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await requirePageStaff();
  const [pendingPayouts, paymentsToReview] = await Promise.all([
    user.role === "FOUNDER" ? countPendingPayouts().catch(() => 0) : 0,
    countDepositTransactionsToReview().catch(() => 0),
  ]);

  return (
    <div className="min-h-screen bg-neutral-950 flex flex-col">
      <AdminNavbar user={user} pendingPayouts={pendingPayouts} paymentsToReview={paymentsToReview} />
      <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
        {children}
      </main>
    </div>
  );
}
