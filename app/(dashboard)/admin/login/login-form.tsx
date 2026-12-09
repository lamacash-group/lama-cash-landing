"use client";

import * as React from "react";
import { signIn } from "next-auth/react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AlertCircle, Lock, Mail, Loader2, ShieldCheck, Info } from "lucide-react";
import { loginWithCredentialsAction } from "@/actions/admin/auth";

interface LoginFormProps {
  initialError?: string;
  initialReason?: string;
  callbackUrl: string;
  isGoogleConfigured: boolean;
}

export function LoginForm({ initialError, initialReason, callbackUrl, isGoogleConfigured }: LoginFormProps) {
  const [email, setEmail] = React.useState("");
  const [password, setPassword] = React.useState("");
  const [isCredentialsLoading, startCredentialsTransition] = React.useTransition();
  const [isGoogleLoading, setIsGoogleLoading] = React.useState(false);

  const [errorMessage, setErrorMessage] = React.useState<string | null>(() => {
    if (initialReason === "session_expired") {
      return null;
    }
    if (initialError === "AccessDenied") {
      return "Access denied: invalid or inactive staff account.";
    }
    if (initialError === "CredentialsSignin") {
      return "Invalid email or password.";
    }
    if (initialError === "OAuthSignin" || initialError === "OAuthCallbackError") {
      return "Google authentication failed. Please try again.";
    }
    return initialError ? "Authentication error. Please try again." : null;
  });

  const isAnyLoading = isCredentialsLoading || isGoogleLoading;

  const handleCredentialsSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    setErrorMessage(null);

    const formData = new FormData(e.currentTarget);
    formData.set("email", email.trim().toLowerCase());
    formData.set("password", password);

    startCredentialsTransition(async () => {
      try {
        const result = await loginWithCredentialsAction(null, formData);
        if (result?.error) {
          setErrorMessage(result.error);
          return;
        }

        if (result?.success) {
          const targetUrl = callbackUrl && callbackUrl.startsWith("/") ? callbackUrl : "/admin";
          window.location.assign(targetUrl);
        }
      } catch {
        setErrorMessage("An unexpected error occurred during sign in.");
      }
    });
  };

  const handleGoogleSignIn = async () => {
    setErrorMessage(null);
    setIsGoogleLoading(true);

    try {
      await signIn("google", {
        callbackUrl,
      });
    } catch {
      setErrorMessage("Could not initiate Google Sign-in.");
      setIsGoogleLoading(false);
    }
  };

  return (
    <Card className="border-neutral-800 bg-neutral-900/80 backdrop-blur-xl shadow-2xl">
      <CardHeader className="space-y-2 text-center pb-6">
        <div className="mx-auto w-12 h-12 rounded-xl bg-purple-600/10 border border-purple-500/20 flex items-center justify-center text-purple-400 mb-2">
          <ShieldCheck className="w-6 h-6 text-[#5EF6BA]" />
        </div>
        <CardTitle className="text-2xl font-bold text-white tracking-tight">
          Manager Portal
        </CardTitle>
        <CardDescription className="text-neutral-400 text-sm">
          Sign in to access the manager CRM and exchange requests
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5">
        {initialReason === "session_expired" && !errorMessage && (
          <div className="p-3 rounded-lg bg-amber-950/40 border border-amber-800/50 flex items-start gap-2.5 text-xs text-amber-300 animate-in fade-in">
            <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>Сессия завершена или доступ был отозван. Пожалуйста, войдите снова.</span>
          </div>
        )}

        {errorMessage && (
          <div className="p-3 rounded-lg bg-red-950/40 border border-red-800/50 flex items-start gap-2.5 text-xs text-red-300 animate-in fade-in">
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Google OAuth Button */}
        <div className="space-y-2">
          <Button
            type="button"
            variant="outline"
            disabled={isAnyLoading || !isGoogleConfigured}
            onClick={handleGoogleSignIn}
            className="w-full h-11 border-neutral-700 bg-neutral-800/80 hover:bg-neutral-800 text-neutral-100 font-medium transition-all flex items-center justify-center gap-3 cursor-pointer disabled:opacity-50"
          >
            {isGoogleLoading ? (
              <Loader2 className="w-4 h-4 animate-spin text-neutral-400" />
            ) : (
              <svg className="w-4 h-4" viewBox="0 0 24 24">
                <path
                  fill="#4285F4"
                  d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.8-2.4 3.65v3h3.86c2.26-2.09 3.685-5.17 3.685-9.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.37 24 12 24z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.13-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.37 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
                />
              </svg>
            )}
            <span>Sign in with Google</span>
          </Button>

          {!isGoogleConfigured && (
            <p className="text-[11px] text-center text-amber-500/80">
              Google OAuth credentials not configured yet in .env.local
            </p>
          )}
        </div>

        {/* Separator */}
        <div className="relative flex items-center justify-center">
          <div className="border-t border-neutral-800 w-full" />
          <span className="bg-neutral-900 px-2 text-[11px] uppercase tracking-wider text-neutral-500 shrink-0">
            Or with password
          </span>
          <div className="border-t border-neutral-800 w-full" />
        </div>

        {/* Password Credentials Form */}
        {/* method="post": если JS не загрузился, браузер отправит форму сам; GET положил бы пароль в URL и логи */}
        <form method="post" onSubmit={handleCredentialsSubmit} className="space-y-4">
          <div className="space-y-2">
            <label
              htmlFor="email"
              className="text-xs font-medium text-neutral-300 flex items-center gap-1.5"
            >
              <Mail className="w-3.5 h-3.5 text-neutral-400" />
              Email Address
            </label>
            <Input
              id="email"
              name="email"
              type="email"
              placeholder="manager@lama.cash"
              aria-label="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
              disabled={isAnyLoading}
              autoComplete="email"
              className="bg-neutral-950 border-neutral-800 text-white placeholder:text-neutral-600 focus-visible:ring-[#5EF6BA]/50 focus-visible:border-[#5EF6BA]"
            />
          </div>

          <div className="space-y-2">
            <label
              htmlFor="password"
              className="text-xs font-medium text-neutral-300 flex items-center gap-1.5"
            >
              <Lock className="w-3.5 h-3.5 text-neutral-400" />
              Password
            </label>
            <Input
              id="password"
              name="password"
              type="password"
              placeholder="••••••••"
              aria-label="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              disabled={isAnyLoading}
              autoComplete="current-password"
              className="bg-neutral-950 border-neutral-800 text-white placeholder:text-neutral-600 focus-visible:ring-[#5EF6BA]/50 focus-visible:border-[#5EF6BA]"
            />
          </div>

          <Button
            type="submit"
            disabled={isAnyLoading}
            className="w-full bg-linear-to-r from-purple-600 to-indigo-600 hover:from-purple-500 hover:to-indigo-500 text-white font-medium py-2.5 shadow-lg shadow-purple-900/30 transition-all cursor-pointer disabled:opacity-50"
          >
            {isCredentialsLoading ? (
              <span className="flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin" />
                Signing in...
              </span>
            ) : (
              "Sign In with Password"
            )}
          </Button>

          <p className="text-[11px] text-center text-neutral-500 pt-1">
             Access restricted to active Lama Cash staff accounts.
          </p>
        </form>
      </CardContent>
    </Card>
  );
}
