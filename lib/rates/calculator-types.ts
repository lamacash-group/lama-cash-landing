import type { Currency, Location } from "@/lib/data/calculator-mocks";
import type { CommissionRuleSnapshot } from "@/lib/rates/fee-calculator";

export type CalculatorCurrencyData = Currency;
export type CalculatorLocationData = Location & { countryId?: string; countrySlug?: string };

export type CalculatorConfig = {
  currencies: CalculatorCurrencyData[];
  locations: CalculatorLocationData[];
  rules: CommissionRuleSnapshot[];
};

export type CalculatorAdminData = {
  currencies: Array<{ id: string; ticker: string; name: string; isActive: boolean }>;
  countries: Array<{ id: string; name: string; isActive: boolean }>;
  cities: Array<{ id: string; name: string; countryId: string; country: { name: string } }>;
  rules: Array<{
    id: string;
    currencyId: string;
    countryId: string | null;
    cityId: string | null;
    side: "GIVE" | "GET";
    giveCurrencyId: string | null;
    getCurrencyId: string | null;
    feePercent: number;
    isActive: boolean;
    currency: { ticker: string };
    country: { name: string } | null;
    city: { name: string } | null;
    giveCurrency: { ticker: string } | null;
    getCurrency: { ticker: string } | null;
  }>;
};
