import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, ChevronLeft, ChevronRight } from "lucide-react";
import { requirePageStaff } from "@/lib/auth/require-staff";
import { findHelpArticle, visibleHelpArticles } from "@/components/admin/help/meta";
import { HELP_CONTENT } from "@/components/admin/help/articles";
import { ArticleBody } from "@/components/admin/help/ui";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const article = findHelpArticle(slug);
  return { title: article ? `${article.title} · Помощь | LAMA CASH` : "Помощь | LAMA CASH" };
}

export default async function AdminHelpArticlePage({ params }: Props) {
  const { slug } = await params;
  const user = await requirePageStaff();
  const articles = visibleHelpArticles(user.role === "FOUNDER");
  const index = articles.findIndex((article) => article.slug === slug);
  const Content = HELP_CONTENT[slug];
  if (index === -1 || !Content) notFound();

  const article = articles[index];
  const prev = articles[index - 1];
  const next = articles[index + 1];
  const Icon = article.icon;

  return (
    <article className="max-w-[880px]">
      <Link href="/admin/help" className="inline-flex items-center gap-2 text-sm text-neutral-400 hover:text-white lg:hidden">
        <ArrowLeft className="h-4 w-4" /> Все разделы помощи
      </Link>
      <div className="mt-2 text-xs font-semibold uppercase tracking-wider text-neutral-500 lg:mt-0">{article.group}</div>
      <h1 className="mt-1 flex items-center gap-3 text-2xl font-bold text-white sm:text-3xl">
        <Icon className="h-6 w-6 text-cyan-300" />
        {article.title}
      </h1>

      <div className="mt-6">
        <ArticleBody>
          <Content />
        </ArticleBody>
      </div>

      <nav className="mt-12 grid gap-3 border-t border-neutral-800 pt-6 sm:grid-cols-2">
        {prev ? (
          <Link href={`/admin/help/${prev.slug}`} className="rounded-xl border border-neutral-800 p-4 hover:border-neutral-700">
            <div className="flex items-center gap-1 text-xs text-neutral-500"><ChevronLeft className="h-3.5 w-3.5" /> Назад</div>
            <div className="mt-1 font-medium text-white">{prev.title}</div>
          </Link>
        ) : <span />}
        {next && (
          <Link href={`/admin/help/${next.slug}`} className="rounded-xl border border-neutral-800 p-4 text-right hover:border-neutral-700">
            <div className="flex items-center justify-end gap-1 text-xs text-neutral-500">Дальше <ChevronRight className="h-3.5 w-3.5" /></div>
            <div className="mt-1 font-medium text-white">{next.title}</div>
          </Link>
        )}
      </nav>
    </article>
  );
}
