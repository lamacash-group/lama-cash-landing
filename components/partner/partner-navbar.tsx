"use client";

import { useState } from "react";
import { Handshake, Loader2, LogOut, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { partnerLogoutAction } from "@/actions/partner/auth";

export function PartnerNavbar({ name, email }: { name: string; email: string }) {
  const [isSigningOut, setIsSigningOut] = useState(false);

  async function handleSignOut() {
    setIsSigningOut(true);
    try {
      await partnerLogoutAction();
    } catch {
      // Переходим на вход в любом случае.
    } finally {
      window.location.assign("/partner/login");
    }
  }

  return (
    <header className="sticky top-0 z-30 border-b border-neutral-800 bg-neutral-900/60 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6 lg:px-8">
        <div className="flex items-center gap-3">
          <div className="flex h-8 w-8 items-center justify-center rounded-lg border border-purple-500/30 bg-purple-600/10 text-[#5EF6BA]">
            <Handshake className="h-5 w-5" />
          </div>
          <div>
            <span className="text-base font-bold tracking-wide text-white">LAMA CASH</span>
            <span className="ml-2 hidden text-xs text-neutral-400 sm:inline">Partner</span>
          </div>
        </div>
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2 rounded-full border border-neutral-700/50 bg-neutral-800/80 px-3 py-1.5 text-xs">
            <User className="h-3.5 w-3.5 text-neutral-400" />
            <span className="font-medium text-neutral-200">{name}</span>
            <span className="hidden text-neutral-500 md:inline">{email}</span>
          </div>
          <Button
            variant="ghost"
            size="sm"
            disabled={isSigningOut}
            onClick={handleSignOut}
            className="cursor-pointer gap-1.5 text-xs text-neutral-400 hover:bg-neutral-800 hover:text-white"
          >
            {isSigningOut ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <LogOut className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">Выйти</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
