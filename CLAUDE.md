# CLAUDE.md

Lama Cash: публичный лендинг криптообменника (i18n, SEO, Sanity-блог) и внутренняя CRM заявок (`/admin`) в одном Next.js-монолите.

Подробности уже описаны в других документах, здесь их не дублируем:
- @AGENTS.md: версии и предупреждение «это не тот Next.js, который ты знаешь»
- `PROJECT_CONTEXT.md`: стек, роутинг, правила для ИИ
- `docs/ADMIN_CRM_FILES.md`: карта файлов CRM по каждому файлу. **Читать перед любой правкой админки.**
- `docs/ADMIN_CRM_ARCHITECTURE.md`: исходный аудит и дизайн-спека от 19.11.2026. Местами устарел: описывает состояние *до* реализации (моки, whitelist), но модель домена и инварианты всё ещё актуальны.
- `DESIGN_SYSTEM.md`: цвета, шрифты (GetVoIP Grotesque `--font-getvoip`, Rubik `--font-rubik`), градиенты, паттерны UI.

## Команды

```
npm run dev              # dev-сервер (Turbopack)
npm run build            # production build: главный способ проверить типы и роуты
npm run lint             # ESLint 9 flat config
npm run test:unit        # node:test через tsx, файлы tests/unit/*.test.ts
npm run prisma:generate  # после изменения prisma/schema.prisma
npm run prisma:migrate   # prisma migrate dev (Neon: DATABASE_URL pooled + DIRECT_URL)
npm run prisma:seed      # идемпотентный сид, читает .env.local
npm run westwallet:check # живой API WestWallet dev-ключом (без БД), см. scripts/westwallet-check.ts
npm run docs:screenshots # переснять скриншоты помощи /admin/help (нужен npm run dev), см. docs/ADMIN_CRM_FILES.md §2.13
```

Один тест: `node --import tsx --test tests/unit/fee-calculator.test.ts`.

## Next.js 16: на чём легко ошибиться

- Перед использованием незнакомого API смотреть `node_modules/next/dist/docs/`.
- `params` и `searchParams` в page, layout, route и `generateMetadata` являются `Promise`, их нужно `await`. `cookies()` и `headers()` тоже асинхронные.
- Middleware лежит в **`proxy.ts`** (новая конвенция вместо `middleware.ts`). Он запускает `next-intl` middleware и ставит реферальную cookie `lama_ref` из `?ref=`. Matcher исключает `api|_next|_vercel|studio|admin` и файлы.
- `app/_layout.tsx` не является конвенцией Next и ни на что не влияет. Реальные корневые layout: `app/[locale]/layout.tsx` (публичный) и `app/(dashboard)/layout.tsx` (CRM, собственные `<html>/<body>`, noindex).

## Архитектура вкратце

```
app/[locale]/            публичная часть (uk без префикса, ru/en с префиксом; localePrefix "as-needed")
app/(dashboard)/admin/   CRM, вне i18n; (protected)/ закрыт requirePageStaff()
app/api/                 только публичные/внешние endpoint'ы:
  exchange-requests      POST заявки с /rates (Zod → rate snapshot → БД → уведомления)
  calculator-config      GET курсы + конфиг калькулятора (no-store)
  referral/track         POST клика по реферальной ссылке (дедуп 15 мин по ipHash)
  auth/[...nextauth]     Auth.js v5
app/studio/              Sanity Studio
actions/admin/           ВСЕ мутации CRM (Server Actions). Не создавать app/api/admin/**
actions/calculator/      публичные server actions калькулятора (getRates, getConfig)
lib/                     server-логика: db, auth, rates, requests, aml, notifications, audit, domain, validation, referral
components/              UI по секциям (PascalCase/index.tsx); components/admin, components/ui (shadcn)
messages/{uk,ru,en}.json переводы next-intl; при добавлении строк обновлять все три файла
config/                  статические справочники (cities, exchange-directions)
sanity/                  CMS-клиент и схемы (blog, review)
```

Ключевые инварианты:
- **Расчёт комиссии один:** `lib/rates/fee-calculator.ts` используется и клиентским `components/Rates/Calculator.tsx`, и сервером (`lib/rates/rate-service.ts` → `rateSnapshot`). Приоритет правил: `CITY_PAIR → CITY_CURRENCY → COUNTRY_PAIR → COUNTRY_CURRENCY → CURRENCY → DEFAULT(0%)`. Данным от клиента о сумме и курсе не доверять, сервер пересчитывает.
- **Деньги** хранятся в Prisma `Decimal`, не в JS float.
- **Auth/RBAC:** роли `MANAGER` и `FOUNDER`. На страницах `requirePageStaff()`/`requirePageFounder()` (redirect), в actions `requireStaff()`/`requireFounder()` (throw). Сессия отзывается инкрементом `User.sessionVersion`, проверяется `isActive`.
- **Шаблон Server Action:** `"use server"` → `require*()` → `schema.safeParse` → `try/catch` с `if (isRedirectError(e)) throw e` → `writeAudit(...)` → `revalidatePath(...)`. Ошибки пользователю отдавать через `formatActionError` (`lib/auth/action-utils.ts`).
- Admin-страницы объявляют `export const dynamic = "force-dynamic"`.
- Публичные страницы: сохранять `generateMetadata`, canonical/hreflang через `lib/seo.ts` (`getCanonicalUrl`, `getAlternateLanguages`), `setRequestLocale(locale)`.
- Server Components по умолчанию, `"use client"` только для интерактивности. Prisma (`@/lib/db`) нельзя импортировать в клиентские компоненты.
- Внешние интеграции (AML, Telegram, SMTP, CoinGecko) опциональны: без env работают мок или fallback (`lib/config/env.ts`). Секреты не класть в `NEXT_PUBLIC_*`.

## Реферальная система и ЛК партнёра (подробно: `docs/ADMIN_CRM_FILES.md` §2.9)

- `?ref=<code>`: `proxy.ts` ставит httpOnly cookie `lama_ref` (TTL `REFERRAL_COOKIE_TTL_DAYS`, по умолчанию 45 дней, минимум 30), а `components/ReferralTracker.tsx` (в `app/[locale]/layout.tsx`) шлёт клик в `/api/referral/track` и убирает `ref` из URL.
- `POST /api/exchange-requests` читает cookie, находит активного `Partner` и сохраняет в заявке `partnerId/referralCode/partnerCommissionModel/partnerCommissionPercent`.
- Вознаграждение начисляется в `completeRequest` **в USD** через `calculateRequestPartnerRewardUsd` (`lib/referral/reward.ts`): `PERCENT_OF_VOLUME` (от объёма) или `PERCENT_OF_PROFIT` (от комиссии), пересчёт по `giveRateInUsd` из `rateSnapshot`.
- Партнёр — это `User` с ролью `PARTNER`, связанный с `Partner.userId`. Роль изолирована: `verifyCurrentStaff` его не пускает, а в `auth.ts` поле `portal` разделяет вход в `/admin` и `/partner`. Guard'ы партнёра лежат в `lib/auth/require-partner.ts`.
- FOUNDER управляет партнёрами в `/admin/partners`, выплатами в `/admin/payouts`. Модели Prisma: `Partner`, `ReferralClick`, `PartnerPayout`; enums `PartnerCommissionModel`, `PayoutStatus`.

## Флоу заявки и оплата (подробно: `docs/ADMIN_CRM_FILES.md` §2.11)

- Калькулятор → модалка проверки → `POST /api/exchange-requests` → страница заявки `/[locale]/order/<publicToken>` (noindex, доступ только по секретному токену, не по номеру).
- Статусы: `NEW`, `AWAITING_PAYMENT`, `PAYMENT_CHECK`, `IN_PROGRESS`, `COMPLETED`, `REJECTED`, `CANCELLED`, `EXPIRED`. Клиентская логика и степпер в чистом `lib/requests/order-flow.ts`, матрица для CRM в `lib/domain/policy.ts`. Курс фиксируется на 2 часа (`ORDER_TTL_MINUTES = 120`), просрочка ленивая (`expireOverdueRequests`).
- Реквизиты получения проверяет `validatePayoutDetails()` (`lib/requests/payout-details.ts`) по категории валюты из БД, одна функция для формы и сервера.
- Фиатные реквизиты для платёжек (Wise, Revolut, PayPal…) менеджер добавляет в `/admin/payment-requisites`, выдаёт их `lib/payments/payment-requisites.ts` по очереди. Без адреса/реквизитов и для наличных заявка `NEW` и «ручная» (`isManualOrder`): страница без степпера, только детали и Telegram.
- Адрес депозита выдаёт `lib/payments/deposit-address.ts` из пула `DepositAddress` (`/admin/deposit-addresses`): сначала адреса WestWallet по тикеру монеты, потом ручные. Новый способ получения адресов (xpub и т.п.) добавляется как `DepositAddressProvider`, код заявки не трогается.
- WestWallet (подробно: `docs/ADMIN_CRM_FILES.md` §2.12): `WESTWALLET_MODE=off|mock|live`, адреса генерируются заранее в пул (HTTP внутри транзакции заявки нельзя). IPN `/api/webhooks/westwallet`, сверка `/api/cron/westwallet-sync` (вызывает cron-job.org раз в 2 мин: проект на Vercel Hobby, где Cron в `vercel.json` не чаще раза в сутки, иначе деплой падает), ленивая проверка со страницы заявки сходятся в `applyIncomingTransaction()` (`lib/payments/deposit-transactions.ts`). Автоматически только `AWAITING_PAYMENT → PAYMENT_CHECK`; всё спорное уходит в `/admin/payments`.
- Метки XML-фида (`<param>`) задаются у валюты (`feedParams`), сборка в `lib/rates/feed-params.ts`.

## Конвенции

- Импорты через `@/` (корень проекта, `src/` нет).
- Стили: только Tailwind v4 utility-классы, сначала компоненты shadcn/ui (`components/ui`). Иконки из `lucide-react`.
- Тексты UI админки на русском, публичные строки берутся из `messages/*.json`.
- Документация проекта на русском; при добавлении фич в админку обновлять `docs/ADMIN_CRM_FILES.md`.
- Окружение: Windows; `.env.local` используется сидом и dev-сервером.
