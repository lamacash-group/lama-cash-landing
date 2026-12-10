"use client";

import {useState} from "react";
import Link from "next/link";
import Image from "next/image";
import {usePathname} from "next/navigation";
import type {LucideIcon} from "lucide-react";
import {
    ArrowDownToLine,
    ChevronDown,
    CircleHelp,
    Coins,
    CreditCard,
    Handshake,
    ListChecks,
    Loader2,
    LogOut,
    MapPin,
    Menu,
    Percent,
    Settings,
    ShieldCheck,
    User,
    Users,
    Wallet,
} from "lucide-react";
import {
    DropdownMenu,
    DropdownMenuContent,
    DropdownMenuItem,
    DropdownMenuLabel,
    DropdownMenuSeparator,
    DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {Badge} from "@/components/ui/badge";
import {cn} from "@/lib/utils";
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

type NavItem = {
    href: string;
    label: string;
    icon: LucideIcon;
    /** Счётчик у пункта: red — ждёт разбора, amber — ждёт решения. */
    count?: number;
    tone?: "red" | "amber";
};

type NavGroup = { label: string; items: NavItem[] };

function isActive(pathname: string, href: string): boolean {
    if (href === "/admin") return pathname === "/admin" || pathname.startsWith("/admin/requests");
    return pathname === href || pathname.startsWith(`${href}/`);
}

function Count({value, tone = "red"}: { value?: number; tone?: NavItem["tone"] }) {
    if (!value) return null;
    return (
        <span
            className={cn(
                "rounded-full border px-1.5 text-[10px] font-bold leading-4",
                tone === "red" ? "border-red-500/40 bg-red-500/20 text-red-300" : "border-amber-500/40 bg-amber-500/20 text-amber-300",
            )}
        >
            {value}
        </span>
    );
}

const linkClass = (active: boolean) =>
    cn(
        "flex items-center gap-1.5 whitespace-nowrap rounded-md px-2.5 py-1.5 text-sm transition-colors",
        active ? "bg-neutral-800 text-white" : "text-neutral-300 hover:bg-neutral-800/60 hover:text-white",
    );

const menuContentClass = "w-60 border border-neutral-800 bg-neutral-900 text-neutral-200";

function MenuLink({item, active}: { item: NavItem; active: boolean }) {
    const Icon = item.icon;
    return (
        <DropdownMenuItem asChild className={cn("cursor-pointer gap-2", active && "bg-neutral-800 text-white")}>
            <Link href={item.href}>
                <Icon className="h-4 w-4 text-neutral-400"/>
                <span className="flex-1">{item.label}</span>
                <Count value={item.count} tone={item.tone}/>
            </Link>
        </DropdownMenuItem>
    );
}

/** Выпадающий раздел в шапке: подсвечивается, если открыта одна из его страниц. */
function NavDropdown({group, pathname}: { group: NavGroup; pathname: string }) {
    const active = group.items.some((item) => isActive(pathname, item.href));
    const total = group.items.reduce((sum, item) => sum + (item.count ?? 0), 0);
    const tone = group.items.find((item) => item.count)?.tone;
    return (
        <DropdownMenu modal={false}>
            <DropdownMenuTrigger className={cn(linkClass(active), "cursor-pointer outline-none data-[state=open]:bg-neutral-800 data-[state=open]:text-white")}>
                {group.label}
                <Count value={total} tone={tone}/>
                <ChevronDown className="h-3.5 w-3.5 text-neutral-500"/>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className={menuContentClass}>
                {group.items.map((item) => <MenuLink key={item.href} item={item} active={isActive(pathname, item.href)}/>)}
            </DropdownMenuContent>
        </DropdownMenu>
    );
}

export function AdminNavbar({user, pendingPayouts = 0, paymentsToReview = 0}: AdminNavbarProps) {
    const pathname = usePathname();
    const [isSigningOut, setIsSigningOut] = useState(false);
    const isFounder = user.role === "FOUNDER";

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

    // Частые разделы — прямыми ссылками, справочники и управление — выпадающими меню.
    const primary: NavItem[] = [
        {href: "/admin", label: "Заявки", icon: ListChecks},
        {href: "/admin/payments", label: "Платежи", icon: ArrowDownToLine, count: paymentsToReview, tone: "red"},
    ];
    const groups: NavGroup[] = [
        {
            label: "Справочники",
            items: [
                {href: "/admin/calculator", label: "Комиссии и валюты", icon: Percent},
                {href: "/admin/payment-requisites", label: "Реквизиты для оплаты", icon: CreditCard},
                {href: "/admin/cities", label: "Города", icon: MapPin},
            ],
        },
        ...(isFounder ? [{
            label: "Управление",
            items: [
                {href: "/admin/partners", label: "Партнёры", icon: Handshake},
                {href: "/admin/payouts", label: "Выплаты партнёрам", icon: Coins, count: pendingPayouts, tone: "amber" as const},
                {href: "/admin/deposit-addresses", label: "Адреса депозита", icon: Wallet},
                {href: "/admin/team", label: "Команда", icon: Users},
                {href: "/admin/settings", label: "Настройки", icon: Settings},
            ],
        }] : []),
    ];
    const anyCount = paymentsToReview > 0 || (isFounder && pendingPayouts > 0);

    return (
        <header className="border-b border-neutral-800 bg-neutral-900/60 backdrop-blur-md sticky top-0 z-30">
            <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
                <div className="flex min-w-0 items-center gap-6">
                    <Link href="/admin" className="flex shrink-0 items-center gap-3">
                        <div
                            className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                            <ShieldCheck className="w-5 h-5"/>
                        </div>
                        <div className="hidden whitespace-nowrap sm:block">
                            <span className="font-bold text-white text-base tracking-wide">LAMA CASH</span>
                            <span className="text-xs text-neutral-400 ml-2 hidden xl:inline">Manager CRM</span>
                        </div>
                    </Link>

                    <nav aria-label="Разделы CRM" className="hidden items-center gap-1 lg:flex">
                        {primary.map((item) => (
                            <Link key={item.href} href={item.href} className={linkClass(isActive(pathname, item.href))}>
                                {item.label}
                                <Count value={item.count} tone={item.tone}/>
                            </Link>
                        ))}
                        {groups.map((group) => <NavDropdown key={group.label} group={group} pathname={pathname}/>)}
                    </nav>
                </div>

                <div className="flex shrink-0 items-center gap-2">
                    {/* Узкий экран: все разделы в одном меню. */}
                    <DropdownMenu modal={false}>
                        <DropdownMenuTrigger
                            aria-label="Меню разделов"
                            className="relative flex items-center rounded-md border border-neutral-700/50 p-2 text-neutral-300 outline-none hover:bg-neutral-800 hover:text-white lg:hidden cursor-pointer">
                            <Menu className="h-4 w-4"/>
                            {anyCount && <span className="absolute -right-0.5 -top-0.5 h-2 w-2 rounded-full bg-red-400"/>}
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className={menuContentClass}>
                            {primary.map((item) => <MenuLink key={item.href} item={item} active={isActive(pathname, item.href)}/>)}
                            {groups.map((group) => (
                                <div key={group.label}>
                                    <DropdownMenuSeparator className="bg-neutral-800"/>
                                    <DropdownMenuLabel className="text-[11px] uppercase tracking-wider text-neutral-500">{group.label}</DropdownMenuLabel>
                                    {group.items.map((item) => <MenuLink key={item.href} item={item} active={isActive(pathname, item.href)}/>)}
                                </div>
                            ))}
                        </DropdownMenuContent>
                    </DropdownMenu>

                    <Link
                        href="/admin/help"
                        title="Помощь по CRM"
                        aria-label="Помощь по CRM"
                        className={cn(
                            "flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-xs",
                            isActive(pathname, "/admin/help")
                                ? "border-cyan-700/60 bg-cyan-500/10 text-cyan-200"
                                : "border-neutral-700/50 text-neutral-300 hover:bg-neutral-800 hover:text-white",
                        )}
                    >
                        <CircleHelp className="w-4 h-4"/>
                        <span className="hidden xl:inline">Помощь</span>
                    </Link>

                    <DropdownMenu modal={false}>
                        <DropdownMenuTrigger
                            aria-label="Профиль"
                            className="flex items-center gap-2 rounded-full border border-neutral-700/50 bg-neutral-800/80 px-3 py-1.5 text-xs outline-none hover:border-neutral-600 cursor-pointer">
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
                            <span className="hidden max-w-48 truncate font-medium text-neutral-200 xl:inline">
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
                            <ChevronDown className="h-3.5 w-3.5 text-neutral-500"/>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className={menuContentClass}>
                            <DropdownMenuLabel className="font-normal">
                                <div className="truncate text-sm text-white">{user.name ?? "Сотрудник"}</div>
                                {user.email && <div className="truncate text-xs text-neutral-400">{user.email}</div>}
                            </DropdownMenuLabel>
                            <DropdownMenuSeparator className="bg-neutral-800"/>
                            <DropdownMenuItem asChild className="cursor-pointer gap-2">
                                <Link href="/admin/help">
                                    <CircleHelp className="h-4 w-4 text-neutral-400"/> Помощь по CRM
                                </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem
                                disabled={isSigningOut}
                                onSelect={(event) => {
                                    event.preventDefault();
                                    void handleSignOut();
                                }}
                                className="cursor-pointer gap-2 text-red-300 focus:text-red-200"
                            >
                                {isSigningOut ? <Loader2 className="h-4 w-4 animate-spin"/> : <LogOut className="h-4 w-4"/>}
                                Выйти
                            </DropdownMenuItem>
                        </DropdownMenuContent>
                    </DropdownMenu>
                </div>
            </div>
        </header>
    );
}
