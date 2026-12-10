import { requirePageStaff } from "@/lib/auth/require-staff";
import { HelpSidebar } from "@/components/admin/help/help-sidebar";

export const dynamic = "force-dynamic";

export default async function AdminHelpLayout({ children }: { children: React.ReactNode }) {
  const user = await requirePageStaff();

  return (
    <div className="grid gap-8 lg:grid-cols-[230px_minmax(0,1fr)]">
      <aside className="hidden lg:block">
        <div className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto pb-6">
          <HelpSidebar isFounder={user.role === "FOUNDER"} />
        </div>
      </aside>
      <div className="min-w-0">{children}</div>
    </div>
  );
}
