import { CalculatorManagement } from "@/components/admin/calculator-management";
import { requirePageStaff } from "@/lib/auth/require-staff";
import { getCalculatorAdminData } from "@/lib/rates/calculator-config";
import type { CalculatorAdminData } from "@/lib/rates/calculator-types";

export const dynamic = "force-dynamic";

export default async function AdminCalculatorPage() {
  await requirePageStaff();
  const raw = await getCalculatorAdminData();

  const data: CalculatorAdminData = {
    currencies: raw.currencies.map(({ id, ticker, name, isActive, assetCategory }) => ({
      id,
      ticker,
      name,
      isActive,
      assetCategory,
    })),
    countries: raw.countries.map(({ id, name, isActive }) => ({ id, name, isActive })),
    cities: raw.cities.map(({ id, name, countryId, country }) => ({
      id,
      name,
      countryId,
      country: { name: country.name },
    })),
    rules: raw.rules.map((rule) => ({
      id: rule.id,
      currencyId: rule.currencyId,
      countryId: rule.countryId,
      cityId: rule.cityId,
      side: rule.side,
      giveCurrencyId: rule.giveCurrencyId,
      getCurrencyId: rule.getCurrencyId,
      feePercent: rule.feePercent.toNumber(),
      isActive: rule.isActive,
      currency: { ticker: rule.currency.ticker },
      country: rule.country ? { name: rule.country.name } : null,
      city: rule.city ? { name: rule.city.name } : null,
      giveCurrency: rule.giveCurrency ? { ticker: rule.giveCurrency.ticker } : null,
      getCurrency: rule.getCurrency ? { ticker: rule.getCurrency.ticker } : null,
    })),
    baseCategories: raw.baseCategories,
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Комиссии калькулятора</h1>
        <p className="mt-1 text-sm text-neutral-400">
          Управление базовыми категориями, таблицей валют и точечными правилами обмена.
        </p>
      </div>

      <CalculatorManagement data={data} />
    </div>
  );
}
