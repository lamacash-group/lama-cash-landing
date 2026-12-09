import { CalculatorManagement } from "@/components/admin/calculator-management";
import { requirePageStaff } from "@/lib/auth/require-staff";
import { minDepositFor } from "@/lib/payments/westwallet/client";
import { getCalculatorAdminData } from "@/lib/rates/calculator-config";
import type { CalculatorAdminData } from "@/lib/rates/calculator-types";

export const dynamic = "force-dynamic";

export default async function AdminCalculatorPage() {
  await requirePageStaff();
  const raw = await getCalculatorAdminData();

  const data: CalculatorAdminData = {
    currencies: raw.currencies.map((currency) => ({
      id: currency.id,
      ticker: currency.ticker,
      name: currency.name,
      isActive: currency.isActive,
      assetCategory: currency.assetCategory,
      rateTicker: currency.rateTicker,
      network: currency.network,
      exchangeCode: currency.exchangeCode,
      minAmount: currency.minAmount?.toNumber() ?? null,
      maxAmount: currency.maxAmount?.toNumber() ?? null,
      reserve: currency.reserve?.toNumber() ?? null,
      feedParams: currency.feedParams,
      minDeposit: minDepositFor(currency),
    })),
    countries: raw.countries.map(({ id, name, isActive }) => ({ id, name, isActive })),
    cities: raw.cities.map(({ id, name, countryId, exchangeCode, isActive, country }) => ({
      id,
      name,
      countryId,
      exchangeCode,
      isActive,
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
          Базовые категории, таблица валют, точечные правила пар, а также сети, коды Obmify, лимиты и резервы.
        </p>
      </div>

      <CalculatorManagement data={data} />
    </div>
  );
}
