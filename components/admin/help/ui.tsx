// Строительные блоки статей помощи. Серверные компоненты без состояния.
import Image from "next/image";
import Link from "next/link";
import { Info, Lightbulb, TriangleAlert, ZoomIn } from "lucide-react";
import { cn } from "@/lib/utils";
import { REQUEST_STATUS_CLASSES, REQUEST_STATUS_LABELS } from "@/lib/partners/labels";
import { HELP_SHOTS, type HelpShotName } from "./shots";

/** Обёртка статьи: оформляет обычные p, ul, ol, h2, h3, table, code внутри. */
export function ArticleBody({ children }: { children: React.ReactNode }) {
  return (
    <div
      className={cn(
        "space-y-4 text-[15px] leading-7 text-neutral-300",
        "[&_h2]:scroll-mt-24 [&_h2]:pt-6 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:text-white",
        "[&_h3]:scroll-mt-24 [&_h3]:pt-2 [&_h3]:text-base [&_h3]:font-semibold [&_h3]:text-white",
        "[&_strong]:font-semibold [&_strong]:text-white",
        "[&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5 [&_ol]:list-decimal [&_ol]:space-y-2 [&_ol]:pl-5",
        "[&_li]:pl-1 [&_li::marker]:text-neutral-500",
        "[&_code]:rounded [&_code]:bg-neutral-800 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:font-mono [&_code]:text-[13px] [&_code]:text-neutral-100",
        "[&_a]:text-cyan-300 [&_a:hover]:underline",
      )}
    >
      {children}
    </div>
  );
}

export function Lead({ children }: { children: React.ReactNode }) {
  return <p className="text-base leading-7 text-neutral-200">{children}</p>;
}

/** Скриншот с подписью; клик открывает полный размер в новой вкладке. */
export function Shot({ name, alt, caption }: { name: HelpShotName; alt: string; caption?: React.ReactNode }) {
  const image = HELP_SHOTS[name];
  return (
    <figure className="my-6 space-y-2">
      <a
        href={image.src}
        target="_blank"
        rel="noreferrer"
        className="group relative block overflow-hidden rounded-xl border border-neutral-800 bg-neutral-950 shadow-lg shadow-black/30"
        title="Открыть в полном размере"
      >
        <Image
          src={image}
          alt={alt}
          sizes="(min-width: 1024px) 880px, 100vw"
          className="h-auto w-full"
          placeholder="blur"
        />
        <span className="absolute right-2 top-2 hidden items-center gap-1 rounded-md bg-black/70 px-2 py-1 text-xs text-neutral-200 group-hover:inline-flex">
          <ZoomIn className="h-3.5 w-3.5" /> Увеличить
        </span>
      </a>
      {caption && <figcaption className="text-sm text-neutral-500">{caption}</figcaption>}
    </figure>
  );
}

const NOTE_STYLES = {
  info: { icon: Info, className: "border-sky-800/60 bg-sky-950/30 text-sky-100", iconClass: "text-sky-300" },
  tip: { icon: Lightbulb, className: "border-emerald-800/60 bg-emerald-950/30 text-emerald-50", iconClass: "text-emerald-300" },
  warn: { icon: TriangleAlert, className: "border-amber-700/60 bg-amber-950/30 text-amber-50", iconClass: "text-amber-300" },
} as const;

/** Выноска: info — пояснение, tip — совет, warn — важно, легко ошибиться. */
export function Note({ tone = "info", title, children }: { tone?: keyof typeof NOTE_STYLES; title?: string; children: React.ReactNode }) {
  const style = NOTE_STYLES[tone];
  const Icon = style.icon;
  return (
    <div className={cn("my-5 flex gap-3 rounded-xl border p-4 text-sm leading-6", style.className)}>
      <Icon className={cn("mt-0.5 h-4 w-4 shrink-0", style.iconClass)} />
      <div className="space-y-1 [&_p]:text-inherit">
        {title && <div className="font-semibold">{title}</div>}
        {children}
      </div>
    </div>
  );
}

/** Название кнопки, вкладки или пункта меню так, как оно написано в интерфейсе. */
export function Ui({ children }: { children: React.ReactNode }) {
  return (
    <span className="whitespace-nowrap rounded-md border border-neutral-700 bg-neutral-800/80 px-1.5 py-0.5 text-[13px] font-medium text-white">
      {children}
    </span>
  );
}

/** Бейдж статуса заявки в тех же цветах, что в CRM. */
export function Status({ code }: { code: keyof typeof REQUEST_STATUS_LABELS | string }) {
  return (
    <span className={cn("inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-xs font-semibold align-middle", REQUEST_STATUS_CLASSES[code])}>
      {REQUEST_STATUS_LABELS[code] ?? code}
    </span>
  );
}

/** Ссылка на другую статью помощи. */
export function HelpLink({ slug, hash, children }: { slug: string; hash?: string; children: React.ReactNode }) {
  return <Link href={`/admin/help/${slug}${hash ? `#${hash}` : ""}`}>{children}</Link>;
}

/** Простая таблица: первая строка — заголовок. */
export function Table({ head, rows }: { head: React.ReactNode[]; rows: React.ReactNode[][] }) {
  return (
    <div className="my-5 overflow-x-auto rounded-xl border border-neutral-800">
      <table className="w-full min-w-[560px] text-left text-sm">
        <thead className="bg-neutral-950/80 text-xs uppercase tracking-wide text-neutral-500">
          <tr>{head.map((cell, index) => <th key={index} className="p-3 font-medium">{cell}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-neutral-800">
          {rows.map((row, rowIndex) => (
            <tr key={rowIndex} className="align-top">
              {row.map((cell, cellIndex) => <td key={cellIndex} className="p-3 leading-6 text-neutral-300">{cell}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Нумерованные шаги с крупными номерами. */
export function Steps({ children }: { children: React.ReactNode }) {
  return (
    <ol className="my-5 !list-none space-y-3 !pl-0 [counter-reset:step] [&>li]:relative [&>li]:rounded-xl [&>li]:border [&>li]:border-neutral-800 [&>li]:bg-neutral-900/40 [&>li]:py-3 [&>li]:pl-14 [&>li]:pr-4 [&>li]:[counter-increment:step] [&>li]:before:absolute [&>li]:before:left-4 [&>li]:before:top-3 [&>li]:before:flex [&>li]:before:h-7 [&>li]:before:w-7 [&>li]:before:items-center [&>li]:before:justify-center [&>li]:before:rounded-full [&>li]:before:bg-cyan-500/15 [&>li]:before:text-sm [&>li]:before:font-semibold [&>li]:before:text-cyan-300 [&>li]:before:content-[counter(step)]">
      {children}
    </ol>
  );
}
