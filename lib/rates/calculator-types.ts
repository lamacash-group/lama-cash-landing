import type { Currency, Location } from "@/lib/data/calculator-mocks";
import type {
  CommissionRuleSnapshot,
  BaseCategoriesConfig,
  AssetCategory,
} from "@/lib/rates/fee-calculator";

export type CalculatorCurrencyData = Currency & {
  assetCategory?: AssetCategory;
};

export type CalculatorLocationData = Location & {
  countryId?: string;
  countrySlug?: string;
};

export type CalculatorConfig = {
  currencies: CalculatorCurrencyData[];
  locations: CalculatorLocationData[];
  rules: CommissionRuleSnapshot[];
  baseCategories: BaseCategoriesConfig;
};

export type CalculatorAdminData = {
  currencies: Array<{
    id: string;
    ticker: string;
    name: string;
    isActive: boolean;
    assetCategory: AssetCategory;
    rateTicker: string | null;
    network: string | null;
    exchangeCode: string | null;
    minAmount: number | null;
    maxAmount: number | null;
    reserve: number | null;
    feedParams: string[];
    /** Минимальный депозит WestWallet: ниже него минимум валюты поставить нельзя. null — не ограничено. */
    minDeposit: number | null;
  }>;
  countries: Array<{ id: string; name: string; isActive: boolean }>;
  cities: Array<{
    id: string;
    name: string;
    countryId: string;
    exchangeCode: string | null;
    isActive: boolean;
    country: { name: string };
  }>;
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
  baseCategories: BaseCategoriesConfig;
};
