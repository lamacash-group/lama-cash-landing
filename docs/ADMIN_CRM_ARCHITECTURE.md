# Lama Cash — архитектура CRM заявок и доработка `/rates`

**Статус:** аудит, Gap-анализ и проектирование; рабочие фичи на этом этапе не реализуются.

**Дата аудита:** 19 ноября 2026 г.  
**Ветка:** `feature/new-blocks`

## 1. Краткий вывод

Текущая CRM-заготовка — UI prototype без постоянного хранения и реального workflow. `/rates` сейчас только рассчитывает сумму в браузере и открывает Telegram; заявка в систему не сохраняется. Для реализации ТЗ предлагается оставить единый Next.js 16 App Router монолит и добавить серверный operational-контур:

- PostgreSQL + Prisma;
- Auth.js/NextAuth v5, уже установленный в проекте, с DB-backed пользователями и индивидуальными паролями;
- Zod для server-side валидации;
- `AmlService` adapter с mock-провайдером до подключения внешнего AML API;
- Telegram Bot API как основной канал уведомлений, SMTP email как fallback/дублирующий канал;
- Route Handlers для public submit и внешне вызываемых endpoint’ов, Server Actions для внутренних CRM-мутаций.

Сумма, направление и курс из браузера не являются доверенными. При submit сервер повторно валидирует вход, получает курс и сохраняет snapshot курса на момент заявки.

---

## 2. Текущее состояние и доказательства аудита

### 2.1 Ветка, структура и маршрутизация

Проверено:

- текущая ветка: `feature/new-blocks`;
- есть незакоммиченные файлы заготовки CRM: `app/(dashboard)`, `app/api`, `auth.ts`, `components/admin`, `lib/auth`, `lib/requests.ts`, `lib/notifications.ts`;
- фактический проект использует **корневой `app/`**, `src/` отсутствует;
- публичная часть расположена в `app/[locale]/`;
- фактическая админка расположена в `app/(dashboard)/admin/`, а не в указанном в `PROJECT_CONTEXT.md` пути `src/app/(dashboard)/admin/`;
- `tsconfig.json`: alias `@/*` указывает на `./*`;
- `next.config.ts` подключает `next-intl/plugin` через `./request.ts`;
- `proxy.ts` — реальный Next.js 16 proxy-файл, использующий `next-intl/middleware`.

`PROJECT_CONTEXT.md` противоречит файловой системе: он одновременно описывает root без `src/` и указывает админку под `src/app`. В архитектуре следует считать источником истины фактическую структуру root `app/` и обновить описание при реализации.

Production build подтвердил маршруты:

```text
/[locale]                         public pages
/[locale]/rates                   public calculator
/admin                            protected CRM prototype
/admin/login                      login
/api/auth/[...nextauth]           Auth.js handlers
/studio/[[...tool]]               Sanity Studio
```

`proxy.ts` исключает `api`, `_next`, `_vercel`, `studio`, `admin` и файлы из locale matcher. Это сохраняет изоляцию i18n, но не заменяет server-side auth checks.

### 2.2 Next.js 16 conventions

Проверены локальные документы `node_modules/next/dist/docs/` для установленного Next.js 16.3.5:

- `params` в Page/Layout/Route Handler/`generateMetadata` — асинхронные, читаются через `await`;
- `cookies()` — асинхронный API;
- `proxy.ts` — актуальная convention, `middleware.ts` переименован/deprecated;
- изменять cookies можно в Server Function или Route Handler, не в обычном Server Component render.

Текущие страницы `/rates` уже принимают `params: Promise<{ locale: string }>` и ожидают их. Новые CRM routes/actions должны следовать тому же контракту.

`app/(dashboard)/layout.tsx` имеет отдельный `<html>/<body>`, Rubik, тёмную тему и metadata `robots: noindex, nofollow`. `app/(dashboard)/admin/login/page.tsx` также имеет noindex. Это правильная граница: CRM не следует помещать под `[locale]`, public `Provider`, Footer или public SEO schema.

Особенность: `app/_layout.tsx` не является convention-файлом Next.js и не заменяет `app/layout.tsx`. Реальные layouts для публичной и dashboard-веток работают независимо; при реализации не следует полагаться на `_layout.tsx`.

### 2.3 package.json и зависимости

| Область | Текущее состояние |
|---|---|
| Next / React / TypeScript | Next `^16.3.5`, React `^19.3.0`, TypeScript `^5` |
| Tailwind / shadcn / Radix / lucide | Установлены |
| `next-intl` | Установлен, `^4.13.0` |
| Sanity | Установлен, используется для CMS/блога |
| Auth | `next-auth ^5.0.0-beta.32` уже установлен |
| DB | Не обнаружена |
| ORM | Prisma/Drizzle/TypeORM не обнаружены |
| Zod | Не является прямой dependency; наличие транзитивных копий в `node_modules` не считается контрактом |
| Email | Прямого email клиента нет; `nodemailer` встречается как optional peer зависимости Auth.js, но приложением не импортируется |
| Telegram notifications | Bot SDK/API для уведомлений не подключён |
| Toast | `sonner` установлен |

Минимальные новые прямые зависимости при выбранной архитектуре:

```text
prisma
@prisma/client
zod
argon2                  # или bcryptjs как более простой fallback
nodemailer              # только при включении SMTP
@types/nodemailer       # если потребуется выбранной версии
```

Telegram API можно вызывать обычным server-side `fetch`.

### 2.4 Auth и заготовка админки

#### Уже готово

- `auth.ts` экспортирует Auth.js `handlers`, `auth`, `signIn`, `signOut`;
- Credentials Provider принимает email/password;
- Google Provider подключается условно при наличии credentials;
- JWT session с `maxAge: 8 * 60 * 60` — TTL 8 часов уже заявлен;
- `app/api/auth/[...nextauth]/route.ts` подключает handlers;
- `/admin/login` имеет отдельную страницу, асинхронные `searchParams` уже обрабатываются правильно;
- protected layout вызывает `auth()` и redirect на login;
- `AdminNavbar` имеет кнопку выхода;
- есть тёмные shadcn-подобные Card/Badge/Dialog/Button/Input;
- есть таблица и detail modal заявок;
- dashboard noindex уже реализован.

#### Gap и дефекты

- `lib/auth/admin-whitelist.ts` хранит email в `ADMIN_WHITELIST`/fallback-константе, не в БД;
- для всех разрешённых email используется общий `ADMIN_PASSWORD`;
- при отсутствии production password есть небезопасный fallback `password`;
- роль возвращается как `admin`, а ТЗ требует `MANAGER`/`FOUNDER`;
- нет индивидуальных users, `isActive`, block/deactivate, password hash, team management;
- whitelist callback не проверяет DB status, session revocation и роль по БД;
- нет API/Server Actions заявок;
- `lib/requests.ts` содержит только mock interface/array и artificial delay;
- в mock нет createdAt, contacts, wallet, comment, rate snapshot, AML history, assigned manager, attention reasons, rejection reason или founder override;
- статусы и направления mock-модели — английские prototype значения, не доменные enum’ы ТЗ;
- таблица не может сортировать по времени, потому что времени нет;
- risk threshold жёстко задан как `50`, yellow zone отсутствует;
- `RequestDetailModal` только показывает toast и вызывает Telegram stub, данные в БД не меняются;
- reject reason не обязательна: кнопка принимает пустую строку;
- AML re-check кнопка не подключена;
- high-risk completion заблокирован без исключения даже для founder; override отсутствует;
- нет audit log, concurrency protection для claim и real notifications.

### 2.5 `/rates`: фактический flow

```text
app/[locale]/(pages)/rates/page.tsx
  -> components/Rates/RatesHero.tsx
     -> components/Rates/Calculator.tsx (use client)
        -> CurrencySelector / LocationSelector
        -> action/getRates.ts
```

Текущее поведение:

- сумма, валюты и location находятся в `useState` Client Component;
- валюты/города берутся из `lib/data/calculator-mocks.ts`;
- fallback rates находятся в `Calculator.tsx`;
- `getExchangeRates()` получает CoinGecko crypto rates и `open.er-api.com` fiat rates с revalidate 600 секунд;
- расчёт суммы выполняется в браузере;
- нет `telegram`, `phone`, `email`, wallet или comment;
- нет Zod/client-server validation;
- submit не сохраняет заявку: создаётся строка и открывается `https://t.me/lama_cash_manager?text=...`;
- в Telegram уходят только сумма, результат, направление и город;
- курс не фиксируется и сервером не пересчитывается.

SEO `/rates` содержит `generateMetadata`, canonical и hreflang. При реализации нельзя ломать этот контракт. Новые поля следует добавить компактным блоком contacts внутри существующей светлой карточки, не меняя public hero и public layout.

`../actions/calculator/getRates.ts` использует env `NEXT_PUBLIC_COINCKO`; вероятна опечатка в названии `COINCKO`, а ключ с `NEXT_PUBLIC_` потенциально раскрывается клиенту. Rate credentials следует перенести в server-only env при первой backend-реализации.

### 2.6 AML, Telegram и email

**AML:** найден только marketing content в `messages/*.json`, `config/exchange-directions.ts` и public about page. Реального провайдера, API key, persistence и check history нет. `riskScore` и `Re-check AML` — mock UI.

**Telegram:** public links используют `@lama_cash_manager`. `components/LamaCashMedia/index.tsx` делает запрос Bot API для счётчика подписчиков через `NEXT_PUBLIC_TELEGRAM_BOT_TAKEN` (имя также выглядит как опечатка). `lib/notifications.ts` содержит только console stub и не отправляет уведомления менеджерам. `/rates` открывает пользовательский Telegram-клиент, но это не server-to-manager alert.

**Email:** email встречается в contact/login UI, но SMTP/email sending отсутствует.

### 2.7 Проверка качества

- `npm run build` — успешно на Next.js 16.3.5/Turbopack;
- `npm run lint` — ошибок нет, есть два существующих warning’а: unused `AvatarFallback` в `components/Reviews/index.tsx` и no-unused-expression в `components/Tooltip/index.tsx`.

---

## 3. Gap-анализ по ТЗ

| Требование | Что есть | Что нужно сделать |
|---|---|---|
| Telegram/phone/email на `/rates` | Нет | Добавить inputs в существующем стиле, Zod validation |
| Сохранение заявки | Только `window.open` | Public POST/Server Action + PostgreSQL transaction |
| Сумма/direction/rate snapshot | Только client state | Server rate service и immutable snapshot |
| Wallet/comment | Нет | Добавить optional fields или подтвердить отдельный operational flow |
| Newest first | Mock array | `created_at DESC`, cursor pagination |
| Risk color | green/red, hardcoded 50 | system threshold и green/yellow/red policy |
| Status | English mock strings | DB enum + localized labels |
| Assigned manager | Нет | Atomic claim и `assigned_to_id` |
| Attention flag | Нет | reason codes: missing contacts, wallet, AML issue |
| Detail card | amount/direction/risk only | all contacts, fixed rate, wallet, AML history, comment |
| AML re-check | Dummy button | `AmlService`, `aml_checks`, provider/mock result |
| High-risk lock | hardcoded for all | manager blocked; founder audited override |
| Threshold | hardcoded 50 | FOUNDER-only `system_settings` mutation |
| Team | Нет | FOUNDER add/block/deactivate |
| Auth | whitelist + shared password | DB users, hashes, roles, active status, TTL |
| Notifications | log stub | Telegram Bot API; optional SMTP fallback |
| Audit | Нет | append-only audit logs |
| Public/admin isolation | route groups/noindex | сохранить root layouts, не пускать admin в i18n/SEO |

---

## 4. Рекомендуемый стек и архитектура

### 4.1 High-level схема

```mermaid
flowchart LR
  Rates["/rates Client"] --> PublicAPI["POST /api/exchange-requests"]
  PublicAPI --> Zod["Zod + anti-abuse"]
  Zod --> Rate["Server RateService"]
  Zod --> PG[("PostgreSQL")]
  Rate --> PG
  PG --> AML["AmlService adapter"]
  AML --> Checks[("aml_checks")]
  PG --> Notify["Notification dispatcher"]
  Notify --> Telegram["Telegram Bot API"]
  Notify --> Email["SMTP optional"]
  Notify --> Fallback[("DB/audit status")]
  Login["/admin/login"] --> Auth["Auth.js Credentials"]
  Auth --> Users[("users")]
  CRM["Admin Server Components/Actions"] --> Guard["requireStaff / requireRole"]
  Guard --> Auth
  CRM --> PG
  CRM --> Audit[("audit_logs")]
```

### 4.2 PostgreSQL + Prisma

**Решение:** PostgreSQL с Prisma.

Причины: заявки, users, settings, AML checks и audit logs имеют связи, транзакционные переходы, concurrency requirements и фильтрацию. PostgreSQL лучше подходит, чем JSON/встроенный mock или Sanity. Supabase можно выбрать как managed PostgreSQL, если инфраструктура уже существует; это не меняет доменную модель.

Drizzle остаётся допустимой альтернативой, но в текущем проекте ORM отсутствует, а Prisma проще явно внедрить как typed schema/migration layer.

### 4.3 Логическая схема БД

#### `users`

```text
id, email(unique lowercase), name, password_hash
role: MANAGER | FOUNDER
is_active, session_version, last_login_at
created_at, updated_at, blocked_at
```

#### `exchange_requests`

```text
id, created_at, updated_at
status: NEW | IN_PROGRESS | COMPLETED | REJECTED
give_amount, give_currency, get_amount, get_currency
location_country, location_city
rate_value, rate_snapshot(json), rate_captured_at
wallet_address, wallet_asset, wallet_network
telegram_username, phone, email, client_comment
aml_status, aml_risk_percent, aml_provider, aml_checked_at
assigned_to_id -> users.id
requires_attention, attention_reasons(json)
rejection_reason
founder_override_by_id, founder_override_at, founder_override_reason
```

Деньги хранятся в PostgreSQL `numeric`/Prisma `Decimal`, не в JS float. Индексы: `(status, created_at)`, `created_at`, `assigned_to_id`, при необходимости risk/attention.

#### `system_settings`

```text
key(PK), value_json, updated_by_id -> users.id, updated_at
```

Обязательный key: `risk_threshold_percent`, number 0..100. Initial value должна быть seed/config decision, а не незаметным fallback в UI.

#### `aml_checks`

```text
id, request_id, provider
status: CLEAR | REVIEW | HIGH_RISK | ERROR
risk_percent, wallet_address, asset, network
provider_reference, raw_result(redacted), error_code
checked_by_id, created_at
```

Каждый re-check создаёт history row; current AML summary дублируется в request для быстрого списка.

#### `audit_logs`

```text
id, actor_user_id(nullable), action
entity_type, entity_id, before_json, after_json, metadata_json
ip_hash, user_agent, created_at
```

Логировать login success/failure без пароля, logout, public request, claim, status changes, reject, AML check, override, threshold changes и user block/create.

### 4.4 Статусы и инварианты

- `NEW -> IN_PROGRESS` только atomic claim; первый менеджер получает заявку;
- `IN_PROGRESS -> COMPLETED` только при risk `<= threshold` либо действующем founder override;
- `NEW/IN_PROGRESS -> REJECTED` требует непустую причину;
- `COMPLETED`/`REJECTED` terminal по умолчанию;
- founder override — отдельное действие, с причиной и audit record;
- manager не может изменять threshold, делать override или управлять users;
- уволенный user soft-blocked (`is_active=false`) вместо physical delete, чтобы не ломать audit history.

`Требует внимания` рекомендуется хранить как boolean + reason codes: `MISSING_TELEGRAM`, `MISSING_PHONE`, `MISSING_EMAIL`, `MISSING_WALLET`, `AML_REVIEW`, `AML_UNAVAILABLE`, `INVALID_CONTEXT`. Initial policy: не указан ни один/недостаточное число контактов, отсутствует обязательный wallet для конкретного направления, AML review/high-risk/error/not checked.

### 4.5 Auth и RBAC

Сохранить Auth.js Credentials Provider, заменить whitelist/shared password на DB users:

1. normalize email;
2. найти active user в БД;
3. сравнить `argon2id`/bcrypt hash;
4. положить user id/role/session version в session;
5. TTL 8 часов, `httpOnly`, `secure` в production, `sameSite=lax`;
6. `requireStaff()` и `requireFounder()` вызывать в каждой server mutation;
7. при block проверять DB active status/session version, чтобы старый JWT не давал доступ.

Google OAuth не нужен для MVP: текущая условная интеграция не заменяет individual DB credentials. Его можно вернуть позже только с DB role mapping.

| Операция | MANAGER | FOUNDER |
|---|---:|---:|
| List/detail/claim/re-check | Да | Да |
| Complete normal-risk | Да | Да |
| Complete high-risk | Нет | Да, после override |
| Reject with reason | Да | Да |
| Read threshold | Да | Да |
| Change threshold | Нет | Да |
| Add/block/deactivate users | Нет | Да |
| Audit log | Рекомендуется нет | Да |

---

## 5. API-контракты и Server Actions

Это проектируемый контракт, не реализованный в рамках аудита.

Общий error shape:

```ts
type ApiError = {
  error: { code: string; message: string; fieldErrors?: Record<string, string[]> }
}
```

### 5.1 Public submit

`POST /api/exchange-requests` — public, но с Zod, rate limit, honeypot/Turnstile при необходимости, body limit и idempotency.

```json
{
  "giveAmount": "1000",
  "giveCurrency": "USDT",
  "getCurrency": "USD",
  "location": { "country": "Україна", "city": "Київ" },
  "walletAddress": "optional",
  "walletAsset": "USDT",
  "walletNetwork": "TRC20",
  "telegram": "@username",
  "phone": "+380...",
  "email": "client@example.com",
  "comment": "optional",
  "idempotencyKey": "opaque-value"
}
```

Server flow: Zod parse → normalize → server allowlist currency/location → fetch rate → compute amount/fee → attention reasons → DB request + audit transaction → mock/real AML policy → notification dispatch → public confirmation.

Success: `201 { requestId, status: "NEW", receivedAt }`. Errors: `VALIDATION_ERROR`, `RATE_UNAVAILABLE`, `DUPLICATE_SUBMIT`, `RATE_LIMITED`, `INTERNAL_ERROR`.

После успешного persistence можно открыть Telegram с request id; открытие Telegram не должно заменять сохранение.

### 5.2 Auth

Существующий `app/api/auth/[...nextauth]/route.ts` оставить. Login использует Auth.js Credentials, logout — `signOut({ callbackUrl: "/admin/login" })`. TTL и active DB check обязательны.

### 5.3 Protected reads

- `GET /api/admin/requests` — MANAGER/FOUNDER; query `status`, `attention`, opaque `cursor`, `limit`; default `created_at DESC, id DESC`.
- `GET /api/admin/requests/:id` — detail, contacts, wallet, snapshot rate, AML history, assigned manager, attention reasons и server-derived allowed actions.

Для Server Component допустим repository query `getRequestsPage()` напрямую через server-only service; Prisma нельзя импортировать в Client Component.

### 5.4 Request mutations

Рекомендуемые Server Actions в `actions/admin/requests.ts`:

- `claimRequest(id)` — atomic update only if `NEW` and unassigned; conflict `REQUEST_ALREADY_ASSIGNED`;
- `completeRequest(id)` — повторно читает threshold/risk/status в transaction; manager blocked on high risk;
- `rejectRequest(id, reason)` — Zod min/max, reason required;
- `overrideHighRiskRequest(id, reason)` — FOUNDER only, required reason, stores override and audit;
- не давать UI generic uncontrolled `setStatus`; использовать domain actions.

### 5.5 AML

- `POST /api/admin/requests/:id/aml-recheck` или Server Action `recheckAml(id)`;
- проверяется зафиксированный wallet заявки, не произвольный адрес из browser;
- response: request id, provider, status, risk percent, checkedAt;
- каждый вызов записывается в `aml_checks`, включая timeout/error.

### 5.6 Settings and users

- `GET /api/admin/settings/risk-threshold` — staff;
- `PUT /api/admin/settings/risk-threshold` — FOUNDER only, validate 0..100, transaction + audit;
- `GET /api/admin/users` — FOUNDER only;
- `POST /api/admin/users` — FOUNDER only, invite/initial password strategy;
- `PATCH /api/admin/users/:id/block` — FOUNDER only, `is_active=false`, increment session version, audit;
- вместо physical delete предпочтительно `POST .../deactivate`, чтобы сохранить историю.

### 5.7 `AmlService`

Server-only interface:

```ts
interface AmlService {
  checkWallet(input: {
    address: string;
    asset?: string;
    network?: string;
    requestId?: string;
  }): Promise<{
    provider: string;
    status: "CLEAR" | "REVIEW" | "HIGH_RISK" | "ERROR";
    riskPercent: number | null;
    providerReference?: string;
    rawResult?: unknown;
    errorCode?: string;
  }>;
}
```

`MockAmlService` должен возвращать deterministic fixtures (`CLEAR`, `REVIEW`, `HIGH_RISK`, `ERROR`) и явно указывать `provider: "mock"`. До реального провайдера UI должен показывать `Demo AML result`, а не юридическую гарантию.

`ProviderAmlService` позже добавляет timeout/retry, redacted raw result, vendor-to-internal status mapping и provider reference без изменения API workflow.

Предлагаемая risk policy при одном threshold:

```text
green:  risk <= threshold * 0.5
yellow: threshold * 0.5 < risk <= threshold
red:    risk > threshold
```

Yellow — warning, red — blocked for ordinary manager. Отдельный warning threshold требует решения заказчика.

---

## 6. Уведомления

### 6.1 Приоритет

Для MVP: Telegram Bot API primary, SMTP email fallback/duplicate. Telegram соответствует текущему операционному процессу и даёт мгновенный alert; email удобен как резерв.

После DB transaction dispatcher:

1. создаёт заявку и audit event;
2. формирует короткое сообщение с id, pair, amount, city, risk, attention и admin URL;
3. отправляет активным manager chat IDs;
4. при Telegram failure пытается SMTP;
5. при обоих failure сохраняет status/error в БД/audit, но не откатывает заявку.

В serverless MVP dispatch выполняется с коротким timeout. При реальной нагрузке вынести в managed queue/worker, не вводя очередь заранее.

Чувствительные контакты не включать в group alert без отдельной политики; detail открывается после auth.

### 6.2 Env

Уже найденные переменные, требующие ревизии:

```text
AUTH_SECRET / NEXTAUTH_SECRET
AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET       # optional legacy
ADMIN_WHITELIST / ADMIN_PASSWORD          # временный legacy, убрать после DB auth
NEXT_PUBLIC_COINCKO                       # current rate key, likely typo/public exposure
NEXT_PUBLIC_TELEGRAM_BOT_TAKEN            # social counter, likely typo
```

Новые:

```text
DATABASE_URL
CRM_SESSION_MAX_AGE_SECONDS=28800
TELEGRAM_BOT_TOKEN
TELEGRAM_MANAGER_CHAT_IDS
TELEGRAM_API_TIMEOUT_MS=5000
SMTP_HOST SMTP_PORT SMTP_USER SMTP_PASSWORD SMTP_FROM SMTP_SECURE
CRM_ALERT_EMAIL_TO
AML_PROVIDER=mock|provider
AML_API_BASE_URL AML_API_KEY AML_TIMEOUT_MS
RATE_PROVIDER COINGECKO_API_KEY
```

Bot token, AML key, SMTP password, DB URL и server rate credentials должны быть server-only; не использовать `NEXT_PUBLIC_` для секретов.

Telegram chat IDs нельзя надёжно вывести из email/username: нужен ручной onboarding/linking или explicit env config.

---

## 7. План работ Milestones 1–5

### Milestone 1 — DB, модели и validation

Создать:

```text
prisma/schema.prisma
prisma/migrations/<timestamp>_initial_crm/migration.sql
prisma/seed.ts
lib/db.ts
lib/config/env.ts
lib/domain/crm-types.ts
lib/domain/request-status.ts
lib/validation/exchange-request.ts
lib/validation/admin.ts
```

Изменить `package.json`/`package-lock.json`. Добавить PostgreSQL/Prisma/Zod/password hashing, seed первого FOUNDER, enums/indexes/Decimal и убрать production fallback password.

### Milestone 2 — Auth/RBAC и dashboard boundary

Создать:

```text
lib/auth/require-staff.ts
lib/auth/permissions.ts
lib/auth/password.ts
app/(dashboard)/admin/(protected)/loading.tsx
app/(dashboard)/admin/(protected)/error.tsx
```

Изменить:

```text
auth.ts
lib/auth/admin-whitelist.ts
types/next-auth.d.ts
app/(dashboard)/admin/(protected)/layout.tsx
app/(dashboard)/admin/login/page.tsx
app/(dashboard)/admin/login/login-form.tsx
components/admin/admin-navbar.tsx
```

DB-backed users, individual password hashes, role mapping, TTL, DB active check, logout, noindex. Public locale layout/provider не подключать.

### Milestone 3 — Public `/rates` submit

Создать:

```text
app/api/exchange-requests/route.ts
lib/rates/rate-service.ts
lib/requests/request-service.ts
lib/notifications/notification-dispatcher.ts
lib/notifications/telegram.ts
lib/notifications/email.ts       # если email в MVP
lib/anti-abuse/rate-limit.ts
```

Изменить:

```text
components/Rates/Calculator.tsx
components/Rates/RatesHero.tsx    # только при необходимости layout
action/getRates.ts
```

Добавить три поля, optional wallet/comment после подтверждения, success/error/loading states, POST persistence, server rate snapshot, notification. Сохранить metadata/canonical/hreflang.

### Milestone 4 — Requests workflow и AML

Создать:

```text
app/(dashboard)/admin/(protected)/requests/[id]/page.tsx
app/(dashboard)/admin/(protected)/requests/[id]/loading.tsx
components/admin/request-filters.tsx
components/admin/request-status-badge.tsx
components/admin/risk-badge.tsx
components/admin/request-actions.tsx
components/admin/reject-request-dialog.tsx
components/admin/aml-check-card.tsx
actions/admin/requests.ts
lib/domain/request-workflow.ts
lib/aml/aml-service.ts
lib/aml/mock-aml-service.ts
lib/aml/provider-aml-service.ts
lib/audit/audit-service.ts
```

Изменить `app/(dashboard)/admin/(protected)/page.tsx`, `components/admin/request-table.tsx`, `components/admin/request-detail-modal.tsx`, `lib/requests.ts` (убрать mock path), `lib/notifications.ts` (оставить только UI adapter или заменить). Реализовать newest first, pagination, detail, claim, required reject reason, threshold colors, mock re-check, server-side lock/override и audit.

### Milestone 5 — Team, settings и hardening

Создать:

```text
app/(dashboard)/admin/(protected)/settings/page.tsx
app/(dashboard)/admin/(protected)/team/page.tsx
components/admin/risk-threshold-form.tsx
components/admin/team-table.tsx
components/admin/create-manager-dialog.tsx
actions/admin/settings.ts
actions/admin/users.ts
app/api/admin/requests/route.ts
app/api/admin/requests/[id]/route.ts
app/api/admin/requests/[id]/aml-recheck/route.ts
app/api/admin/settings/risk-threshold/route.ts
```

При необходимости минимально изменить `proxy.ts`, `next.config.ts`, `app/sitemap.ts`, `app/robots.ts`, `messages/uk.json`, `messages/ru.json`, `messages/en.json`. Добавить FOUNDER-only threshold/team, observability, PII-safe logs, anti-spam, tests и deployment runbook.

### Release gates

- `npm run lint`, без новых ошибок и желательно с устранением текущих warnings;
- `npm run build`;
- unit tests для validation, transitions, risk policy, attention reasons;
- integration tests для public submit, duplicate submit, RBAC и atomic claim;
- E2E для login/logout, list/detail, re-check, reject, override и block user;
- проверка отсутствия секретов в client bundle, public admin data, sitemap exposure;
- mock AML fixtures для clear/yellow/high-risk/error.

---

## 8. Вопросы и блокеры перед кодом

Обязательные решения:

1. Подтверждаем PostgreSQL + Prisma или уже существует Supabase/другая DB инфраструктура?
2. Кто первый FOUNDER и как безопасно выполнить bootstrap credentials? Fallback `password` использовать нельзя.
3. Все три контакта обязательны или обязателен минимум один из Telegram/phone/email?
4. Добавляем wallet и comment на `/rates` в первом релизе или их получает менеджер позже?
5. Остаются ли CoinGecko/open.er-api authoritative rate source и текущие fee rules?
6. Каковы правила precision/rounding и срок действия rate snapshot?
7. Какой AML provider, какие chains/networks и есть ли sandbox/API key? Если пока нет, согласовать mock fixtures и UI disclaimer.
8. Подтверждается ли green/yellow/red формула через половину threshold или нужен отдельный warning threshold?
9. Обязательны ли reason и audit для founder override, и действует ли override только на одну заявку?
10. Есть ли Telegram bot token, group/channel и manager chat IDs? У бота должны быть права отправки.
11. Нужен ли email в MVP? Если да — SMTP provider, sender и recipients.
12. Срок хранения contacts, AML raw result и audit logs; нужна ли политика удаления/маскирования?
13. Остаётся `/admin` или нужен отдельный CRM subdomain?
14. Достаточен polling/revalidate или нужен real-time push?

Рекомендуемые defaults при необходимости начать быстро:

```text
PostgreSQL + Prisma
Auth.js Credentials + users in DB + TTL 8h + active check
Минимум один из telegram/phone/email; остальные optional
Wallet/comment optional на MVP
Telegram primary, SMTP fallback
Mock AML сейчас, provider adapter без смены workflow API
green <= threshold/2, yellow <= threshold, red > threshold
Founder override с обязательной причиной на одну заявку
Polling/revalidate вместо WebSocket
Soft-block вместо physical delete
```

---

## 9. Итог

Текущая заготовка покрывает визуальную оболочку, отдельный dashboard layout, login route и базовый Auth.js wiring, но не покрывает бизнес-систему заявок. Самые критичные отсутствующие части — persistence, DB-backed RBAC, server-side rate snapshot, AML adapter, enforced workflow, notifications, team management и audit trail.

Реализацию следует начинать с Milestone 1, не переписывая public i18n/SEO/layout. Фактический базовый путь для CRM — root `app/(dashboard)/admin/`; `src/app/...` в этом репозитории отсутствует. Все действия, влияющие на деньги, риск, статус, threshold и доступ, должны выполняться и проверяться на сервере.
