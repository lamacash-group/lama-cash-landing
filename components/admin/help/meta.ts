// Оглавление раздела «Помощь» (/admin/help). Без JSX и серверных импортов: его читает и клиентское меню.
// Тексты статей: components/admin/help/articles/*, связка slug → статья в articles/index.tsx.
import type { LucideIcon } from "lucide-react";
import {
  Activity,
  ArrowDownToLine,
  Coins,
  CreditCard,
  FileText,
  Handshake,
  ListChecks,
  MapPin,
  MessageCircleQuestion,
  Percent,
  Rocket,
  Route,
  ShieldAlert,
  Users,
  Wallet,
} from "lucide-react";

export const HELP_GROUPS = [
  "Начало работы",
  "Заявки",
  "Платежи",
  "Справочники",
  "Только для учредителя",
  "Если что-то не так",
] as const;

export type HelpGroup = (typeof HELP_GROUPS)[number];

export type HelpArticleMeta = {
  slug: string;
  title: string;
  /** Одна строка для карточки на главной помощи. */
  summary: string;
  group: HelpGroup;
  icon: LucideIcon;
  /** Раздел виден только FOUNDER: менеджеру статья не показывается. */
  founderOnly?: boolean;
};

export const HELP_ARTICLES: HelpArticleMeta[] = [
  { slug: "start", title: "Вход и меню", summary: "Как войти, что где в меню, чем отличаются роли.", group: "Начало работы", icon: Rocket },
  { slug: "workflows", title: "Как провести заявку", summary: "Пошагово для каждого типа обмена: от новой заявки до выплаты.", group: "Начало работы", icon: Route },

  { slug: "requests", title: "Список заявок", summary: "Поиск, фильтры, цвет риска и значок «требует внимания».", group: "Заявки", icon: ListChecks },
  { slug: "statuses", title: "Статусы заявки", summary: "Что значит каждый статус, кто и как его меняет.", group: "Заявки", icon: Activity },
  { slug: "request-card", title: "Карточка заявки", summary: "Все блоки карточки и что делает каждая кнопка.", group: "Заявки", icon: FileText },
  { slug: "aml", title: "AML и риск", summary: "Проверка кошелька, порог риска, когда заявку нельзя завершить.", group: "Заявки", icon: ShieldAlert },

  { slug: "payments", title: "Входящие платежи", summary: "Платежи от WestWallet: недоплата, переплата, поздняя оплата.", group: "Платежи", icon: ArrowDownToLine },
  { slug: "payment-requisites", title: "Реквизиты для оплаты", summary: "Wise, Revolut, PayPal: куда клиент платит фиатом.", group: "Платежи", icon: CreditCard },

  { slug: "commissions", title: "Комиссии", summary: "Базовые категории, ставки валют, правила пар и симулятор.", group: "Справочники", icon: Percent },
  { slug: "currencies", title: "Валюты, лимиты и резервы", summary: "Мин/макс, резерв, коды Obmify и метки фида.", group: "Справочники", icon: Coins },
  { slug: "cities", title: "Города", summary: "Где можно отдать или получить наличные.", group: "Справочники", icon: MapPin },

  { slug: "deposit-addresses", title: "Адреса депозита", summary: "Пул адресов WestWallet и ручные адреса.", group: "Только для учредителя", icon: Wallet, founderOnly: true },
  { slug: "partners", title: "Партнёры и выплаты", summary: "Реферальные партнёры, вознаграждение и запросы на вывод.", group: "Только для учредителя", icon: Handshake, founderOnly: true },
  { slug: "team", title: "Команда и настройки", summary: "Менеджеры, блокировка доступа и порог риска.", group: "Только для учредителя", icon: Users, founderOnly: true },

  { slug: "faq", title: "Частые вопросы", summary: "Что делать, если что-то пошло не по плану.", group: "Если что-то не так", icon: MessageCircleQuestion },
];

export function visibleHelpArticles(isFounder: boolean): HelpArticleMeta[] {
  return HELP_ARTICLES.filter((article) => isFounder || !article.founderOnly);
}

export function findHelpArticle(slug: string): HelpArticleMeta | undefined {
  return HELP_ARTICLES.find((article) => article.slug === slug);
}
