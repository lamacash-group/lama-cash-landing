import Link from "next/link";
import { ArrowRight, LifeBuoy } from "lucide-react";
import { requirePageStaff } from "@/lib/auth/require-staff";
import { HELP_GROUPS, visibleHelpArticles } from "@/components/admin/help/meta";

export const dynamic = "force-dynamic";

const QUICK_QUESTIONS = [
  { q: "Пришла новая заявка, что делать?", slug: "workflows" },
  { q: "Клиент оплатил, а заявка не сдвинулась", slug: "faq" },
  { q: "Пришло меньше или больше, чем нужно", slug: "payments" },
  { q: "Не нажимается «Выплачено, завершить»", slug: "aml" },
];

export default async function AdminHelpPage() {
  const user = await requirePageStaff();
  const articles = visibleHelpArticles(user.role === "FOUNDER");

  return (
    <div className="space-y-8">
      <div className="flex items-start gap-4">
        <div className="rounded-xl border border-cyan-500/20 bg-cyan-500/10 p-3 text-cyan-300">
          <LifeBuoy className="h-6 w-6" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-white sm:text-3xl">Помощь по CRM</h1>
          <p className="mt-1 max-w-2xl text-sm text-neutral-400">
            Как работать с заявками, платежами и справочниками. Если что-то непонятно, начните со статьи
            «Как провести заявку» или найдите свой вопрос ниже.
          </p>
        </div>
      </div>

      <section className="rounded-xl border border-neutral-800 bg-neutral-900/40 p-4">
        <h2 className="mb-3 text-sm font-semibold text-white">Частые вопросы</h2>
        <div className="grid gap-2 sm:grid-cols-2">
          {QUICK_QUESTIONS.map((item) => (
            <Link
              key={item.q}
              href={`/admin/help/${item.slug}`}
              className="flex items-center justify-between gap-3 rounded-lg border border-neutral-800 px-3 py-2 text-sm text-neutral-300 hover:border-neutral-700 hover:text-white"
            >
              {item.q}
              <ArrowRight className="h-4 w-4 shrink-0 text-neutral-500" />
            </Link>
          ))}
        </div>
      </section>

      {HELP_GROUPS.map((group) => {
        const items = articles.filter((article) => article.group === group);
        if (items.length === 0) return null;
        return (
          <section key={group} className="space-y-3">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">{group}</h2>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {items.map((article) => {
                const Icon = article.icon;
                return (
                  <Link
                    key={article.slug}
                    href={`/admin/help/${article.slug}`}
                    className="group rounded-xl border border-neutral-800 bg-neutral-900/50 p-4 transition-colors hover:border-cyan-700/60 hover:bg-neutral-900"
                  >
                    <div className="flex items-center gap-2 font-semibold text-white">
                      <Icon className="h-4 w-4 text-cyan-300" />
                      {article.title}
                    </div>
                    <p className="mt-1.5 text-sm text-neutral-400">{article.summary}</p>
                  </Link>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
