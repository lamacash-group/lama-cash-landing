"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BookOpen } from "lucide-react";
import { cn } from "@/lib/utils";
import { HELP_GROUPS, visibleHelpArticles } from "./meta";

export function HelpSidebar({ isFounder }: { isFounder: boolean }) {
  const pathname = usePathname();
  const articles = visibleHelpArticles(isFounder);

  return (
    <nav aria-label="Разделы помощи" className="space-y-5 text-sm">
      <Link
        href="/admin/help"
        className={cn(
          "flex items-center gap-2 rounded-lg px-3 py-2 font-medium",
          pathname === "/admin/help" ? "bg-neutral-800 text-white" : "text-neutral-300 hover:bg-neutral-900 hover:text-white",
        )}
      >
        <BookOpen className="h-4 w-4" /> Все разделы
      </Link>
      {HELP_GROUPS.map((group) => {
        const items = articles.filter((article) => article.group === group);
        if (items.length === 0) return null;
        return (
          <div key={group} className="space-y-1">
            <div className="px-3 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">{group}</div>
            {items.map((article) => {
              const active = pathname === `/admin/help/${article.slug}`;
              const Icon = article.icon;
              return (
                <Link
                  key={article.slug}
                  href={`/admin/help/${article.slug}`}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "flex items-center gap-2 rounded-lg px-3 py-1.5",
                    active ? "bg-cyan-500/10 text-cyan-200" : "text-neutral-400 hover:bg-neutral-900 hover:text-white",
                  )}
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  {article.title}
                </Link>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}
