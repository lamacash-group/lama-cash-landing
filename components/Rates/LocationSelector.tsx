"use client";

import {useState, useEffect, useMemo} from "react";
import {useLocale, useTranslations} from "next-intl";
import {Dialog, DialogContent, DialogHeader} from "@/components/ui/dialog";
import {Drawer, DrawerContent, DrawerHeader, DrawerTitle} from "@/components/ui/drawer";
import {ChevronLeft, Search} from "lucide-react";
import {locations as fallbackLocations, Location} from "@/lib/data/calculator-mocks";
import Image from "next/image";
import {compareCities, localizedCityName, localizedCountryName, locationMatchesQuery} from "@/lib/rates/location-names";

interface LocationSelectorProps {
    isOpen: boolean;
    onOpenChange: (open: boolean) => void;
    selectedLocation: Location | null;
    onSelect: (location: Location) => void;
    locations?: Location[];
}

/** value совпадает с category страны в БД, key: подпись из messages LocationSelector.categories. */
const categories = [
    {value: "Всі", key: "all"},
    {value: "Україна", key: "ukraine"},
    {value: "Країни ЄС", key: "eu"},
    {value: "США", key: "usa"},
    {value: "Азія", key: "asia"},
] as const;

export function LocationSelector({isOpen, onOpenChange, selectedLocation, onSelect, locations = fallbackLocations}: LocationSelectorProps) {
    const t = useTranslations("LocationSelector");
    const locale = useLocale();
    const [activeCategory, setActiveCategory] = useState<string>("Всі");
    const [query, setQuery] = useState("");
    const [isDesktop, setIsDesktop] = useState(false);

    useEffect(() => {
        const checkMedia = () => setIsDesktop(window.matchMedia("(min-width: 768px)").matches);
        checkMedia();
        window.addEventListener("resize", checkMedia);
        return () => window.removeEventListener("resize", checkMedia);
    }, []);

    // Поиск идёт по всем странам сразу, вкладка категории при этом не мешает найти город
    const filteredLocations = useMemo(() => {
        if (query.trim()) return locations.filter((l) => locationMatchesQuery(l, query));
        return activeCategory === "Всі" ? locations : locations.filter((l) => l.category === activeCategory);
    }, [locations, activeCategory, query]);

    const grouped = filteredLocations.reduce((acc, loc) => {
        if (!acc[loc.country]) {
            acc[loc.country] = {
                name: localizedCountryName(loc, locale),
                flagColor: loc.iconPlaceholderColor,
                iconPath: loc.iconPath,
                cities: []
            };
        }
        acc[loc.country].cities.push(loc);
        return acc;
    }, {} as Record<string, { name: string, flagColor: string, iconPath?: string, cities: Location[] }>);

    // Сервер сортирует по украинским названиям; на /ru и /en пересортировываем по названиям на языке страницы
    for (const group of Object.values(grouped)) {
        group.cities.sort((a, b) => compareCities(
            {name: localizedCityName(a, locale), sortOrder: a.sortOrder},
            {name: localizedCityName(b, locale), sortOrder: b.sortOrder},
        ));
    }

    const Content = (
        <div className="flex flex-col h-full overflow-hidden">
            <div className="p-4 flex-1 overflow-hidden flex flex-col">

                {/* Search */}
                <div className="relative mb-3">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-gray-400"/>
                    <input
                        type="search"
                        value={query}
                        onChange={(e) => setQuery(e.target.value)}
                        placeholder={t("searchPlaceholder")}
                        aria-label={t("searchLabel")}
                        className="w-full rounded-[6px] border border-[#171717] py-2 pl-9 pr-3 text-base md:text-sm outline-none focus:border-[#7134c2]"
                    />
                </div>

                {/* Filter Pills */}
                <div className="flex flex-wrap w-full gap-2 pb-4 mb-4">
                    {categories.map((cat) => (
                        <button
                            key={cat.value}
                            type="button"
                            onClick={() => {
                                setActiveCategory(cat.value);
                                setQuery("");
                            }}
                            className={`grow px-4 py-2 rounded-[6px] cursor-pointer whitespace-nowrap text-sm border ${
                                activeCategory === cat.value && !query.trim()
                                    ? "bg-[#171717] text-white border-[#171717]"
                                    : "bg-transparent text-black border-[#171717]"
                            }`}
                        >
                            {t(`categories.${cat.key}`)}
                        </button>
                    ))}
                </div>

                {/* List */}
                <div className="flex-1 overflow-y-auto space-y-4">
                    {filteredLocations.length === 0 && (
                        <p className="px-4 py-6 text-center text-sm text-gray-500">{t("notFound")}</p>
                    )}
                    {Object.entries(grouped).map(([country, data]) => (
                        <div key={country}>
                            <div className="flex items-center gap-2 mb-2 px-4">
                                <div
                                    className={`w-6 h-6 rounded-sm overflow-hidden shrink-0 flex items-center justify-center ${!data.iconPath ? data.flagColor : 'bg-transparent'}`}>
                                    {data.iconPath && (
                                        <Image
                                            src={data.iconPath}
                                            alt={data.name}
                                            width={25}
                                            height={25}
                                            className="w-full h-full object-cover"
                                        />
                                    )}
                                </div>
                                <span className="font-bold text-sm text-gray-700">{data.name}</span>
                            </div>
                            <div className="space-y-1">
                                {data.cities.map((loc) => (
                                    <div
                                        key={loc.id}
                                        onClick={() => onSelect(loc)}
                                        className={`p-2 gap-3 px-4 rounded-[5px]  cursor-pointer ${
                                            selectedLocation?.id === loc.id ? "bg-[#5EF6BA]" : "hover:bg-gray-50"
                                        }`}
                                    >
                                        {localizedCityName(loc, locale)}
                                    </div>
                                ))}
                            </div>
                        </div>
                    ))}
                </div>
            </div>

            <div className="p-4 flex gap-4 bg-white font-getvoip">
                <button
                    onClick={() => onOpenChange(false)}
                    className="flex-1 flex items-center cursor-pointer justify-evenly gap-2 py-3 rounded-[6px] border border-[#171717] font-bold text-base max-md:text-[10px] uppercase"
                >
                    <ChevronLeft className="w-5 h-5"/>
                    {t("back")}
                </button>
                <button
                    onClick={() => onOpenChange(false)}
                    className="flex-1 py-3 rounded-[6px] cursor-pointer bg-[#171717] text-white font-bold text-base max-md:text-[10px] uppercase"
                >
                    {t("calculate")}
                </button>
            </div>
        </div>
    );

    if (isDesktop) {
        return (
            <Dialog open={isOpen} onOpenChange={onOpenChange}>
                <DialogContent className="max-w-md h-[80vh] flex flex-col p-0 z-80">
                    <DialogHeader className="p-2">
                        {/*<DialogTitle>Виберіть валюту</DialogTitle>*/}
                    </DialogHeader>
                    {Content}
                </DialogContent>
            </Dialog>
        );
    }

    return (
        <Drawer open={isOpen} onOpenChange={onOpenChange}>
            <DrawerContent className="h-[85vh] z-80">
                <DrawerHeader className="hidden">
                    <DrawerTitle>{t("title")}</DrawerTitle>
                </DrawerHeader>
                {Content}
            </DrawerContent>
        </Drawer>
    );
}
