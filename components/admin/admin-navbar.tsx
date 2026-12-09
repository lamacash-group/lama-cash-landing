"use client";

import {useState} from "react";
import Link from "next/link";
import Image from "next/image";
import {Button} from "@/components/ui/button";
import {Badge} from "@/components/ui/badge";
import {LogOut, ShieldCheck, User, Loader2} from "lucide-react";
import {adminLogoutAction} from "@/actions/admin/auth";

interface AdminNavbarProps {
    user: {
        name?: string | null;
        email?: string | null;
        image?: string | null;
        role?: string | null;
    };
    pendingPayouts?: number;
    paymentsToReview?: number;
}

export function AdminNavbar({user, pendingPayouts = 0, paymentsToReview = 0}: AdminNavbarProps) {
    const [isSigningOut, setIsSigningOut] = useState(false);

    const handleSignOut = async () => {
        setIsSigningOut(true);
        try {
            await adminLogoutAction();
        } catch {
            // Continue to redirect even if server call encountered an issue
        } finally {
            window.location.assign("/admin/login");
        }
    };

    return (
        <header className="border-b border-neutral-800 bg-neutral-900/60 backdrop-blur-md sticky top-0 z-30">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
                <div className="flex items-center gap-3">
                    <div
                        className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                        <ShieldCheck className="w-5 h-5"/>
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
                    <Link href="/admin/payments" className="flex items-center gap-1.5 text-sm text-neutral-300 hover:text-white">
                        Платежи
                        {paymentsToReview > 0 && (
                            <span
                                className="rounded-full bg-red-500/20 border border-red-500/40 px-1.5 text-[10px] font-bold text-red-300">
                                {paymentsToReview}
                            </span>
                        )}
                    </Link>
                    <Link href="/admin/payment-requisites" className="text-sm text-neutral-300 hover:text-white">Реквизиты</Link>
                    <Link href="/admin/calculator" className="text-sm text-neutral-300 hover:text-white">Комиссии</Link>
                    <Link href="/admin/cities" className="text-sm text-neutral-300 hover:text-white">Города</Link>
                    {user.role === "FOUNDER" && <>
                        <Link href="/admin/settings"
                              className="text-sm text-neutral-300 hover:text-white">Настройки</Link>
                        <Link href="/admin/team" className="text-sm text-neutral-300 hover:text-white">Команда</Link>
                        <Link href="/admin/partners"
                              className="text-sm text-neutral-300 hover:text-white">Партнёры</Link>
                        <Link href="/admin/deposit-addresses"
                              className="text-sm text-neutral-300 hover:text-white">Адреса</Link>
                        <Link href="/admin/payouts"
                              className="flex items-center gap-1.5 text-sm text-neutral-300 hover:text-white">
                            Выплаты
                            {pendingPayouts > 0 && (
                                <span
                                    className="rounded-full bg-amber-500/20 border border-amber-500/40 px-1.5 text-[10px] font-bold text-amber-300">
                                    {pendingPayouts}
                                </span>
                            )}
                        </Link>
                    </>}
                </nav>

                <div className="flex items-center gap-4">
                    <div
                        className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-neutral-800/80 border border-neutral-700/50 text-xs">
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
                            <User className="w-3.5 h-3.5 text-neutral-400"/>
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
                        disabled={isSigningOut}
                        onClick={handleSignOut}
                        className="text-neutral-400 hover:text-white hover:bg-neutral-800 gap-1.5 text-xs cursor-pointer"
                    >
                        {isSigningOut ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin"/>
                        ) : (
                            <LogOut className="w-3.5 h-3.5"/>
                        )}
                        <span className="hidden sm:inline">Sign Out</span>
                    </Button>
                </div>
            </div>
        </header>
    );
}
