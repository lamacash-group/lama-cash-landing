import { Check, X } from "lucide-react";
import { ORDER_STEPS, type OrderProgress } from "@/lib/requests/order-flow";

type Props = {
    progress: OrderProgress;
    labels: Record<(typeof ORDER_STEPS)[number], string>;
    /** Подпись шага, на котором заявка закрылась (Скасовано / Час вичерпано / Відхилено). */
    closedLabel?: string;
    createdAt: string;
};

/** Этапы заявки. Пройденные шаги отмечены галочкой, закрытая заявка показывает крестик на шаге, где остановилась. */
export function OrderStepper({progress, labels, closedLabel, createdAt}: Props) {
    return (
        <ol className="grid grid-cols-5 gap-1" aria-label="progress">
            {ORDER_STEPS.map((step, index) => {
                const passed = progress.done || index < progress.current;
                const isCurrent = !progress.done && index === progress.current;
                const closedHere = isCurrent && progress.closed;
                const label = closedHere && closedLabel ? closedLabel : labels[step];
                const lineActive = index < progress.current || progress.done;
                return (
                    <li key={step} className="relative flex flex-col items-center text-center"
                        aria-current={isCurrent ? "step" : undefined}>
                        {index > 0 && (
                            <span aria-hidden
                                  className={`absolute top-3.5 right-1/2 h-0.5 w-full -translate-y-1/2 ${lineActive ? "bg-[#7134C2]" : "bg-neutral-300"}`}/>
                        )}
                        <span
                            className={`relative z-10 flex h-7 w-7 items-center justify-center rounded-full border-2 text-xs font-bold ${
                                closedHere
                                    ? "border-red-500 bg-red-50 text-red-600"
                                    : passed
                                        ? "border-[#7134C2] bg-[#7134C2] text-white"
                                        : isCurrent
                                            ? "border-[#7134C2] bg-white text-[#7134C2] ring-4 ring-[#B088F4]/30"
                                            : "border-neutral-300 bg-white text-neutral-400"
                            }`}
                        >
                            {closedHere ? <X className="h-4 w-4"/> : passed ? <Check className="h-4 w-4"/> : index + 1}
                        </span>
                        <span
                            className={`mt-2 text-[11px] leading-tight sm:text-xs ${closedHere ? "font-semibold text-red-600" : isCurrent ? "font-semibold text-[#171717]" : passed ? "text-neutral-700" : "text-neutral-400"}`}>
                            {label}
                        </span>
                        {index === 0 && (
                            <span className="mt-0.5 hidden text-[10px] text-neutral-400 sm:block">{createdAt}</span>
                        )}
                    </li>
                );
            })}
        </ol>
    );
}
