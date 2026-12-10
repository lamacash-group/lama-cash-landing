// slug из meta.ts → текст статьи. Новая статья: файл здесь + строка в HELP_ARTICLES.
import type { ComponentType } from "react";
import AmlArticle from "./aml";
import CitiesArticle from "./cities";
import CommissionsArticle from "./commissions";
import CurrenciesArticle from "./currencies";
import DepositAddressesArticle from "./deposit-addresses";
import FaqArticle from "./faq";
import PartnersArticle from "./partners";
import PaymentRequisitesArticle from "./payment-requisites";
import PaymentsArticle from "./payments";
import RequestCardArticle from "./request-card";
import RequestsArticle from "./requests";
import StartArticle from "./start";
import StatusesArticle from "./statuses";
import TeamArticle from "./team";
import WorkflowsArticle from "./workflows";

export const HELP_CONTENT: Record<string, ComponentType> = {
  start: StartArticle,
  workflows: WorkflowsArticle,
  requests: RequestsArticle,
  statuses: StatusesArticle,
  "request-card": RequestCardArticle,
  aml: AmlArticle,
  payments: PaymentsArticle,
  "payment-requisites": PaymentRequisitesArticle,
  commissions: CommissionsArticle,
  currencies: CurrenciesArticle,
  cities: CitiesArticle,
  "deposit-addresses": DepositAddressesArticle,
  partners: PartnersArticle,
  team: TeamArticle,
  faq: FaqArticle,
};
