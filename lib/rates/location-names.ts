/**
 * Названия городов и стран калькулятора на языке страницы, порядок и поиск.
 * Чистые функции: используются и сервером (конфиг калькулятора, админка), и клиентом (выбор локации).
 * Основное название украинское: его хранят заявка, CRM и фид. ru/en только для показа на сайте.
 */

export type LocationLocale = "uk" | "ru" | "en";

export type LocalizedLocationNames = {
  city: string;
  cityRu?: string | null;
  cityEn?: string | null;
  country: string;
  countryRu?: string | null;
  countryEn?: string | null;
};

function pick(uk: string, ru: string | null | undefined, en: string | null | undefined, locale: string): string {
  if (locale === "ru" && ru) return ru;
  if (locale === "en" && en) return en;
  return uk;
}

export function localizedCityName(location: LocalizedLocationNames, locale: string): string {
  return pick(location.city, location.cityRu, location.cityEn, locale);
}

export function localizedCountryName(location: LocalizedLocationNames, locale: string): string {
  return pick(location.country, location.countryRu, location.countryEn, locale);
}

/** Сравнение без регистра и апострофов: «Солом'янка» и «Солом’янка» совпадают. */
export function normalizeLocationText(value: string): string {
  return value.toLowerCase().replace(/[’'`ʼ]/g, "").replace(/ё/g, "е").trim();
}

/** Подходит ли локация под поисковую строку: ищем по всем языкам и коду Obmify. */
export function locationMatchesQuery(
  location: LocalizedLocationNames & { exchangeCode?: string | null },
  query: string,
): boolean {
  const q = normalizeLocationText(query);
  if (!q) return true;
  return [
    location.city,
    location.cityRu,
    location.cityEn,
    location.country,
    location.countryRu,
    location.countryEn,
    location.exchangeCode,
  ].some((value) => value && normalizeLocationText(value).includes(q));
}

/** Порядок городов: меньший sortOrder выше, при равном порядке по украинскому алфавиту. */
export function compareCities(
  a: { name: string; sortOrder?: number | null },
  b: { name: string; sortOrder?: number | null },
): number {
  const byOrder = (a.sortOrder ?? 100) - (b.sortOrder ?? 100);
  return byOrder !== 0 ? byOrder : a.name.localeCompare(b.name, "uk");
}

/**
 * Порядок для списка «страна → города»: страна выше, если выше её лучший город (Киев с порядком 10 поднимает
 * Украину наверх); при равенстве страны по алфавиту, внутри страны compareCities.
 */
export function sortCitiesForDisplay<T extends { name: string; sortOrder?: number | null; countryId: string; countryName: string }>(
  cities: T[],
): T[] {
  const countryRank = new Map<string, number>();
  for (const city of cities) {
    countryRank.set(city.countryId, Math.min(countryRank.get(city.countryId) ?? Infinity, city.sortOrder ?? 100));
  }
  return [...cities].sort(
    (a, b) =>
      (countryRank.get(a.countryId) ?? 100) - (countryRank.get(b.countryId) ?? 100) ||
      a.countryName.localeCompare(b.countryName, "uk") ||
      compareCities(a, b),
  );
}

/** slug города в том же формате, что и в сиде: «україна-біла-церква». */
export function makeCitySlug(countrySlug: string, name: string): string {
  return `${countrySlug}-${name.trim().toLowerCase().replace(/[’'`ʼ]/g, "").replace(/\s+/g, "-")}`;
}
