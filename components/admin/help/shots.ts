// Скриншоты статей помощи. Снимаются скриптом: npm run docs:screenshots (scripts/admin-help-screenshots.ts).
// Статический импорт: Next отдаёт их по адресам с хэшем и сам знает размеры.
import type { StaticImageData } from "next/image";
import cities from "./screenshots/cities.png";
import commissionsBase from "./screenshots/commissions-base.png";
import commissionsMatrix from "./screenshots/commissions-matrix.png";
import commissionsPairs from "./screenshots/commissions-pairs.png";
import commissionsSimulator from "./screenshots/commissions-simulator.png";
import currencies from "./screenshots/currencies.png";
import depositAddresses from "./screenshots/deposit-addresses.png";
import login from "./screenshots/login.png";
import navbar from "./screenshots/navbar.png";
import partners from "./screenshots/partners.png";
import paymentRequisites from "./screenshots/payment-requisites.png";
import payments from "./screenshots/payments.png";
import payouts from "./screenshots/payouts.png";
import requestCardActions from "./screenshots/request-card-actions.png";
import requestCardAml from "./screenshots/request-card-aml.png";
import requestCardPayment from "./screenshots/request-card-payment.png";
import requestCardTop from "./screenshots/request-card-top.png";
import requestCardTransactions from "./screenshots/request-card-transactions.png";
import requestInprogressActions from "./screenshots/request-inprogress-actions.png";
import requestManual from "./screenshots/request-manual.png";
import requestsFilters from "./screenshots/requests-filters.png";
import requestsList from "./screenshots/requests-list.png";
import settings from "./screenshots/settings.png";
import team from "./screenshots/team.png";

export const HELP_SHOTS = {
  cities,
  "commissions-base": commissionsBase,
  "commissions-matrix": commissionsMatrix,
  "commissions-pairs": commissionsPairs,
  "commissions-simulator": commissionsSimulator,
  currencies,
  "deposit-addresses": depositAddresses,
  login,
  navbar,
  partners,
  "payment-requisites": paymentRequisites,
  payments,
  payouts,
  "request-card-actions": requestCardActions,
  "request-card-aml": requestCardAml,
  "request-card-payment": requestCardPayment,
  "request-card-top": requestCardTop,
  "request-card-transactions": requestCardTransactions,
  "request-inprogress-actions": requestInprogressActions,
  "request-manual": requestManual,
  "requests-filters": requestsFilters,
  "requests-list": requestsList,
  settings,
  team,
} satisfies Record<string, StaticImageData>;

export type HelpShotName = keyof typeof HELP_SHOTS;
