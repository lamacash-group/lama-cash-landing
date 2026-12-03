"use client";

import {useCallback, useEffect, useRef, useState, type ReactNode} from "react";
import {ChevronLeft, ChevronRight} from "lucide-react";

type Props = {
    children: ReactNode;
    prevLabel: string;
    nextLabel: string;
};

/**
 * Горизонтальная лента карточек: нативный scroll-snap (свайп на мобилке,
 * трекпад/колесо на ПК) + стрелки и градиенты по краям, которые показывают,
 * что ленту можно листать. Карточки рендерятся на сервере и приходят children.
 */
export function CityScroller({children, prevLabel, nextLabel}: Props) {
    const trackRef = useRef<HTMLUListElement>(null);
    const [canPrev, setCanPrev] = useState(false);
    const [canNext, setCanNext] = useState(false);

    const update = useCallback(() => {
        const el = trackRef.current;
        if (!el) return;
        const max = el.scrollWidth - el.clientWidth;
        setCanPrev(el.scrollLeft > 4);
        setCanNext(el.scrollLeft < max - 4);
    }, []);

    useEffect(() => {
        const el = trackRef.current;
        if (!el) return;
        update();
        el.addEventListener("scroll", update, {passive: true});
        const ro = new ResizeObserver(update);
        ro.observe(el);
        return () => {
            el.removeEventListener("scroll", update);
            ro.disconnect();
        };
    }, [update]);

    const scrollByCard = (dir: 1 | -1) => {
        const el = trackRef.current;
        if (!el) return;
        const card = el.firstElementChild as HTMLElement | null;
        const gap = parseFloat(getComputedStyle(el).columnGap) || 0;
        const step = card ? card.offsetWidth + gap : el.clientWidth * 0.8;
        el.scrollBy({left: dir * step, behavior: "smooth"});
    };

    const arrowClass =
        "flex items-center justify-center w-11 h-11 rounded-full border border-white/10 bg-[#212124] text-white transition-colors duration-200 hover:bg-[#7134C2] hover:border-[#7134C2] disabled:opacity-30 disabled:pointer-events-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C7A7FF]";

    return (
        <div>
            <div className="flex justify-end gap-2 mb-5">
                <button
                    type="button"
                    onClick={() => scrollByCard(-1)}
                    disabled={!canPrev}
                    aria-label={prevLabel}
                    className={arrowClass}
                >
                    <ChevronLeft className="w-5 h-5"/>
                </button>
                <button
                    type="button"
                    onClick={() => scrollByCard(1)}
                    disabled={!canNext}
                    aria-label={nextLabel}
                    className={arrowClass}
                >
                    <ChevronRight className={`w-5 h-5 ${canNext && !canPrev ? "motion-safe:animate-nudge-x" : ""}`}/>
                </button>
            </div>

            <div className="relative -mx-4 md:mx-0">
                <ul
                    ref={trackRef}
                    className="flex gap-4 md:gap-6 overflow-x-auto snap-x snap-mandatory scroll-smooth list-none m-0 px-4 md:px-0 py-2 scroll-px-4 md:scroll-px-0 overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                >
                    {children}
                </ul>

                {/* Градиенты по краям: подсказка, что есть ещё карточки */}
                <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-y-0 left-0 w-8 md:w-16 bg-linear-to-r from-[#171717] to-transparent transition-opacity duration-300 ${canPrev ? "opacity-100" : "opacity-0"}`}
                />
                <div
                    aria-hidden="true"
                    className={`pointer-events-none absolute inset-y-0 right-0 w-10 md:w-20 bg-linear-to-l from-[#171717] to-transparent transition-opacity duration-300 ${canNext ? "opacity-100" : "opacity-0"}`}
                />
            </div>
        </div>
    );
}
