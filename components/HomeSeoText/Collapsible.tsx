"use client";

import React, {useRef, useState} from "react";
import {ChevronDown} from "lucide-react";
import {cn} from "@/lib/utils";

type Props = {
    children: React.ReactNode;
    expandLabel: string;
    collapseLabel: string;
};

/**
 * Сворачивает длинный SEO-текст. Весь текст всегда в DOM (для поисковиков),
 * скрывается только визуально.
 */
export function SeoCollapsible({children, expandLabel, collapseLabel}: Props) {
    const [open, setOpen] = useState(false);
    const rootRef = useRef<HTMLDivElement>(null);

    const toggle = () => {
        if (open) {
            rootRef.current?.scrollIntoView({behavior: "smooth", block: "start"});
        }
        setOpen((value) => !value);
    };

    return (
        <div ref={rootRef} className="scroll-mt-6">
            <div className={cn("relative", !open && "max-h-144 overflow-hidden")}>
                {children}
                {!open && (
                    <div className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-linear-to-t from-white to-transparent"/>
                )}
            </div>
            <button
                type="button"
                onClick={toggle}
                aria-expanded={open}
                className="mt-6 inline-flex items-center gap-2 rounded-full border border-[#171717] px-5 py-3 text-sm font-semibold text-[#171717] transition hover:bg-[#171717] hover:text-white"
            >
                {open ? collapseLabel : expandLabel}
                <ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")}/>
            </button>
        </div>
    );
}
