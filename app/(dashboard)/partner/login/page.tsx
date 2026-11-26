import { redirect } from "next/navigation";
import type { Metadata } from "next";
import { verifyCurrentPartner } from "@/lib/auth/require-partner";
import { PartnerLoginForm } from "./partner-login-form";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Partner Login | LAMA CASH",
  description: "Вход в личный кабинет партнёра LAMA CASH",
  robots: { index: false, follow: false },
};

export default async function PartnerLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ reason?: string }>;
}) {
  const check = await verifyCurrentPartner();
  if (check.ok) redirect("/partner");

  const { reason } = await searchParams;

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[radial-gradient(ellipse_at_top,var(--tw-gradient-stops))] from-neutral-900 via-neutral-950 to-black">
      <div className="w-full max-w-md">
        <PartnerLoginForm reason={reason} />
      </div>
    </div>
  );
}
