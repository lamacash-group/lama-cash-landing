export interface Currency {
  id: string;
  name: string;
  ticker: string;
  category: "Валюта" | "Банки" | "Платіжні системи" | "Інші сервіси";
  iconPlaceholderColor: string;
  iconPath?: string;
  /** Тикер рыночного курса, если отличается от ticker (USDT для USDTTRC20). */
  rateTicker?: string;
  /** Сеть криптовалюты: TRC20, ERC20… */
  network?: string;
  /** Код Obmify/BestChange: USDTTRC20, CASHUSD, BTC. */
  exchangeCode?: string;
  minAmount?: number | null;
  maxAmount?: number | null;
  reserve?: number | null;
  /** Метки XML-фида (lib/rates/feed-params.ts). */
  feedParams?: string[];
}

export interface Location {
  id: string;
  country: string;
  city: string;
  category: "Україна" | "Країни ЄС" | "США" | "Азія";
  iconPlaceholderColor: string;
  iconPath?: string;
  /** Код города из справочника BestChange: KIEV, ODS (https://www.bestchange.ru/wiki/rates.html). */
  exchangeCode?: string;
  /** Названия для /ru и /en; city и country остаются украинскими (их хранит заявка). См. lib/rates/location-names.ts. */
  cityRu?: string;
  cityEn?: string;
  countryRu?: string;
  countryEn?: string;
  /** Порядок в списке (меньше — выше), при равном по алфавиту на языке страницы. */
  sortOrder?: number;
}

export const currencies: Currency[] = [
  { id: "1", name: "US Dollar", ticker: "USD", exchangeCode: "CASHUSD", category: "Валюта", iconPlaceholderColor: "bg-blue-500", iconPath: "/rates/flag-united-states.png" },
  { id: "2", name: "Euro", ticker: "EUR", exchangeCode: "CASHEUR", category: "Валюта", iconPlaceholderColor: "bg-green-500", iconPath: "/rates/flag-european-union.png" },
  { id: "3", name: "Ukrainian Hryvnia", ticker: "UAH", exchangeCode: "CASHUAH", category: "Валюта", iconPlaceholderColor: "bg-yellow-400", iconPath: "/rates/flag-ukraine.png" },
  { id: "4", name: "Tether TRC20", ticker: "USDTTRC20", rateTicker: "USDT", network: "TRC20", exchangeCode: "USDTTRC20", category: "Валюта", iconPlaceholderColor: "bg-teal-500", iconPath: "/rates/USDT.png" },
  { id: "12", name: "Tether ERC20", ticker: "USDTERC20", rateTicker: "USDT", network: "ERC20", exchangeCode: "USDTERC20", category: "Валюта", iconPlaceholderColor: "bg-teal-500", iconPath: "/rates/USDT.png" },
  { id: "5", name: "Bitcoin", ticker: "BTC", exchangeCode: "BTC", category: "Валюта", iconPlaceholderColor: "bg-orange-500", iconPath: "/rates/BTC.png" },
  { id: "6", name: "Ethereum", ticker: "ETH", exchangeCode: "ETH", category: "Валюта", iconPlaceholderColor: "bg-indigo-500", iconPath: "/rates/ETH.png" },
  { id: "7", name: "Tron", ticker: "TRX", exchangeCode: "TRX", category: "Валюта", iconPlaceholderColor: "bg-red-500", iconPath: "/rates/TRX.png" },
  { id: "8", name: "Wise", ticker: "WISE", category: "Платіжні системи", iconPlaceholderColor: "bg-green-600", iconPath: "/rates/WISE.png" },
  { id: "9", name: "Revolut", ticker: "REVOLUT", category: "Банки", iconPlaceholderColor: "bg-purple-600", iconPath: "/rates/REVOLUT.png" },
  { id: "10", name: "PayPal", ticker: "PAYPAL", category: "Платіжні системи", iconPlaceholderColor: "bg-blue-700", iconPath: "/rates/PAYPAL.png" },
  { id: "11", name: "Payoneer", ticker: "PAYONEER", category: "Платіжні системи", iconPlaceholderColor: "bg-orange-600", iconPath: "/rates/PAYONEER.png" },
];

export const locations: Location[] = [
  { id: "ua1", country: "Україна", city: "Київ", exchangeCode: "KIEV", category: "Україна", iconPlaceholderColor: "bg-yellow-300", iconPath: "/rates/flag-ukraine.png" },
  { id: "ua2", country: "Україна", city: "Одеса", exchangeCode: "ODS", category: "Україна", iconPlaceholderColor: "bg-yellow-300", iconPath: "/rates/flag-ukraine.png"},
  { id: "ua3", country: "Україна", city: "Харків", exchangeCode: "HRK", category: "Україна", iconPlaceholderColor: "bg-yellow-300", iconPath: "/rates/flag-ukraine.png" },
  { id: "ua4", country: "Україна", city: "Львів", exchangeCode: "LVOV", category: "Україна", iconPlaceholderColor: "bg-yellow-300", iconPath: "/rates/flag-ukraine.png" },
  { id: "ua5", country: "Україна", city: "Дніпро", exchangeCode: "DNPR", category: "Україна", iconPlaceholderColor: "bg-yellow-300", iconPath: "/rates/flag-ukraine.png" },
  { id: "eu1", country: "Польща", city: "Варшава", exchangeCode: "WARS", category: "Країни ЄС", iconPlaceholderColor: "bg-red-400", iconPath: "/rates/flag-poland.png" },
  { id: "eu2", country: "Німеччина", city: "Берлін", exchangeCode: "BER", category: "Країни ЄС", iconPlaceholderColor: "bg-black", iconPath: "/rates/flag-germany.png" },
  { id: "us1", country: "США", city: "Нью-Йорк", exchangeCode: "NYC", category: "США", iconPlaceholderColor: "bg-red-600", iconPath: "/rates/flag-united-states.png" },
  { id: "asia1", country: "ОАЕ", city: "Дубай", exchangeCode: "DUBAI", category: "Азія", iconPlaceholderColor: "bg-green-700", iconPath: "/rates/flag-united-arab.png" },
];
