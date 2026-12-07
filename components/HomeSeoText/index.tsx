import {getTranslations} from "next-intl/server";
import {SeoArticle} from "@/components/SeoArticle";
import {SeoCollapsible} from "./Collapsible";

type Props = {
    html: string;
};

/** SEO-текст главной из content/seo/pages/home.ts, свёрнутый по умолчанию. */
export async function HomeSeoText({html}: Props) {
    const t = await getTranslations("SeoText");

    return (
        <div className="w-full bg-[#f0f0f2] px-4 pt-16 pb-4 font-rubik max-sm:pt-8">
            <div className="mx-auto max-w-4xl rounded-3xl bg-white p-6 sm:p-8 md:p-10">
                <SeoCollapsible expandLabel={t("expand")} collapseLabel={t("collapse")}>
                    <SeoArticle html={html} className="prose-lama"/>
                </SeoCollapsible>
            </div>
        </div>
    );
}
