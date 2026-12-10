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
| `app/(dashboard)/admin/(protected)/cities/page.tsx` | Города калькулятора (`/admin/cities`): все города с числом правил комиссий, порядок как в калькуляторе (`compareCities`). Рендерит `CityManagement`. | `MANAGER`, `FOUNDER` |
| `app/(dashboard)/admin/(protected)/settings/page.tsx` | Раздел настроек CRM (`/admin/settings`). Защищён через `requirePageFounder()`. Загружает текущий порог риска `risk_threshold_percent`. Рендерит `SettingsForm`. | Только `FOUNDER` |
| `app/(dashboard)/admin/(protected)/team/page.tsx` | Раздел управления сотрудниками (`/admin/team`). Защищён через `requirePageFounder()`. Загружает список сотрудников из БД. Рендерит `TeamManagement`. | Только `FOUNDER` |
| `app/(dashboard)/admin/(protected)/help/**` | Помощь для менеджеров (`/admin/help`, `/admin/help/[slug]`): статьи со скриншотами, см. §2.13. Статьи с `founderOnly` менеджеру отдают 404. | `MANAGER`, `FOUNDER` |

---

### 2.2. Клиентские UI-компоненты админки (`components/admin/`)

| Файл | Зона ответственности |
|---|---|
| `components/admin/admin-navbar.tsx` | Верхняя панель CRM: «Заявки» и «Платежи» (счётчик к разбору) прямыми ссылками, выпадающие «Справочники» (комиссии и валюты, реквизиты, города) и «Управление» (только `FOUNDER`: партнёры, выплаты со счётчиком, адреса, команда, настройки), подсветка текущего раздела. Справа «Помощь» и меню профиля (email, роль, «Выйти» через `adminLogoutAction`). Уже `lg` все разделы в одном меню-гамбургере. Новый раздел добавляется в `primary` или в группу `groups`. |
| `components/admin/request-table.tsx` | Таблица заявок на главной: номер заявки `#number`, поиск (номер, Telegram, email, телефон, кошелёк, адрес депозита, TXID), фильтр по всем статусам (`REQUEST_STATUS_LABELS` из `lib/partners/labels.ts`), переключатель «Только требуют внимания», цветовой индикатор риска, цветной бейдж статуса, ссылка в карточку. |
| `components/admin/request-detail-form.tsx` | Карточка заявки: статус и срок фиксации курса, ссылка на страницу заявки клиента `/order/<token>`; блок «Оплата и реквизиты» (категории направления, адрес депозита, «клиент оплатил» и TXID, подтверждение оплаты, реквизиты получателя полностью, memo); контакты, комиссия, AML-статус клиента, партнёр; форма кошелька/заметок и AML-проверка. Кнопки: «Взять в работу» (только назначает ответственного), «Оплата получена» (`confirmPayment`, из NEW/AWAITING_PAYMENT/PAYMENT_CHECK/EXPIRED), «Выплачено, завершить» (из IN_PROGRESS, блок при высоком риске без override), «Отклонить» (из любого незакрытого), «Разрешить высокий риск» (FOUNDER). |
| `components/admin/request-detail-modal.tsx` | Сохранена для обратной совместимости старых импортов; перенаправляет в отдельный роут `/admin/requests/[id]`. |
| `components/admin/calculator-management.tsx` | Интерфейс управления комиссиями калькулятора: фильтры по валюте, стране, городу, статусу; форма добавления/редактирования правил (валюта, сторона GIVE/GET, страна/город, пара, процент); переключение активности правила в 1 клик; интерактивный блок «Проверка расчёта (Симулятор)». Карточки пяти базовых категорий (`SystemSetting` `calculator_base_categories`): Крипта → Наличные, Наличные → Крипта, Крипта → Платёжки (`CRYPTO_PAYMENT`, также наличные ↔ платёжки), Платёжки → Крипта (`PAYMENT_TO_CRYPTO`; если в сохранённой настройке ключа нет, берётся значение `CRYPTO_PAYMENT`), Крипта → Крипта. Третья вкладка «Валюты, лимиты и резервы» рендерит `CurrencySettingsManagement`. |
| `components/admin/city-management.tsx` | Раздел «Города»: форма добавления/правки (страна, название uk/ru/en, код Obmify, порядок), поиск, таблица, включение/выключение с подтверждением, предупреждение о городах без кода Obmify (их нет в фиде). Удаления нет. |
| `components/admin/currency-settings-management.tsx` | Вкладка `/admin/calculator` «Валюты, лимиты и резервы»: таблица валют (код Obmify, тикер курса, сеть, мин/макс, резерв, **метки фида** `verifying/cardverify/reg/floating/delivery`, активность) с сохранением построчно; форма новой позиции валюты (например, USDT ERC20); коды городов Obmify (тот же код правится и в `/admin/cities`). Ссылки на `/export/rates.xml` и `/api/exchange-directions`. |
| `components/admin/deposit-addresses-management.tsx` | Раздел `/admin/deposit-addresses` (FOUNDER): добавление адреса (сеть, адрес, memo, подпись, флаг «Общий»), таблица пула (свободен/занят/общий, сколько раз выдан, последняя заявка), «Выключить/Включить», «Освободить» одноразовый адрес (только если его заявка закрыта). |
| `components/admin/settings-form.tsx` | Форма изменения порога риска в процентах (0..100%). Сохраняет значение в `system_settings` через `updateRiskThreshold`. |
| `components/admin/team-management.tsx` | Таблица сотрудников и форма создания нового менеджера (имя, email, пароль от 12 символов). Кнопка блокировки/активации с инкрементом `sessionVersion`. Блокировка текущего авторизованного учредителя программно заблокирована (`disabled`). |

---

### 2.3. Серверные действия (`actions/admin/`)

Все Server Actions выполняются строго на сервере (`"use server"`), валидируют входные данные через Zod, проверяют сессию через `requireStaff()` или `requireFounder()`, пишут события в `audit_logs` и безопасно форматируют ошибки (без утечки путей файлов и сырых стектрейсов базы данных).

| Файл | Экшены | Описание |
|---|---|---|
| `actions/admin/auth.ts` | `loginWithCredentialsAction`, `adminLogoutAction` | Серверная авторизация по email/паролю и выход с гарантированным сбросом сессии и cookies. |
| `actions/admin/requests.ts` | `claimRequest`<br>`confirmPayment`<br>`updateRequestNotes`<br>`recheckAml`<br>`completeRequest`<br>`rejectRequest`<br>`overrideHighRisk` | Жизненный цикл заявки: `claimRequest` атомарно назначает ответственного (статус не меняет); `confirmPayment` — оплата получена → `IN_PROGRESS` (+`paymentConfirmedAt`, назначает подтвердившего, если никто не назначен); сохранение кошелька/заметок; AML-проверка с записью в `aml_checks`; `completeRequest` только из `IN_PROGRESS`; `rejectRequest` из любого незакрытого статуса с условием по статусу в `updateMany`. Инвалидирует `/admin` и `/admin/requests/[id]`. |
| `actions/admin/calculator.ts` | `createCommissionRule`<br>`updateCommissionRule`<br>`toggleCommissionRule`<br>`updateCurrencySettings`<br>`createCalculatorCurrency`<br>`updateCityExchangeCode` | Последние три: сеть, код Obmify, лимиты и резерв валюты; новая позиция валюты; код города. Возвращают `{ ok, error }` через `formatActionError`, пишут аудит `CURRENCY_SETTINGS_UPDATED` / `CURRENCY_CREATED` / `CITY_EXCHANGE_CODE_UPDATED`.<br> Создание, правка и деактивация правил комиссий. Проверяет корректность сочетаний города/страны и пар, перехватывает дубликаты `scopeKey` (Prisma `P2002`), инвалидирует кэш страниц `/rates` для всех локалей (`uk`, `ru`, `en`) и `/admin/calculator`. Доступно и `MANAGER`, и `FOUNDER`. |
| `actions/admin/cities.ts` | `createCity`<br>`updateCity`<br>`toggleCity` | Города калькулятора (`requireStaff`). Логика в `lib/rates/calculator-cities.ts`: проверка дубля названия в стране и занятого кода с понятной ошибкой (`CityInputError`), slug как в сиде, страну у существующего города менять нельзя (на пару страна + город завязаны правила комиссий). Аудит `CITY_CREATED` / `CITY_UPDATED` / `CITY_ENABLED` / `CITY_DISABLED`, сброс кэша `/rates`, фида и `/admin/calculator`. |
| `actions/admin/settings.ts` | `updateRiskThreshold` | Обновление глобального порога риска (по умолчанию 50%). Только для `FOUNDER`. |
| `actions/admin/users.ts` | `createManager`<br>`toggleUserActive` | Создание нового менеджера и переключение активности аккаунта. Проверяет дубликаты email (с отдельным текстом, если аккаунт уже существует, но заблокирован), запрещает самоблокировку и блокировку последнего активного учредителя. Инкрементирует `sessionVersion` для мгновенного разлогина. Только для `FOUNDER`. |
| `actions/admin/deposit-addresses.ts` | `createDepositAddress`<br>`toggleDepositAddress`<br>`releaseDepositAddress` | Пул адресов депозита (FOUNDER). Адрес проверяется по формату сети (`isValidAddress`), дубликат `(network, address)` → понятная ошибка. Освобождение одноразового адреса запрещено, пока его заявка не закрыта. Аудит `DEPOSIT_ADDRESS_*`. |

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
| `lib/rates/exchange-feed.ts`, `lib/rates/feed-format.ts`, `lib/rates/feed-params.ts` | `buildExchangeFeed()`: все направления, где обе валюты активны и с кодом Obmify, хотя бы одна сторона крипта, по обоим тикерам есть живой курс и лимиты допускают обмен. Направления с наличными разворачиваются по городам с кодом; комиссия считается `calculateExchangeWithFee` с правилами страны/города. `renderFeedXml()` (в чистом `feed-format.ts`) отдаёт XML BestChange: `from/to/in/out/amount/minamount/maxamount/param/city`. `<param>` = `manual` + метки валют (`CalculatorCurrency.feedParams`) через `directionFeedParams()`: `cardverify` берётся только с валюты «отдаю», `delivery` только с валюты «получаю». |
| `lib/rates/calculator-types.ts` | TypeScript-интерфейсы: `CalculatorCurrencyData`, `CalculatorLocationData`, `CalculatorConfig`, `CalculatorAdminData`. |
| `lib/rates/calculator-config.ts` | Серверная загрузка активных валют, городов (с `cityRu/cityEn/countryRu/countryEn/sortOrder`, в порядке `sortCitiesForDisplay`), стран и правил комиссий из Prisma с безопасным fallback на статические моки `calculator-mocks.ts`. |
| `lib/rates/calculator-cities.ts` | `server-only`: `createCalculatorCity`, `updateCalculatorCity`, `setCalculatorCityActive`, `cityAuditView`. Города не удаляются: на них ссылаются правила и заявки. |
| `lib/rates/location-names.ts` | Чистые функции для клиента и сервера: `localizedCityName/localizedCountryName` (ru/en, иначе украинское), `locationMatchesQuery` (поиск по всем языкам и коду), `compareCities` (`sortOrder`, затем алфавит), `sortCitiesForDisplay` (страна с самым верхним городом первой), `makeCitySlug`. |
| `lib/rates/rate-service.ts` | Серверный сервис курсов (все курсы в USD за единицу, USDT = USD = платёжки = 1). Источники по приоритету: BTC/ETH/TRX — WhiteBIT (середина стакана к USDT) → CoinGecko; **UAH — только WhiteBIT `USDT_UAH`** (официальный курс НБУ/open.er-api на 4–5% ниже рынка и давал убыток при покупке USDT за гривну); EUR — open.er-api → WhiteBIT `USDT_EUR`. Обновление раз в 60 с, при сбое провайдера последний живой курс (до 6 ч). `getServerRates()` возвращает `tickerSources`; если для тикера заявки есть только захардкоженный `DEFAULT_RATES`, `getRateSnapshot()` бросает `RatesUnavailableError`, и `POST /api/exchange-requests` отвечает 503 `RATES_UNAVAILABLE`. Формирует снимок курса `RateSnapshot` с фиксацией применённых ставок комиссий (`feePercent`, `feeRuleIds`, `feeSources`), сетей, кодов Obmify и лимитов. Курс ищется по `rateTicker` валюты (USDT для USDTTRC20/USDTERC20). Сумма вне лимитов: `AmountOutOfLimitsError`, `POST /api/exchange-requests` отвечает 422 `AMOUNT_OUT_OF_LIMITS`. Валюта не найдена, выключена (`isActive=false`) или «отдаю» = «получаю»: `CurrencyUnavailableError` → 400 `CURRENCY_UNAVAILABLE`. |
| `lib/rates/market-rates.ts` | Чистый разбор ответов WhiteBIT (`/api/v2/public/ticker`, mid = (bid+ask)/2, строка отбрасывается при спреде > 3%) и CoinGecko. Без сети и `server-only`, покрыт `tests/unit/market-rates.test.ts`. |
| `lib/domain/crm-types.ts` | Доменные типы CRM: `RiskColor` (`green`, `yellow`, `red`), `AttentionReason`, `StaffRole`, `DomainRequestStatus`, `DomainAmlStatus`. |
| `lib/domain/policy.ts` | Чистые доменные правила:<br>• `getRiskColor()` — цвет риска по порогу.<br>• `getAttentionReasons()` / `requiresAttention()` — причины и флаг внимания.<br>• `canCompleteRequest()` — право завершить заявку.<br>• `canTransitionStatus()` — матрица переходов всех 8 статусов (`EXPIRED → IN_PROGRESS` разрешён для поздней оплаты), `PAYMENT_CONFIRMABLE_STATUSES`, `isFinalStatus()`. |

---

### 2.6. Данные, заявки, AML, уведомления и аудит

| Файл | Зона ответственности |
|---|---|
| `lib/requests.ts` | Серверная выборка заявок для админки (`getRequests`, `getRequestById`, `getRiskThreshold`). Форматирует Decimal в строки, вычисляет `riskColor` и сработавший порог. |
| `lib/requests/request-service.ts` | Создание публичной заявки в одной транзакции: запись с `publicToken` (секрет ссылки), категориями сторон и реквизитами получения → выдача адреса депозита (`allocateDepositAddress`, только если клиент отдаёт крипту) → статус `AWAITING_PAYMENT` + `expiresAt = rateCapturedAt + ORDER_TTL_MINUTES` (2 часа) или `NEW`. Аудит `REQUEST_CREATED` с провайдером адреса. |
| `lib/requests/order-flow.ts` | Чистый жизненный цикл заявки для клиента: `ORDER_TTL_MINUTES = 120` (2 часа, как в SEO-текстах), `initialOrderStatus()`, `canClientMarkPaid()`, `canClientCancel()`, `orderProgress()` (5 шагов степпера: создана → оплата → проверка → выплата → завершена; закрытые статусы останавливают степпер на своём шаге), `chainOf()` (USDTTRC20/TRX → TRC20, ETH → ERC20), `chainNeedsMemo()`. |
| `lib/requests/payout-details.ts` | Чистая проверка реквизитов получения по категории валюты «получаю»: CRYPTO — адрес по формату сети (+memo для TON/XRP/…), PAYMENT — счёт/карта (Луна для 13–19 цифр) и имя получателя, CASH — ничего. Коды ошибок → `messages/*.json` `ExchangeForm.errors`. `maskAccount()` для показа клиенту и в Telegram. Одна функция в форме и на сервере. |
| `lib/requests/order-service.ts` | Страница заявки и действия клиента по токену: `getOrderByToken()` (ленивая просрочка `AWAITING_PAYMENT → EXPIRED`, подписи валют, маска карты), `markOrderPaid()` (→ `PAYMENT_CHECK`, TXID), `cancelOrder()` (из NEW/AWAITING_PAYMENT), `expireOverdueRequests()` (вызывается при загрузке списка и карточки в CRM). |
| `lib/payments/deposit-address.ts` | Провайдеры адресов депозита (`DepositAddressProvider`). Сейчас `pool`: одноразовый адрес сети (`SELECT … FOR UPDATE SKIP LOCKED`, закрепляется за заявкой навсегда), иначе общий `isReusable` (тестовый). Генерация адресов (xpub/API процессинга) добавляется новым провайдером первым в `getDepositAddressProviders()`. |
| `actions/order/order.ts` | Публичные server actions страницы заявки: `markOrderPaidAction(token, txHash)`, `cancelOrderAction(token)`. Доступ только по токену, ответы кодами ошибок, уведомление менеджерам в Telegram/email. |
| `app/[locale]/(pages)/order/[token]/page.tsx` + `components/Order/*` | Страница заявки клиента (noindex, `force-dynamic`): степпер этапов, сообщение по статусу, блок оплаты (QR SVG через `qrcode` на сервере, адрес, сумма, сеть, memo, копирование), таймер 2 часа, детали заявки, «Я оплатил» + TXID, «Отменить», автообновление раз в 15 с до финального статуса. |
| `app/api/exchange-requests/route.ts` | Публичный `POST /api/exchange-requests`: Zod → снимок курса с комиссией → проверка реквизитов по категории валюты из БД (`PAYOUT_INVALID` 400 с кодами полей) → реферал → `createExchangeRequest` → уведомление менеджерам (номер, реквизиты, адрес депозита или «адреса нет»). Ответ 201: `{ requestId, number, token, status }`; калькулятор переходит на `/order/<token>`. |
| `lib/aml/aml-service.ts` | Сервис AML-проверок кошельков:<br>• `MockAmlService` — детерминированный мок (префиксы `error...` → ERROR, `high...`/`risk...` → HIGH_RISK 87%, `review...`/`warn...` → REVIEW 42%, остальные → CLEAR 0..25%).<br>• `ProviderAmlService` — вызов внешнего REST API с Bearer-токеном и таймаутом.<br>• `getAmlService()` — автоматический выбор режима по переменным окружения. |
| `lib/notifications/notification-dispatcher.ts` | Диспетчер уведомлений о новых заявках: Telegram Bot API (`TELEGRAM_BOT_TOKEN`, `TELEGRAM_MANAGER_CHAT_IDS`) с fallback на Nodemailer SMTP. Если ключи не заданы — безопасно логирует пропуск, не ломая создание заявки. |
| `lib/audit/audit-service.ts` | Запись действий администраторов и системы в таблицу `audit_logs` (`actorUserId`, `action`, `entityType`, `entityId`, `before`, `after`, `metadata`). |
| `lib/config/env.ts` | Отказоустойчивый парсер `process.env` на Zod. Все внешние ключи (AML, Telegram, SMTP, CoinGecko) строго опциональны и не валят сборку при отсутствии. |
| `lib/db.ts` | Глобальный синглтон PrismaClient для предотвращения исчерпания пула соединений в development. |

---

### 2.7. Схема БД и Seed (`prisma/`)

| Файл | Описание |
|---|---|
| `prisma/schema.prisma` | Модели: `User`, `ExchangeRequest`, `DepositAddress`, `SystemSetting`, `AmlCheck`, `AuditLog`, `CalculatorCurrency`, `CalculatorCountry`, `CalculatorCity`, `CommissionRule`, `Partner`, `ReferralClick`, `PartnerPayout`. Enums: `UserRole`, `RequestStatus` (`NEW`, `AWAITING_PAYMENT`, `PAYMENT_CHECK`, `IN_PROGRESS`, `COMPLETED`, `REJECTED`, `CANCELLED`, `EXPIRED`), `AmlStatus`, `CommissionSide`, `AssetCategory`, `PartnerCommissionModel`, `PayoutStatus`. |
| `prisma/seed.ts` | Идемпотентный сид базы: создание учредителя по `SEED_FOUNDER_EMAIL` / `SEED_FOUNDER_PASSWORD`, дефолтного порога риска `risk_threshold_percent = 50`, а также начальных валют, стран и городов из `calculator-mocks.ts`. Не затирает существующие данные. |
| `prisma/migrations/` | SQL-миграции Prisma. `20261209120000_calculator_location_names`: `name_ru/name_en` у стран и городов, `sort_order` у городов (по умолчанию 100, Киев 10), переводы для стран и городов из сида. `20261127120000_add_currency_networks_limits`: сети, коды Obmify, лимиты и резервы валют, коды городов. `20261128120000_order_flow_deposit_addresses`: новые статусы заявки, `number` (с 1001), `public_token`, категории сторон, `expires_at`, поля депозита и оплаты клиента, реквизиты получателя, `wallet_memo`; таблица `deposit_addresses`; `calculator_currencies.feed_params`. `20261129120000_westwallet_deposits`: `deposit_addresses.source/external_currency/external_label/last_checked_at`, таблица `deposit_transactions`, enums `DepositAddressSource`, `DepositMatchResult`. |

---

### 2.8. Валидация (`lib/validation/`) и Тесты (`tests/unit/`)

| Файл | Назначение |
|---|---|
| `lib/validation/exchange-request.ts` | Zod-схема публичной заявки: `giveAmount`, `giveCurrency`, `getCurrency`, `location`, `telegram` (нормализация `@username`), опциональные `phone`, `email`, `idempotencyKey`, реквизиты `walletAddress`, `walletMemo`, `recipientAccount`, `recipientName`, `comment`. Обязательность реквизитов решает `validatePayoutDetails()`. |
| `lib/validation/deposit-address.ts` | Zod: новый адрес депозита (сеть, адрес по формату сети, memo, подпись, `isReusable`). |
| `lib/validation/calculator.ts` | Zod-схемы для правил комиссий: `commissionRuleInputSchema`, `commissionRuleIdSchema` и функция детерминированного ключа `makeCommissionScopeKey()`. |
| `lib/validation/city.ts` | Zod: `calculatorCitySchema` (название uk обязательно, ru/en и код необязательны, пустое → null, код в верхнем регистре, порядок 0–9999), `calculatorCityIdSchema`. |
| `lib/validation/admin.ts` | Zod-схемы для административных мутаций: `requestIdSchema`, `rejectionReasonSchema`, `overrideReasonSchema`, `requestNotesSchema`, `thresholdSchema`, `createUserSchema`. |
| `tests/unit/policy.test.ts` | Unit-тесты на `node:test`: расчёт цветов риска, логика флага «Требует внимания», допустимые переходы статусов заявок, права ролей на управление командой и завершение рискованных заявок. |
| `tests/unit/market-rates.test.ts` | Unit-тесты разбора курсов WhiteBIT/CoinGecko: середина стакана, инверсия `USDT_UAH`, отбрасывание сломанного стакана. |
| `tests/unit/limits-and-codes.test.ts` | Лимиты направления (обе стороны, резерв, недоступность), поиск валют по кодам Obmify, разбор `?from&to&city&amount`, нотация `in/out` и XML-фид. |
| `tests/unit/location-names.test.ts` | Названия городов на языке страницы, поиск, порядок городов и стран, slug, схема формы города. |
| `tests/unit/fee-calculator.test.ts` | Unit-тесты на `node:test`: иерархия подбора правил комиссий (город/пара → город → страна/пара → страна → валюта → 0%), дифференциация комиссий по городам для одной валюты, комбинирование ставок GIVE и GET, точность округления. |
| `tests/unit/order-flow.test.ts` | Статусы и степпер заявки, срок 2 часа, действия клиента, сети и memo, формат адресов, Луна и маска карты, реквизиты по категориям, метки фида, переходы CRM. |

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

### 2.11. Флоу заявки клиента: проверка → оплата → статус

1. **Калькулятор** (`components/Rates/Calculator.tsx`): поля «куда получить» зависят от категории валюты «получаю» (`components/Rates/PayoutFields.tsx`): кошелёк (+memo) для крипты, реквизиты и имя для платёжки, подсказка о выдаче наличных. Кнопка «Перевірити заявку» проверяет форму той же функцией, что и сервер.
2. **Проверка** (`components/Rates/OrderReviewDialog.tsx`): модалка с деталями заявки, курсом, правилами фиксации курса и AML. В БД ничего не пишется до «Підтвердити».
3. **Создание**: `POST /api/exchange-requests` пересчитывает курс (409 `QUOTE_CHANGED` закрывает модалку и показывает новую сумму), выдаёт адрес депозита и возвращает `token`; клиент переходит на `/order/<token>`. Город берётся из БД по `cityId` (нет или выключен → 400 `LOCATION_INVALID`): от него зависят правила комиссии `CITY_*`. Сумма ≤ 0 → 400. `idempotencyKey` калькулятор создаёт один раз при открытии модалки проверки; повтор с тем же ключом (в том числе параллельный) получает 200 с той же заявкой и `duplicate: true`. Уведомление менеджерам уходит через `after()`, ответ клиенту его не ждёт.
4. **Страница заявки**: оплата по адресу с QR и таймером 2 часа, «Я оплатив» с TXID, отмена, степпер этапов, автообновление.
5. **CRM**: менеджер видит «клиент оплатил» и TXID, жмёт «Оплата получена» → «Выплачено, завершить».

Статусы: `NEW` (ручная заявка: наличные, платёжка без реквизитов или нет свободного адреса) · `AWAITING_PAYMENT` → `PAYMENT_CHECK` → `IN_PROGRESS` → `COMPLETED`; закрытие: `CANCELLED` (клиент), `EXPIRED` (срок вышел, ленивая проверка), `REJECTED` (оператор). Поздняя оплата: `EXPIRED → IN_PROGRESS` вручную.

Адреса депозита: раздел `/admin/deposit-addresses`. Без адреса для сети заявка всё равно создаётся (`NEW`), а в Telegram уходит «⚠️ Нет свободного адреса депозита».

**Фиатные реквизиты (платёжки: Wise, Revolut, PayPal, Payoneer…)**, раздел `/admin/payment-requisites` (MANAGER и FOUNDER):

| Файл | Назначение |
|---|---|
| `prisma/schema.prisma` → `PaymentRequisite` | Реквизиты валюты категории `PAYMENT`: `account` (карта/IBAN/email/@tag), `holderName`, `instructions` (видит клиент), `label` (только менеджеры), `isActive`, счётчик выдач. У заявки: `paymentRequisiteId` + копия `paymentAccount/paymentHolder/paymentInstructions`. Миграция `20261202120000_payment_requisites`. |
| `lib/payments/payment-requisites.ts` | `allocatePaymentRequisite(tx, ticker)`: активные реквизиты валюты по очереди (давно не выдававшиеся первыми). Реквизиты общие, ни за кем не закрепляются. |
| `actions/admin/payment-requisites.ts` | `create/update/toggle/deletePaymentRequisite` (`requireStaff`). Только для валют `PAYMENT`. Аудит `PAYMENT_REQUISITE_*` с маской номера. Удаление безопасно: у заявок остаётся копия. |
| `lib/validation/payment-requisite.ts` | Zod: нормализация номера, Луна для карт, длины полей. |
| `components/admin/payment-requisites-management.tsx` | Форма добавления/правки, таблица, предупреждение о валютах без активных реквизитов. |

Поведение по категории «отдаю»:
- `CRYPTO` + адрес выдан, `PAYMENT` + реквизиты выданы → `AWAITING_PAYMENT`, страница со степпером, таймером и «Я оплатив». Для фиата вместо TXID клиент может указать имя отправителя или номер перевода (`normalizePaymentReference` в `order-flow.ts`); подтверждает оплату только менеджер.
- `CASH` (в том числе наличные на наличные), а также крипта/платёжка без адреса или реквизитов → `NEW`, **ручная заявка** (`isManualOrder`): страница без степпера, только детали заявки, статус-бейдж, кнопка Telegram и отмена. Менеджер ведёт её вручную: «Оплата получена» → «Выплачено, завершить».

С этапа 4 оплату криптой подтверждает процессинг WestWallet (см. §2.12): адрес выдаётся из пула WestWallet, а при поступлении платежа заявка сама переходит `AWAITING_PAYMENT → PAYMENT_CHECK` с `paymentConfirmedAt`. Дальше AML и менеджер, как раньше: в `IN_PROGRESS` система автоматически не переводит.

### 2.12. WestWallet: адреса депозита и входящие платежи

План и решения: `docs/WESTWALLET_INTEGRATION_PLAN.md`. Режим задаёт `WESTWALLET_MODE`: `off`, `mock` (фейковые адреса и транзакции в памяти процесса; по умолчанию в dev) или `live`. В production по умолчанию `off`, а `mock` там не включается никогда.

| Файл | Зона ответственности |
|---|---|
| `lib/payments/westwallet/config.ts` | Чистый разбор env в `WestWalletConfig`: режим, ключи, прокси, секреты IPN (через запятую для ротации), белый список IP, размеры пула, допуск суммы, переопределения тикеров. `buildIpnUrl()`. |
| `lib/payments/westwallet/signature.ts` | Подпись запросов, как в официальных SDK: `hex(HMAC-SHA256(private, timestamp + JSON))`, для пустых параметров только timestamp. |
| `lib/payments/westwallet/api.ts` | `LiveWestWalletClient`: `currencies_data`, `address/generate`, `wallet/transaction`, `wallet/transactions`. Таймаут, коды ошибок (`WestWalletApiError`), прокси через `undici` `ProxyAgent` (`WESTWALLET_PROXY_URL`). Числа из JSON сохраняются текстом, без float. Без `server-only`, чтобы им пользовался `scripts/westwallet-check.ts`. |
| `lib/payments/westwallet/mock.ts` | `MockWestWalletClient` и `simulateMockIncoming()`: правдоподобные фейковые адреса и транзакции в `globalThis` (id от текущего времени, чтобы не совпадать с записанными после перезапуска). |
| `lib/payments/westwallet/currencies.ts` | Таблица «монета:сеть → тикер WestWallet» (`USDT:TRC20 → USDTTRC`…), алиасы сетей. Дополняется без кода через `WESTWALLET_CURRENCY_MAP`. |
| `lib/payments/westwallet/min-deposit.ts` | Минимальный депозит WestWallet (`min_receive`, сверено 08.12.2026): `WESTWALLET_MIN_RECEIVE`, `westWalletMinDeposit()`, `applyMinDepositFloor()`, `minDepositViolation()`. Минимум крипто-валюты не бывает ниже него: `calculator-config.ts` (калькулятор и XML-фид) и `rate-service.ts` (лимиты заявки) поднимают его на лету, `updateCurrencySettings` не даёт сохранить меньше, `applyWestWalletMinDeposits` (кнопка «Применить минимумы WestWallet» в `/admin/calculator`) записывает минимумы в БД с аудитом. Серверная обёртка с `WESTWALLET_CURRENCY_MAP` — `minDepositFor()` в `client.ts`. `npm run westwallet:check` печатает расхождения таблицы с живым API. |
| `lib/payments/westwallet/ipn.ts` | Разбор IPN (form-urlencoded/JSON), IP отправителя, сравнение токена за постоянное время. |
| `lib/payments/westwallet/client.ts` | `server-only`: `getWestWalletConfig()`, `getWestWalletClient()` (live, mock или null), `activeDepositSource()` (`WESTWALLET` или `WESTWALLET_MOCK`), `tickerFor()`. |
| `lib/payments/westwallet/pool.ts` | Пул адресов: `getPoolNeeds()` (какие тикеры нужны активным крипто-валютам калькулятора), `getPoolStats()`, `topUpWestWalletPool()` (сначала каждый тикер до `WESTWALLET_POOL_MIN_FREE`, потом до `WESTWALLET_POOL_TARGET`, не больше 30 адресов за запуск, остановка на `too_much_addresses_per_day` и ошибках ключа), `ensureFreeWestWalletAddress()` (адрес по требованию перед созданием заявки, если пул пуст). `label` адреса = id строки `DepositAddress`. |
| `lib/payments/westwallet/sync.ts` | `processWestWalletIpn()` перечитывает транзакцию через API (телу IPN не доверяем), `syncRecentWestWalletTransactions()` листает входящие по 100 до известных подтверждённых, `checkRequestDepositsLazily()` проверяет адрес заявки не чаще раза в 30 с (атомарно по `lastCheckedAt`). |
| `lib/payments/westwallet/cron.ts` | `runWestWalletSync()`: сверка → `expireOverdueRequests()`; `runWestWalletPoolTopUp()`: пополнение пула (маршрут запускает его после ответа). |
| `lib/payments/deposit-matching.ts` | Чистая `decideDeposit()`: `PENDING`, `MATCHED` (+ подтвердить оплату), `UNDERPAID`, `OVERPAID`, `LATE`, `UNKNOWN_ADDRESS`, `INSPECTION`. Суммы в `Decimal`, допуск `WESTWALLET_AMOUNT_TOLERANCE_PERCENT` (по умолчанию 0.5%), транзакции заявки суммируются. |
| `lib/payments/deposit-transactions.ts` | `applyIncomingTransaction()`: единая идемпотентная точка учёта для IPN, сверки, ленивой проверки и имитации. Upsert по `(provider, externalId)`, advisory-лок по адресу, перевод `AWAITING_PAYMENT → PAYMENT_CHECK` через `updateMany` с условием по статусу, `writeAudit` с актором `system/westwallet`, уведомления только при смене результата. |
| `lib/payments/deposit-admin.ts`, `lib/payments/deposit-labels.ts` | Чтение транзакций для CRM; клиентобезопасные подписи и цвета. |
| `lib/payments/deposit-address.ts` | Провайдеры адресов: сначала `westwallet` (строки пула текущего источника по тикеру монеты), потом ручной пул (только `source = MANUAL`). `allocate()` получает `asset` (USDT) помимо сети. |
| `app/api/webhooks/westwallet/route.ts` | IPN: токен из query, IP из `WESTWALLET_IPN_ALLOWED_IPS` (по умолчанию `45.155.121.88`, `*` выключает проверку), перепроверка через API. 200 обработано, 400 транзакции нет в API, 401/403 чужой запрос, 500 ошибка WestWallet (повторят или подберёт сверка). |
| `app/api/cron/westwallet-sync/route.ts` + `vercel.json` | Сверка по расписанию, `Authorization: Bearer ${CRON_SECRET}`; без `CRON_SECRET` открыт только в dev. Тариф Vercel Hobby разрешает Cron не чаще раза в сутки (чаще — деплой падает), поэтому основной вызов делает **cron-job.org раз в 2 минуты**, а `vercel.json` запускает маршрут раз в сутки как запасной. Ответ 200 — сверка прошла, 502 `westwallet_unreachable` — нет связи с WestWallet (прокси, ключ, белый список IP): cron-job.org шлёт письмо о сбое. Пул пополняется после ответа (`after()`), у cron-job.org таймаут запроса 30 с. Настройка cron-job.org — `docs/WESTWALLET_INTEGRATION_PLAN.md` §7. На Vercel Pro можно вернуть в `vercel.json` `*/2 * * * *` и отключить cron-job.org. |
| `app/(dashboard)/admin/(protected)/payments/page.tsx` | «Входящие платежи» (`/admin/payments`, все сотрудники): вкладки «Требует разбора» и «Все», кнопка «Разобрано» с заметкой. Счётчик в навбаре («Платежи»). |
| `components/admin/deposit-transactions-table.tsx` | Таблица транзакций (сумма, статус сети, подтверждения, адрес и hash, результат, разбор). |
| `components/admin/request-payment-panel.tsx` | Блок «Входящие транзакции» в карточке заявки: «Проверить сейчас», в mock-режиме имитация платежа (pending → подтвердить, сразу completed, inspection). |
| `components/admin/westwallet-pool-panel.tsx` | Блок WestWallet в `/admin/deposit-addresses`: режим, предупреждения конфига, свободные адреса по тикерам, «Сверить платежи», «Догенерировать адреса»; в live сверка тикеров с `currencies_data`. |
| `actions/admin/westwallet.ts` | `topUpWestWalletPoolAction`, `syncWestWalletNowAction` (FOUNDER), `checkRequestPaymentAction`, `reviewDepositTransactionAction`, `simulateWestWalletPaymentAction` (STAFF; имитация только при `mode = mock` и не в production). |
| `lib/validation/westwallet.ts` | Zod-схемы этих действий. |
| `scripts/westwallet-check.ts` | `npm run westwallet:check` (+ `-- transactions`, `-- tx <id>`, `-- generate <TICKER>`): живой API dev-ключом без БД, чтобы сверить форматы ответов перед `live`; без аргументов ещё сравнивает `min_receive` с `WESTWALLET_MIN_RECEIVE`. |
| `tests/unit/westwallet.test.ts` | Подпись (эталон посчитан Python `hmac`), live-клиент на подменённом fetch, конфиг, тикеры, IPN, все сценарии сопоставления, mock. |

Правила, которые легко сломать:
- Внутри транзакции создания заявки HTTP нельзя: адреса берутся только из пула. Генерация идёт заранее (cron, кнопка, `after()` в `POST /api/exchange-requests`) или до транзакции (`ensureFreeWestWalletAddress`).
- Заявка с платежом `PENDING` не просрочивается (`expireOverdueRequests` и `expireOne`), отмена клиентом при любой входящей транзакции закрыта.
- Платёж засчитывается вовремя, если транзакцию впервые увидели (`firstSeenAt`) до `expiresAt`. Поздние, недоплаты, переплаты, `inspection` и неизвестные адреса система не двигает: они попадают в `/admin/payments`.
- Mock-адреса (`WESTWALLET_MOCK`) в live не выдаются. Ключ сайта WestWallet без права вывода.

### 2.13. Помощь для менеджеров (`/admin/help`)

Документация для сотрудников внутри CRM: 15 статей по разделам админки со скриншотами. Ссылка на неё — иконка «?» в навбаре.

| Файл | Зона ответственности |
|---|---|
| `components/admin/help/meta.ts` | Оглавление: `HELP_GROUPS`, `HELP_ARTICLES` (slug, заголовок, описание, группа, иконка, `founderOnly`). Без серверных импортов: его читает и клиентское меню. |
| `components/admin/help/articles/*.tsx` + `articles/index.tsx` | Тексты статей (TSX), связка slug → компонент `HELP_CONTENT`. |
| `components/admin/help/ui.tsx` | Блоки статей: `ArticleBody` (оформление p/ul/h2/table), `Shot`, `Note`, `Ui` (название кнопки), `Status` (бейдж статуса в цветах CRM), `Steps`, `Table`, `HelpLink`. |
| `components/admin/help/shots.ts` + `screenshots/*.png` | Скриншоты статическим импортом (адрес с хэшем, `placeholder="blur"`). |
| `components/admin/help/help-sidebar.tsx` | Клиентское меню разделов с подсветкой текущей статьи. |
| `scripts/admin-help-screenshots.ts` | `npm run docs:screenshots [-- имя ...]`: Chrome/Edge через `playwright-core` логинится учредителем (`ADMIN_HELP_EMAIL/PASSWORD` или `SEED_FOUNDER_*`), снимает 24 кадра и заменяет email на нейтральные. Нужен запущенный `npm run dev` и тестовая база. Заявки для кадров подбираются по статусу (`REQUEST_PICKS`). |

Новая статья: файл в `articles/`, строка в `HELP_ARTICLES` и `HELP_CONTENT`. Новый кадр: шаг в `SHOTS` скрипта и импорт в `shots.ts`.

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
   - Опиши раздел в помощи (§2.13): статья в `components/admin/help/articles/` и кадр через `npm run docs:screenshots`.

4. **Если меняется поведение или тексты кнопок в админке:** поправь соответствующую статью помощи (§2.13) и пересними затронутые кадры `npm run docs:screenshots -- <имя кадра>`.

3. **Если нужно изменить логику расчёта сумм или комиссий:**
   - Меняй чистую функцию в `lib/rates/fee-calculator.ts`.
   - Проверяй, что изменения синхронно отражаются в `components/Rates/Calculator.tsx` и `lib/rates/rate-service.ts`.
   - Дополняй тесты в `tests/unit/fee-calculator.test.ts` и прогоняй `npm run test:unit`.
