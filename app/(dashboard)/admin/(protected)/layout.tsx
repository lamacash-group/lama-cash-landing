import { redirect } from "next/navigation";
import { requireStaff } from "@/lib/auth/require-staff";
import { AdminNavbar } from "@/components/admin/admin-navbar";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function AdminProtectedLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  let user: Awaited<ReturnType<typeof requireStaff>>;
  try {
    user = await requireStaff();
  } catch {
    redirect("/admin/login?error=AccessDenied");
  }

  return (
    <div className="min-h-screen bg-neutral-950 flex flex-col">
      <AdminNavbar user={user} />
      <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-7xl w-full mx-auto">
        {children}
      </main>
    </div>
  );
}
