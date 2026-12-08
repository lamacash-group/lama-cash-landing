import {prepareSeoHtml} from "@/content/seo/prepare-html";
import {cn} from "@/lib/utils";

type Props = {
    html: string;
    className?: string;
};

/**
 * Выводит SEO-текст из content/seo. Контент лежит в репозитории (не пользовательский ввод),
 * поэтому dangerouslySetInnerHTML здесь безопасен.
 */
export function SeoArticle({html, className}: Props) {
    return (
        <div
            className={cn("prose-seo", className)}
            dangerouslySetInnerHTML={{__html: prepareSeoHtml(html)}}
        />
    );
}
