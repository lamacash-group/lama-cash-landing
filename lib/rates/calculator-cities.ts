import "server-only";

import { db } from "@/lib/db";
import { makeCitySlug } from "@/lib/rates/location-names";
import type { CalculatorCityInput } from "@/lib/validation/city";

/**
 * Города калькулятора: создание и правка (админка /admin/cities).
 * Города не удаляются: на них ссылаются правила комиссий, а заявки хранят название. Вместо удаления — выключение.
 */

/** Ошибка, которую можно показать менеджеру как есть. */
export class CityInputError extends Error {}

export type CityAuditView = {
  name: string;
  nameRu: string | null;
  nameEn: string | null;
  countryId: string;
  exchangeCode: string | null;
  sortOrder: number;
  isActive: boolean;
};

export function cityAuditView(city: CityAuditView): CityAuditView {
  const { name, nameRu, nameEn, countryId, exchangeCode, sortOrder, isActive } = city;
  return { name, nameRu, nameEn, countryId, exchangeCode, sortOrder, isActive };
}

async function assertUnique(input: CalculatorCityInput, excludeId?: string) {
  const notSelf = excludeId ? { NOT: { id: excludeId } } : {};
  const [sameName, sameCode] = await Promise.all([
    db.calculatorCity.findFirst({
      where: { countryId: input.countryId, name: { equals: input.name, mode: "insensitive" }, ...notSelf },
      select: { name: true },
    }),
    input.exchangeCode
      ? db.calculatorCity.findFirst({ where: { exchangeCode: input.exchangeCode, ...notSelf }, select: { name: true } })
      : null,
  ]);
  if (sameName) throw new CityInputError(`Город «${sameName.name}» в этой стране уже есть.`);
  if (sameCode) throw new CityInputError(`Код ${input.exchangeCode} уже назначен городу «${sameCode.name}».`);
}

/** slug только для уникальности записи; если занят (город переименовали), добавляем номер. */
async function freeSlug(base: string): Promise<string> {
  for (let n = 1; n < 100; n += 1) {
    const slug = n === 1 ? base : `${base}-${n}`;
    const taken = await db.calculatorCity.findUnique({ where: { slug }, select: { id: true } });
    if (!taken) return slug;
  }
  throw new CityInputError("Не удалось подобрать slug города.");
}

export async function createCalculatorCity(input: CalculatorCityInput) {
  const country = await db.calculatorCountry.findUnique({ where: { id: input.countryId } });
  if (!country) throw new CityInputError("Страна не найдена.");
  await assertUnique(input);
  const slug = await freeSlug(makeCitySlug(country.slug, input.name));
  return db.calculatorCity.create({ data: { ...input, slug } });
}

/** Страну не меняем: правила комиссий города привязаны к паре страна + город. */
export async function updateCalculatorCity(id: string, input: CalculatorCityInput) {
  const current = await db.calculatorCity.findUnique({ where: { id } });
  if (!current) throw new CityInputError("Город не найден.");
  if (input.countryId !== current.countryId) {
    throw new CityInputError("Страну города изменить нельзя: выключите город и добавьте новый в нужной стране.");
  }
  await assertUnique(input, id);
  const updated = await db.calculatorCity.update({ where: { id }, data: input });
  return { before: current, after: updated };
}

export async function setCalculatorCityActive(id: string, isActive: boolean) {
  const current = await db.calculatorCity.findUnique({ where: { id } });
  if (!current) throw new CityInputError("Город не найден.");
  const updated = await db.calculatorCity.update({ where: { id }, data: { isActive } });
  return { before: current, after: updated };
}
