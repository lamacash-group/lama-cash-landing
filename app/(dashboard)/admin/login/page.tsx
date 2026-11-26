import { redirect } from "next/navigation";
import { verifyCurrentStaff } from "@/lib/auth/require-staff";
import { LoginForm } from "./login-form";

export const dynamic = "force-dynamic";

export const metadata = {
  title: "Manager Login | LAMA CASH",
  description: "Sign in to access the manager CRM portal",
  robots: {
    index: false,
    follow: false,
  },
};

export default async function AdminLoginPage({
  searchParams,
}: {
  searchParams: Promise<{ callbackUrl?: string; error?: string; reason?: string }>;
}) {
  const staffCheck = await verifyCurrentStaff();

  // Redirect to dashboard only if there is a currently active and non-revoked staff session
  if (staffCheck.ok) {
    redirect("/admin");
  }

  const resolvedSearchParams = await searchParams;

  const isGoogleConfigured = Boolean(
    (process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET) ||
    (process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET)
  );

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-[radial-gradient(ellipse_at_top,var(--tw-gradient-stops))] from-neutral-900 via-neutral-950 to-black">
      <div className="w-full max-w-md">
        <LoginForm
          initialError={resolvedSearchParams?.error}
          initialReason={resolvedSearchParams?.reason}
          callbackUrl={resolvedSearchParams?.callbackUrl ?? "/admin"}
          isGoogleConfigured={isGoogleConfigured}
        />
      </div>
    </div>
  );
}
