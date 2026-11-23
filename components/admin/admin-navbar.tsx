"use client";

import { signOut } from "next-auth/react";
import Link from "next/link";
import Image from "next/image";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { LogOut, ShieldCheck, User } from "lucide-react";

interface AdminNavbarProps {
  user: {
    name?: string | null;
    email?: string | null;
    image?: string | null;
    role?: string | null;
  };
}

export function AdminNavbar({ user }: AdminNavbarProps) {
  const handleSignOut = async () => {
    await signOut({ callbackUrl: "/admin/login" });
  };


  return (
    <header className="border-b border-neutral-800 bg-neutral-900/60 backdrop-blur-md sticky top-0 z-30">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
            <ShieldCheck className="w-5 h-5" />
          </div>
          <div>
            <span className="font-bold text-white text-base tracking-wide">
              LAMA CASH
            </span>
            <span className="text-xs text-neutral-400 ml-2 hidden sm:inline">
              Manager CRM
            </span>
          </div>
        </div>

        <nav className="hidden items-center gap-3 md:flex">
          <Link href="/admin" className="text-sm text-neutral-300 hover:text-white">Заявки</Link>
          <Link href="/admin/calculator" className="text-sm text-neutral-300 hover:text-white">Комиссии</Link>
          {user.role === "FOUNDER" && <>
            <Link href="/admin/settings" className="text-sm text-neutral-300 hover:text-white">Настройки</Link>
            <Link href="/admin/team" className="text-sm text-neutral-300 hover:text-white">Команда</Link>
          </>}
        </nav>

        <div className="flex items-center gap-4">
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-neutral-800/80 border border-neutral-700/50 text-xs">
            {user.image ? (
              <Image
                src={user.image}
                alt={user.name ?? "Avatar"}
                width={16}
                height={16}
                unoptimized
                className="w-4 h-4 rounded-full object-cover"
              />
            ) : (
              <User className="w-3.5 h-3.5 text-neutral-400" />
            )}
            <span className="text-neutral-200 font-medium">
              {user.email ?? user.name ?? "Manager"}
            </span>
            {user.role && (
              <Badge
                variant="outline"
                className="text-[10px] uppercase font-bold tracking-wider py-0 px-1.5 bg-emerald-950/60 text-emerald-400 border-emerald-700/50"
              >
                {user.role}
              </Badge>
            )}
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={handleSignOut}
            className="text-neutral-400 hover:text-white hover:bg-neutral-800 gap-1.5 text-xs"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Sign Out</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
