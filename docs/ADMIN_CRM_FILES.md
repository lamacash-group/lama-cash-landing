# LAMA CASH — CRM & Admin Panel Architecture Reference

> **Назначение документа:** подробный справочник для ИИ-ассистентов и разработчиков по архитектуре, модулям и файлам административной панели (CRM) Lama Cash.  
> Актуально для ветки: `feature/new-blocks` (Next.js 16, React 19, Prisma 6, Neon PostgreSQL, NextAuth v5).

---

## 1. Обзор архитектуры CRM

- **Базовый URL админки:** `/admin`
- **Роутинг Next.js:** Route Group `app/(dashboard)/admin/` (изолирован от публичного layout и `next-intl` i18n).
- **База данных:** Neon Serverless PostgreSQL (`DATABASE_URL` pooled, `DIRECT_URL` unpooled), ORM Prisma 6.
- **Аутентификация:** NextAuth (Auth.js v5) Credentials Provider с паролями `bcryptjs` и проверкой сессии по базе (`isActive`, `sessionVersion`).
- **Ролевая модель (RBAC):**
  - `MANAGER` — просмотр заявок, взятие в работу (`claim`), редактирование кошелька/заметок, запуск AML-проверки, завершение безопасных заявок, отклонение с причиной, управление правилами комиссий калькулятора.
  - `FOUNDER` — все права `MANAGER` + Founder Override для заявок с высоким риском, настройка порога риска (`/admin/settings`), управление командой и блокировка сотрудников (`/admin/team`).
- **Связь с публичной частью:**
  - Публичный калькулятор на `/rates`, `/exchange/[slug]`, `/city/[slug]` читает активные валюты, города и правила комиссий из PostgreSQL через `lib/rates/calculator-config.ts`.
  - Формула расчёта комиссии `lib/rates/fee-calculator.ts` — единый источник правды для UI калькулятора и серверного `POST /api/exchange-requests`.
  - Все административные мутации происходят исключительно через **Server Actions** (`actions/admin/**`), дублирующих роутов `app/api/admin/**` нет.

---

## 2. Карта файлов админки и зон ответственности

### 2.1. Страницы и Layout (`app/(dashboard)/admin/`)

| Файл | Зона ответственности | Кто имеет доступ |
|---|---|---|
| `app/(dashboard)/admin/login/page.tsx` | Серверная страница входа (`/admin/login`). Проверяет текущую сессию через `verifyCurrentStaff()`. Если сессия активна и валидна в БД — редиректит в `/admin`. Если сессия отозвана — отображает форму входа и баннер `reason=session_expired` без redirect loop. | Публичный (гостевой) |
| `app/(dashboard)/admin/login/login-form.tsx` | Клиентская форма логина (Email + Password + опциональный Google OAuth). Использует Server Action `loginWithCredentialsAction` и при успехе делает полный переход `window.location.assign("/admin")` для сброса Router Cache. | Публичный |
| `app/(dashboard)/admin/(protected)/layout.tsx` | Корневой защищённый layout админки (`force-dynamic`, `revalidate = 0`). Вызывает `requirePageStaff()`. При невалидной или отозванной сессии чисто редиректит на `/admin/login?reason=session_expired`. Рендерит `AdminNavbar`. | `MANAGER`, `FOUNDER` |
| `app/(dashboard)/admin/(protected)/error.tsx` | Клиентский Error Boundary для перехвата непредвиденных сбоев в защищённом разделе. При ошибке `UNAUTHORIZED` автоматически перенаправляет на `/admin/login?reason=session_expired`. | `MANAGER`, `FOUNDER` |
| `app/(dashboard)/admin/(protected)/page.tsx` | Главный дашборд заявок (`/admin`). Загружает список заявок через `getRequests()` (сортировка новые сверху, лимит 100). Рендерит `RequestTable`. | `MANAGER`, `FOUNDER` |
| `app/(dashboard)/admin/(protected)/requests/[id]/page.tsx` | Детальная карточка заявки (`/admin/requests/[id]`). Загружает заявку по ID (`getRequestById(id)`) и проверяет права через `requirePageStaff()`. Рендерит `RequestDetailForm`. | `MANAGER`, `FOUNDER` |
| `app/(dashboard)/admin/(protected)/calculator/page.tsx` | Раздел управления комиссиями калькулятора (`/admin/calculator`). Загружает справочники валют, стран, городов и правила комиссий через `getCalculatorAdminData()`. Рендерит `CalculatorManagement`. | `MANAGER`, `FOUNDER` |
| `app/(dashboard)/admin/(protected)/settings/page.tsx` | Раздел настроек CRM (`/admin/settings`). Защищён через `requirePageFounder()`. Загружает текущий порог риска `risk_threshold_percent`. Рендерит `SettingsForm`. | Только `FOUNDER` |
| `app/(dashboard)/admin/(protected)/team/page.tsx` | Раздел управления сотрудниками (`/admin/team`). Защищён через `requirePageFounder()`. Загружает список сотрудников из БД. Рендерит `TeamManagement`. | Только `FOUNDER` |

---

### 2.2. Клиентские UI-компоненты админки (`components/admin/`)

| Файл | Зона ответственности |
|---|---|
| `components/admin/admin-navbar.tsx` | Верхняя навигационная панель CRM: бренд Lama Cash, ссылки на «Заявки» и «Комиссии», ссылки на «Настройки» и «Команда» (только для `FOUNDER`), бейдж текущей роли и кнопка выхода. Выход вызывает серверный `adminLogoutAction` с переходом на `/admin/login`. |
| `components/admin/request-table.tsx` | Таблица заявок на главной: быстрый текстовый поиск (ID, Telegram, Email, телефон, кошелёк), фильтр по статусу (`NEW`, `IN_PROGRESS`, `COMPLETED`, `REJECTED`), переключатель «Только требуют внимания», цветовой индикатор риска (зелёный/жёлтый/красный), ссылка в карточку. |
| `components/admin/request-detail-form.tsx` | Интерактивная карточка заявки: отображение контактов клиента, курса и применённой комиссии на момент создания заявки; форма ввода/сохранения кошелька, актива, сети и заметок менеджера; кнопка «Проверить AML» / «Проверить ещё раз»; кнопки «Взять в работу», «Выполнена» (заблокирована при высоком риске без override), «Отклонить» (с причиной), «Разрешить высокий риск» (для `FOUNDER`). История предыдущих AML-проверок. |
| `components/admin/request-detail-modal.tsx` | Сохранена для обратной совместимости старых импортов; перенаправляет в отдельный роут `/admin/requests/[id]`. |
| `components/admin/calculator-management.tsx` | Интерфейс управления комиссиями калькулятора: фильтры по валюте, стране, городу, статусу; форма добавления/редактирования правил (валюта, сторона GIVE/GET, страна/город, пара, процент); переключение активности правила в 1 клик; интерактивный блок «Проверка расчёта (Симулятор)». Карточки пяти базовых категорий (`SystemSetting` `calculator_base_categories`): Крипта → Наличные, Наличные → Крипта, Крипта → Платёжки (`CRYPTO_PAYMENT`, также наличные ↔ платёжки), Платёжки → Крипта (`PAYMENT_TO_CRYPTO`; если в сохранённой настройке ключа нет, берётся значение `CRYPTO_PAYMENT`), Крипта → Крипта. Третья вкладка «Валюты, лимиты и резервы» рендерит `CurrencySettingsManagement`. |
| `components/admin/currency-settings-management.tsx` | Вкладка `/admin/calculator` «Валюты, лимиты и резервы»: таблица валют (код Obmify, тикер курса, сеть, мин/макс, резерв, активность) с сохранением построчно; форма новой позиции валюты (например, USDT ERC20); коды городов Obmify. Ссылки на `/export/rates.xml` и `/api/exchange-directions`. |
| `components/admin/settings-form.tsx` | Форма изменения порога риска в процентах (0..100%). Сохраняет значение в `system_settings` через `updateRiskThreshold`. |
| `components/admin/team-management.tsx` | Таблица сотрудников и форма создания нового менеджера (имя, email, пароль от 12 символов). Кнопка блокировки/активации с инкрементом `sessionVersion`. Блокировка текущего авторизованного учредителя программно заблокирована (`disabled`). |

---

### 2.3. Серверные действия (`actions/admin/`)

Все Server Actions выполняются строго на сервере (`"use server"`), валидируют входные данные через Zod, проверяют сессию через `requireStaff()` или `requireFounder()`, пишут события в `audit_logs` и безопасно форматируют ошибки (без утечки путей файлов и сырых стектрейсов базы данных).

| Файл | Экшены | Описание |
|---|---|---|
| `actions/admin/auth.ts` | `loginWithCredentialsAction`, `adminLogoutAction` | Серверная авторизация по email/паролю и выход с гарантированным сбросом сессии и cookies. |
| `actions/admin/requests.ts` | `claimRequest`<br>`updateRequestNotes`<br>`recheckAml`<br>`completeRequest`<br>`rejectRequest`<br>`overrideHighRisk` | Жизненный цикл заявки: атомарное взятие в работу, сохранение кошелька/заметок, запуск AML-проверки через провайдера/мок с записью в `aml_checks`, перевод в статус выполнена/отклонена, согласование высокого риска учредителем. Инвалидирует кэш `/admin` и `/admin/requests/[id]`. |
| `actions/admin/calculator.ts` | `createCommissionRule`<br>`updateCommissionRule`<br>`toggleCommissionRule`<br>`updateCurrencySettings`<br>`createCalculatorCurrency`<br>`updateCityExchangeCode` | Последние три: сеть, код Obmify, лимиты и резерв валюты; новая позиция валюты; код города. Возвращают `{ ok, error }` через `formatActionError`, пишут аудит `CURRENCY_SETTINGS_UPDATED` / `CURRENCY_CREATED` / `CITY_EXCHANGE_CODE_UPDATED`.<br> Создание, правка и деактивация правил комиссий. Проверяет корректность сочетаний города/страны и пар, перехватывает дубликаты `scopeKey` (Prisma `P2002`), инвалидирует кэш страниц `/rates` для всех локалей (`uk`, `ru`, `en`) и `/admin/calculator`. Доступно и `MANAGER`, и `FOUNDER`. |
| `actions/admin/settings.ts` | `updateRiskThreshold` | Обновление глобального порога риска (по умолчанию 50%). Только для `FOUNDER`. |
| `actions/admin/users.ts` | `createManager`<br>`toggleUserActive` | Создание нового менеджера и переключение активности аккаунта. Проверяет дубликаты email (с отдельным текстом, если аккаунт уже существует, но заблокирован), запрещает самоблокировку и блокировку последнего активного учредителя. Инкрементирует `sessionVersion` для мгновенного разлогина. Только для `FOUNDER`. |

---

### 2.4. Ядро безопасности и авторизации (`lib/auth/`)

| Файл | Зона ответственности |
|---|---|
| `auth.ts` | Конфигурация NextAuth (Auth.js v5): Credentials Provider + опциональный Google OAuth, стратегия JWT, `trustHost: true`, чтение пользователей из Prisma `db.user`, проверка хеша пароля через `bcryptjs`, заполнение полей токена и сессии (`id`, `role`, `sessionVersion`). |
| `types/next-auth.d.ts` | Расширение типов TypeScript для NextAuth: добавление `role: UserRole` и `sessionVersion?: number` в интерфейсы `Session`, `User`, `JWT`. |
| `lib/auth/require-staff.ts` | Единый модуль авторизации персонала:<br>• `verifyCurrentStaff(options?)` — базовая проверка сессии, активности пользователя (`isActive === true`) и совпадения `sessionVersion` с базой.<br>• `requirePageStaff()` / `requirePageFounder()` — для RSC-страниц и layout (при сбое делают `redirect("/admin/login?reason=session_expired")`).<br>• `requireStaff()` / `requireFounder()` — для Server Actions (при сбое бросают `UNAUTHORIZED` / `FORBIDDEN`). |
| `lib/auth/password.ts` | Хелперы хеширования и сверки паролей `hashPassword(password)` и `verifyPassword(password, hash)` поверх `bcryptjs` (salt rounds = 12). |
| `lib/auth/action-utils.ts` | Утилиты обработки серверных ошибок: `isRedirectError(error)` (проверка `NEXT_REDIRECT` digest) и `formatActionError(error)` (превращение ошибок Prisma `P2002`/`P2025` и Zod в понятный русский текст). |
| `lib/auth/admin-whitelist.ts` | Заглушки обратной совместимости legacy-кода. Белый список упразднён — авторизация полностью переведена на пользователей базы данных. |

---

### 2.5. Бизнес-логика, комиссии и курсы (`lib/rates/`, `lib/domain/`)

| Файл | Зона ответственности |
|---|---|
| `lib/rates/fee-calculator.ts` | Чистая математика расчёта комиссий (без зависимостей от БД):<br>• `resolveCommissionRule()` — многоуровневый подбор ставки по приоритету (`CITY_PAIR` → `CITY_CURRENCY` → `COUNTRY_PAIR` → `COUNTRY_CURRENCY` → `CURRENCY` → `DEFAULT` 0%).<br>• `calculateExchangeWithFee()` — расчёт суммы к получению: суммирует комиссии сторон GIVE и GET, применяет к базовому курсу `amount * (giveRate / getRate) * (1 - totalFee / 100)`.<br>• `roundExchangeAmount()` — округление (2 знака при `>= 100`, 4 знака при `< 100`). |
| `lib/rates/limits.ts` | Чистые функции лимитов: `resolvePairLimits(give, get, effectiveRate)` переводит мин/макс обеих валют и резерв валюты «получаю» в границы суммы «отдаю» (берётся более строгая граница); `checkAmountLimits()` → `BELOW_MIN` / `ABOVE_MAX` / `UNAVAILABLE`; `roundLimit()` (минимум вверх, максимум вниз). Используется калькулятором, `getRateSnapshot()` и фидом. |
| `lib/rates/currency-codes.ts` | Коды Obmify/BestChange: `rateKeyOf()` (USDTTRC20 → USDT для таблицы курсов), `currencyLabel()` («USDT TRC20»), `findCurrencyByCode()` (код → тикер → тикер+сеть → базовый тикер, для «USDT» приоритет TRC20), `splitCityCode()` (`CASHUSD_C_KIEV`), `resolveCalculatorPreset()` для GET-параметров `/rates`. |
| `lib/rates/exchange-feed.ts`, `lib/rates/feed-format.ts` | `buildExchangeFeed()`: все направления, где обе валюты активны и с кодом Obmify, хотя бы одна сторона крипта, по обоим тикерам есть живой курс и лимиты допускают обмен. Направления с наличными разворачиваются по городам с кодом; комиссия считается `calculateExchangeWithFee` с правилами страны/города. `renderFeedXml()` (в чистом `feed-format.ts`) отдаёт XML BestChange: `from/to/in/out/amount/minamount/maxamount/param/city`. |
| `lib/rates/calculator-types.ts` | TypeScript-интерфейсы: `CalculatorCurrencyData`, `CalculatorLocationData`, `CalculatorConfig`, `CalculatorAdminData`. |
| `lib/rates/calculator-config.ts` | Серверная загрузка активных валют, городов, стран и правил комиссий из Prisma с безопасным fallback на статические моки `calculator-mocks.ts`. |
| `lib/rates/rate-service.ts` | Серверный сервис курсов (все курсы в USD за единицу, USDT = USD = платёжки = 1). Источники по приоритету: BTC/ETH/TRX — WhiteBIT (середина стакана к USDT) → CoinGecko; **UAH — только WhiteBIT `USDT_UAH`** (официальный курс НБУ/open.er-api на 4–5% ниже рынка и давал убыток при покупке USDT за гривну); EUR — open.er-api → WhiteBIT `USDT_EUR`. Обновление раз в 60 с, при сбое провайдера последний живой курс (до 6 ч). `getServerRates()` возвращает `tickerSources`; если для тикера заявки есть только захардкоженный `DEFAULT_RATES`, `getRateSnapshot()` бросает `RatesUnavailableError`, и `POST /api/exchange-requests` отвечает 503 `RATES_UNAVAILABLE`. Формирует снимок курса `RateSnapshot` с фиксацией применённых ставок комиссий (`feePercent`, `feeRuleIds`, `feeSources`), сетей, кодов Obmify и лимитов. Курс ищется по `rateTicker` валюты (USDT для USDTTRC20/USDTERC20). Сумма вне лимитов: `AmountOutOfLimitsError`, `POST /api/exchange-requests` отвечает 422 `AMOUNT_OUT_OF_LIMITS`. |
| `lib/rates/market-rates.ts` | Чистый разбор ответов WhiteBIT (`/api/v2/public/ticker`, mid = (bid+ask)/2, строка отбрасывается при спреде > 3%) и CoinGecko. Без сети и `server-only`, покрыт `tests/unit/market-rates.test.ts`. |
| `lib/domain/crm-types.ts` | Доменные типы CRM: `RiskColor` (`green`, `yellow`, `red`), `AttentionReason`, `StaffRole`, `DomainRequestStatus`, `DomainAmlStatus`. |
| `lib/domain/policy.ts` | Чистые доменные правила:<br>• `getRiskColor()` — определение цвета риска по порогу `threshold` (`green <= threshold * 0.5`, `yellow <= threshold`, `red > threshold`).<br>• `getAttentionReasons()` — сбор причин внимания (`MISSING_WALLET`, `MISSING_PHONE`, `MISSING_EMAIL`, `AML_REVIEW`, `AML_HIGH_RISK`, `AML_ERROR`).<br>• `requiresAttention()` — флаг внимания (`true`, если одновременно нет телефона и email, либо AML равен REVIEW/HIGH_RISK/ERROR).<br>• `canCompleteRequest()` — проверка права завершить заявку.<br>• `canTransitionStatus()` — матрица допустимых переходов статусов. |

---

### 2.6. Данные, заявки, AML, уведомления и аудит

| Файл | Зона ответственности |
|---|---|
| `lib/requests.ts` | Серверная выборка заявок для админки (`getRequests`, `getRequestById`, `getRiskThreshold`). Форматирует Decimal в строки, вычисляет `riskColor` и сработавший порог. |
| `lib/requests/request-service.ts` | Серверное создание публичной заявки из формы `/rates`, вычисление признаков внимания и первичная запись в `audit_logs`. |
| `app/api/exchange-requests/route.ts` | Публичный HTTP API endpoint (`POST /api/exchange-requests`). Валидирует тело через Zod, запрашивает снимок курса с учётом комиссии по переданной локации, сохраняет заявку в БД и запускает неблокирующую отправку уведомлений. |
| `lib/aml/aml-service.ts` | Сервис AML-проверок кошельков:<br>• `MockAmlService` — детерминированный мок (префиксы `error...` → ERROR, `high...`/`risk...` → HIGH_RISK 87%, `review...`/`warn...` → REVIEW 42%, остальные → CLEAR 0..25%).<br>• `ProviderAmlService` — вызов внешнего REST API с Bearer-токеном и таймаутом.<br>• `getAmlService()` — автоматический выбор режима по переменным окружения. |
| `lib/notifications/notification-dispatcher.ts` | Диспетчер уведомлений о новых заявках: Telegram Bot API (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_MANAGER_CHAT_IDS`) с fallback на Nodemailer SMTP. Если ключи не заданы — безопасно логирует пропуск, не ломая создание заявки. |
| `lib/audit/audit-service.ts` | Запись действий администраторов и системы в таблицу `audit_logs` (`actorUserId`, `action`, `entityType`, `entityId`, `before`, `after`, `metadata`). |
| `lib/config/env.ts` | Отказоустойчивый парсер `process.env` на Zod. Все внешние ключи (AML, Telegram, SMTP, CoinGecko) строго опциональны и не валят сборку при отсутствии. |
| `lib/db.ts` | Глобальный синглтон PrismaClient для предотвращения исчерпания пула соединений в development. |

---

### 2.7. Схема БД и Seed (`prisma/`)

| Файл | Описание |
|---|---|
| `prisma/schema.prisma` | Модели: `User`, `ExchangeRequest`, `SystemSetting`, `AmlCheck`, `AuditLog`, `CalculatorCurrency`, `CalculatorCountry`, `CalculatorCity`, `CommissionRule`, `Partner`, `ReferralClick`, `PartnerPayout`. Enums: `UserRole` (`MANAGER`, `FOUNDER`, `PARTNER`), `RequestStatus`, `AmlStatus`, `CommissionSide`, `AssetCategory`, `PartnerCommissionModel`, `PayoutStatus`. |
| `prisma/seed.ts` | Идемпотентный сид базы: создание учредителя по `SEED_FOUNDER_EMAIL` / `SEED_FOUNDER_PASSWORD`, дефолтного порога риска `risk_threshold_percent = 50`, а также начальных валют, стран и городов из `calculator-mocks.ts`. Не затирает существующие данные. |
| `prisma/migrations/` | SQL-миграции Prisma. `20261127120000_add_currency_networks_limits`: поля `rate_ticker`, `network`, `exchange_code`, `min_amount`, `max_amount`, `reserve` у валют и `exchange_code` у городов; переименовывает строку `USDT` в `USDTTRC20` (id и правила комиссий сохраняются) и проставляет коды Obmify известным валютам и городам. USDT ERC20 создаёт сид. |

---

### 2.8. Валидация (`lib/validation/`) и Тесты (`tests/unit/`)

| Файл | Назначение |
|---|---|
| `lib/validation/exchange-request.ts` | Zod-схема публичной заявки на обмен: `giveAmount`, `giveCurrency`, `getCurrency`, `location` (страна, город, опциональные `countryId`, `cityId`), `telegram` (нормализация `@username`), опциональные `phone` и `email`, `idempotencyKey`. |
| `lib/validation/calculator.ts` | Zod-схемы для правил комиссий: `commissionRuleInputSchema`, `commissionRuleIdSchema` и функция детерминированного ключа `makeCommissionScopeKey()`. |
| `lib/validation/admin.ts` | Zod-схемы для административных мутаций: `requestIdSchema`, `rejectionReasonSchema`, `overrideReasonSchema`, `requestNotesSchema`, `thresholdSchema`, `createUserSchema`. |
| `tests/unit/policy.test.ts` | Unit-тесты на `node:test`: расчёт цветов риска, логика флага «Требует внимания», допустимые переходы статусов заявок, права ролей на управление командой и завершение рискованных заявок. |
| `tests/unit/market-rates.test.ts` | Unit-тесты разбора курсов WhiteBIT/CoinGecko: середина стакана, инверсия `USDT_UAH`, отбрасывание сломанного стакана. |
| `tests/unit/limits-and-codes.test.ts` | Лимиты направления (обе стороны, резерв, недоступность), поиск валют по кодам Obmify, разбор `?from&to&city&amount`, нотация `in/out` и XML-фид. |
| `tests/unit/fee-calculator.test.ts` | Unit-тесты на `node:test`: иерархия подбора правил комиссий (город/пара → город → страна/пара → страна → валюта → 0%), дифференциация комиссий по городам для одной валюты, комбинирование ставок GIVE и GET, точность округления. |

---

### 2.9. Партнёрская программа и ЛК партнёра (`/partner`)

- **Роль `PARTNER`** (enum `UserRole`): учётная запись партнёра — обычный `User` с ролью `PARTNER`, связанный 1:1 с `Partner` (`Partner.userId`). Партнёр **не** является сотрудником: `verifyCurrentStaff()` отклоняет его (`reason: "not_staff"`, редирект на `/partner`), а Credentials-провайдер в `auth.ts` принимает поле `portal` (`"admin"` | `"partner"`) и пускает в каждый портал только свои роли.
- **Деньги партнёра — в USD (USDT-эквивалент).** `ExchangeRequest.partnerRewardAmount` начисляется в `completeRequest` через `calculateRequestPartnerRewardUsd()` (`lib/referral/reward.ts`) по курсу `giveRateInUsd` из `rateSnapshot`. Процент и модель фиксируются в заявке при создании.
- **Баланс:** `начислено (COMPLETED) − выплачено (PAID) − в обработке (PENDING)` — `getPartnerBalance()` в `lib/partners/partner-service.ts`.

| Файл | Зона ответственности |
|---|---|
| `lib/auth/require-partner.ts` | `verifyCurrentPartner()`, `requirePagePartner()` (redirect на `/partner/login?reason=session_expired`), `requirePartner()` (throw `UNAUTHORIZED`). Проверяет `isActive`, `sessionVersion`, роль и активность `Partner`. |
| `lib/partners/partner-service.ts` | Баланс, дашборд партнёра (без контактов клиентов), список партнёров и лог выплат для админки, `lockPartnerRow()` (`SELECT … FOR UPDATE`). |
| `lib/partners/labels.ts` | Клиентобезопасные подписи статусов/моделей и форматтеры `formatUsd`, `formatDateTime`. |
| `lib/validation/partner.ts` | Zod: `createPartnerSchema`, `partnerAccountSchema`, `updatePartnerSchema`, `payoutRequestSchema` (минимум `MIN_PAYOUT_USD`), `payoutDecisionSchema`, `payoutRejectSchema`. |
| `actions/admin/partners.ts` | FOUNDER: `createPartner` (User+Partner в транзакции), `createPartnerAccess` (доступ для партнёра без аккаунта, напр. засиженного Obmify), `updatePartner` (имя, модель, %; код неизменяем), `togglePartnerActive` (блокирует и ссылку, и вход, `sessionVersion++`). |
| `actions/admin/payouts.ts` | FOUNDER: `markPayoutPaid`, `rejectPayout` — атомарно только из `PENDING`. |
| `actions/partner/auth.ts` | `partnerLoginAction` (`portal: "partner"`), `partnerLogoutAction`. |
| `actions/partner/payouts.ts` | `requestPayout`: блокировка строки партнёра, один `PENDING` за раз, сумма ≤ доступного баланса. |
| `app/(dashboard)/admin/(protected)/partners/page.tsx` + `components/admin/partners-management.tsx` | Раздел «Партнёры» (FOUNDER). |
| `app/(dashboard)/admin/(protected)/payouts/page.tsx` + `components/admin/payouts-log.tsx` | Раздел «Выплаты» (FOUNDER): лог всех запросов на вывод, фильтр по статусу, подтверждение/отклонение. Счётчик `PENDING` в навбаре. |
| `app/(dashboard)/partner/login/*` | Вход партнёра. |
| `app/(dashboard)/partner/(protected)/*` + `components/partner/*` | ЛК: реф-ссылка, клики, заявки и статусы, баланс, запрос на вывод и история. |

`/partner` исключён из matcher в `proxy.ts` (иначе next-intl перепишет его в `/uk/partner`) и закрыт в `robots.ts`.

### 2.10. Сети, лимиты, резервы и интеграция с Obmify

- **Позиции валют.** Одна строка `CalculatorCurrency` = одна позиция в Obmify. USDT TRC20 и USDT ERC20 — разные строки (`ticker` USDTTRC20/USDTERC20) с общим `rateTicker = USDT`. Таблица курсов `getServerRates()` по-прежнему ключуется базовыми тикерами; везде, где нужен курс, бери `rateKeyOf(currency)`, а не `ticker`.
- **Лимиты** (`minAmount`, `maxAmount`) задаются в единицах валюты и действуют на обе стороны; **резерв** ограничивает сумму «получаю». `null` = без ограничения. Проверка на клиенте (подсказка «Мин./Макс.», кнопка блокируется) и на сервере (422) идёт через `lib/rates/limits.ts`.
- **GET-параметры `/rates`:** `?from=USDTTRC20&to=CASHUSD_C_KIEV&amount=1000&ref=obmify`. Город можно передать суффиксом `_C_<код>` или `?city=KIEV`. Также принимаются `cur_from`/`cur_to`. Неизвестные коды игнорируются. `ref` по-прежнему обрабатывают `proxy.ts` и `ReferralTracker`.
- **Эндпоинты:** `GET /export/rates.xml` (XML BestChange/Obmify, `app/export/rates.xml/route.ts`) и `GET /api/exchange-directions` (те же данные в JSON: валюты, города, направления с курсом, комиссией, мин/макс, резервом и ссылкой на калькулятор). Кэш CDN 30 с. В фид не попадают валюты без кода Obmify, наличные в городах без кода и пары без живого курса.

## 3. Шпаргалка для ИИ: как вносить изменения

1. **Если нужно добавить новый Server Action для админки:**
   - Создавай функцию в `actions/admin/*.ts` с директивой `"use server"`.
   - Авторизацию проверяй через `await requireStaff()` или `await requireFounder()`.
   - Входные данные валидируй через `schema.safeParse()`.
   - Ошибки перехватывай в `try/catch`: обязательно проверяй `if (isRedirectError(error)) throw error;` перед форматированием пользовательского ответа.
   - Записывай значимые действия в `writeAudit(...)`.
   - Инвалидируй кэш через `revalidatePath(...)`.
   - НЕ создавай дублирующий маршрут в `app/api/admin/...`.

2. **Если нужно добавить новую страницу в админку:**
   - Размещай в `app/(dashboard)/admin/(protected)/[section]/page.tsx`.
   - Обязательно добавляй `export const dynamic = "force-dynamic";`.
   - Проверяй доступ через `await requirePageStaff()` (или `requirePageFounder()`), чтобы неавторизованные пользователи сразу получали чистый редирект, а не необработанный `Error`.
   - Добавляй ссылку в навигацию `components/admin/admin-navbar.tsx`.

3. **Если нужно изменить логику расчёта сумм или комиссий:**
   - Меняй чистую функцию в `lib/rates/fee-calculator.ts`.
   - Проверяй, что изменения синхронно отражаются в `components/Rates/Calculator.tsx` и `lib/rates/rate-service.ts`.
   - Дополняй тесты в `tests/unit/fee-calculator.test.ts` и прогоняй `npm run test:unit`.
