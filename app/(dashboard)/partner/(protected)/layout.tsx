import type { Metadata } from "next";
import { requirePagePartner } from "@/lib/auth/require-partner";
import { PartnerNavbar } from "@/components/partner/partner-navbar";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export const metadata: Metadata = {
  title: "Кабинет партнёра | LAMA CASH",
  robots: { index: false, follow: false },
};

export default async function PartnerProtectedLayout({ children }: { children: React.ReactNode }) {
  const partner = await requirePagePartner();

  return (
    <div className="min-h-screen bg-neutral-950 flex flex-col">
      <PartnerNavbar name={partner.name} email={partner.email} />
      <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-6xl w-full mx-auto">{children}</main>
    </div>
  );
}
