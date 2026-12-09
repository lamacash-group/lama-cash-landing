import { requirePageStaff } from "@/lib/auth/require-staff";
import { db } from "@/lib/db";
import { CityManagement } from "@/components/admin/city-management";
import { compareCities } from "@/lib/rates/location-names";

export const dynamic = "force-dynamic";

export default async function AdminCitiesPage() {
  await requirePageStaff();
  const [countries, cities] = await Promise.all([
    db.calculatorCountry.findMany({ orderBy: { name: "asc" }, select: { id: true, name: true, isActive: true } }),
    db.calculatorCity.findMany({
      include: { country: { select: { name: true } }, _count: { select: { rules: true } } },
    }),
  ]);

  // Страны по алфавиту, внутри страны тот же порядок, что видит клиент в калькуляторе
  const sorted = [...cities].sort((a, b) => a.country.name.localeCompare(b.country.name, "uk") || compareCities(a, b));

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Города калькулятора</h1>
        <p className="mt-1 max-w-3xl text-sm text-neutral-400">
          Города, где можно отдать или получить наличные. Включённый город сразу появляется в выборе локации калькулятора,
          а с кодом Obmify ещё и в XML-фиде. Название по-украински основное: его видят заявки и CRM. Названия на русском и
          английском показываются клиенту на страницах /ru и /en; если поле пустое, будет украинское. Города не удаляются,
          потому что на них ссылаются правила комиссий и старые заявки: ненужный город выключите.
        </p>
      </div>
      <CityManagement
        countries={countries}
        cities={sorted.map((city) => ({
          id: city.id,
          countryId: city.countryId,
          countryName: city.country.name,
          name: city.name,
          nameRu: city.nameRu,
          nameEn: city.nameEn,
          exchangeCode: city.exchangeCode,
          sortOrder: city.sortOrder,
          isActive: city.isActive,
          rulesCount: city._count.rules,
        }))}
      />
    </div>
  );
}
