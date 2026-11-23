import { auth } from "@/auth";
import { redirect } from "next/navigation";
import { LoginForm } from "./login-form";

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
  searchParams: Promise<{ callbackUrl?: string; error?: string }>;
}) {
  const session = await auth();

  // If already logged in, redirect directly to admin dashboard
  if (session?.user) {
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
          callbackUrl={resolvedSearchParams?.callbackUrl ?? "/admin"}
          isGoogleConfigured={isGoogleConfigured}
        />
      </div>
    </div>
  );
}
