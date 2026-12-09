# Этап 4: интеграция WestWallet (план реализации)

Дата решения: 29.11.2026. Документ — входные данные для реализации.

> **Статус (29.11.2026): реализовано**, кроме AMLBot/GetBlock (позже). Карта файлов: `docs/ADMIN_CRM_FILES.md` §2.12. Отличия от плана:
> - 09.12.2026: остаёмся на Vercel Hobby. Частую сверку вызывает cron-job.org, `vercel.json` — раз в сутки (запасной), см. §7.
> - Расписание описано в `vercel.json` как `crons` (Cron Jobs), а не `schedules`: для path-target у Schedules в документации Vercel не описана передача `CRON_SECRET`, а у Cron Jobs заголовок `Authorization: Bearer ${CRON_SECRET}` задокументирован. Vercel обещает перенести Cron Jobs в Schedules сам; при ручной миграции проверить авторизацию.
> - Подпись сверена с официальными SDK (`westwallet-js-api/lib/client.js`, `westwallet-python-api/westwallet_api/client.py`): `hex(HMAC-SHA256(private, timestamp + JSON))`, пустые параметры → только timestamp. Формат ответов `currencies_data` и `wallet/transactions` в SDK не описан: разбор защитный (массив или `result`), до `live` прогнать `npm run westwallet:check` dev-ключом.
> - Тикеры (`USDTTRC`, `USDTERC`, `USDTBEP`, `USDTTON`, `USDTSOL`…) взяты из плана и не подтверждены API: `westwallet:check` и блок WestWallet в `/admin/deposit-addresses` показывают, какие реально принимаются; расхождения правятся `WESTWALLET_CURRENCY_MAP` без кода.
> - Без `WESTWALLET_MODE` в production интеграция выключена (`off`), а не `mock`: фейковый адрес у реального клиента — потерянные деньги. Перед правками читать `CLAUDE.md` и `docs/ADMIN_CRM_FILES.md` (§2.11 «Флоу заявки и оплата»).

## 1. Что решили

| Вопрос | Решение | Почему |
|---|---|---|
| Процессинг | **WestWallet** | 0% комиссии на входящие, API генерации адресов, IPN, есть обмен и XML-курсы. Альтернативы (Heleket/Cryptomus ~0.4%+, NOWPayments 0.5–1%) берут % с оборота. Свой xpub-кошелёк — позже, через тот же `DepositAddressProvider`. |
| Хостинг сайта | **Vercel Hobby** (решение 09.12.2026; изначально планировался Pro) | Pro ($20/мес) нужен был ради частого Cron. Сверку вызывает cron-job.org, поэтому Pro не обязателен. Формально Hobby — для некоммерческих проектов: при росте перейти на Pro. |
| Запуск по расписанию | **cron-job.org раз в 2 минуты** + запасной Vercel Cron раз в сутки (`vercel.json`) | На Hobby Vercel Cron чаще раза в сутки валит деплой. Сверка — страховка: основной путь — IPN, плюс ленивая проверка со страницы заявки. Настройка — §7. |
| Белый список IP у ключа WestWallet | Обязателен (пустым не сохраняется) → **свой VPS-прокси** (сейчас Vultr, Амстердам, IP `209.250.242.93`, tinyproxy с паролем и фильтром на `api.westwallet.io`) | Vercel Static IPs = $100/мес/проект + трафик. Исходящие запросы к WestWallet идут через HTTP(S)-прокси на VPS; его IP в белом списке. |
| Ключи WestWallet | Ключ сайта: только «генерировать адреса» + «проверять статус транзакции», белый список = IP VPS. Ключ разработки: те же права, белый список = домашний IP. Ключа с правом «отправлять средства» на сайте нет, выводы — вручную в кабинете. | Утечка ключа сайта не даёт вывести деньги. |
| Безопасность | Ключ со скриншота от 25.11.2026 скомпрометирован (засвечен в чате) — **удалить и пересоздать**. | |

Покупка Vercel Pro, VPS и создание боевых ключей — позже (за заказчиком). Код пишем сейчас, с mock-режимом и dev-ключом.

## 2. Факты о WestWallet API (из официальной документации westwallet.io/api_docs)

- Базовый URL: `https://api.westwallet.io`.
- Авторизация: заголовки `X-API-KEY` (публичный ключ), `X-ACCESS-TIMESTAMP` (unix timestamp, секунды), `X-ACCESS-SIGN` — HMAC-SHA256 приватным ключом от строки «timestamp + JSON тела запроса» (для GET — JSON query-параметров). **Точный формат строки (сериализация JSON, пустое тело, hex) сверить с официальной библиотекой** `github.com/WestWallet/westwallet-js-api` / python-api, отправлять ровно ту строку, что подписана.
- Методы, которые нужны:
  - `GET /wallet/currencies_data` — валюты, тикеры (`USDTTRC` и т.п.), `min_receive`, `require_dest_tag`, `receive_active`.
  - `POST /address/generate` — `currency` (обяз.), `ipn_url`, `label` (≤30 символов) → `address`, `dest_tag`, `label`.
  - `POST /wallet/transaction` — по `id` или `label` → `type`, `amount`, `address`, `dest_tag`, `label`, `currency`, `status`, `blockchain_confirmations`, `blockchain_hash`, `fee`.
  - `POST /wallet/transactions` — история: `currency`, `limit` (≤100), `offset`, `type` (`receive`), `order`, `status`, `start_date`/`end_date` (формат `01.01.2025`).
- Статусы транзакций: `pending`, `completed`, `sending`, `network_error`, `inspection` (входящая задержана на проверку WestWallet, на баланс не зачислена).
- IPN (входящие): POST на `ipn_url`, `Content-Type: application/x-www-form-urlencoded`, поля `id, amount, address, dest_tag, label, currency, status (pending|completed), blockchain_confirmations, fee, blockchain_hash`. **Подписи нет.** Шлют только с IP `45.155.121.88`. WestWallet сам рекомендует перепроверять через `POST /wallet/transaction`. Про повторы IPN в документации ничего нет.
- Подтверждения задаёт WestWallet (API): USDT TRC-20 — 19, BEP-20 — 10, ERC-20 — 5, TON — 1, BTC — 1, ETH — 5, LTC — 1. Ориентироваться на `status = completed`, не на число.
- Минимальные депозиты: USDT TRC-20 — 10, BEP-20/TON/Solana — 1, ERC-20 — 5. Ниже минимума — уточнить у поддержки, что происходит.
- Комиссия на входящие 0; на вывод фикс (USDT TRC-20 2.5, BEP-20/TON/SOL 0.9, ERC-20 1.5) + через API min 0.05%.
- Ошибки в поле `error` (`!= "ok"`), важные: `wrong_hmac`, `ip_not_allowed`, `not_allowed_by_api_key`, `account_blocked`, `too_much_addresses_per_day`, `currency_not_active`, `deposit_not_allowed`, `not_found`, `wrong_ipn_url`. HTTP 429 — rate limit.
- Тестовой песочницы в документации нет.

## 3. Текущее состояние кода (на что опираться)

- `lib/payments/deposit-address.ts` — интерфейс `DepositAddressProvider`, `poolProvider` (пул `DepositAddress`, `FOR UPDATE SKIP LOCKED`, одноразовые `lockedByRequestId` и общие `isReusable`). `allocate()` вызывается **внутри транзакции создания заявки** → там нельзя делать HTTP.
- Модель `DepositAddress` (`prisma/schema.prisma`), админка `/admin/deposit-addresses` (`components/admin/deposit-addresses-management.tsx`, `actions/admin/deposit-addresses.ts`).
- Заявка: поля `depositAddress/depositNetwork/depositMemo/clientTxHash/clientPaidAt/paymentConfirmedAt`.
- `lib/requests/order-service.ts`: `expireOverdueRequests` (ленивая просрочка), `getOrderByToken`, `markOrderPaid`, `cancelOrder`. `lib/requests/order-flow.ts`: статусы, `chainOf()`, `chainNeedsMemo()`, TTL 2 часа.
- `lib/domain/policy.ts`: `AWAITING_PAYMENT → PAYMENT_CHECK | IN_PROGRESS | REJECTED | CANCELLED | EXPIRED`, `PAYMENT_CHECK → IN_PROGRESS | REJECTED`.
- Страница клиента: `app/[locale]/(pages)/order/[token]/page.tsx`, `components/Order/*`, `actions/order/order.ts`. (В исходном ТЗ был путь `/exchange/[id]` — неверно, у нас `/order/<publicToken>`.)
- `lib/config/env.ts` — опциональные env, интеграции без env работают как mock.

## 4. Архитектура

```
Создание заявки ── allocate() из пула (БД, без HTTP) ── адрес WestWallet уже лежит в пуле
                                                                    ▲
Schedule (1–2 мин) /api/cron/westwallet-sync ──┬─ пополнить пул (generate через прокси)
                                               ├─ сверить входящие (/wallet/transactions)
                                               └─ expireOverdueRequests()
WestWallet IPN ─► /api/webhooks/westwallet ─► перепроверка /wallet/transaction ─► applyIncomingTransaction()
Страница /order/<token> (опрос статуса) ─► ленивая проверка транзакций своей заявки ─► applyIncomingTransaction()
Vercel ──(исходящие к WestWallet)──► HTTP-прокси на Hetzner VPS (статический IP) ──► api.westwallet.io
```

### 4.1 Клиент WestWallet — `lib/payments/westwallet/`
- `client.ts` (`import "server-only"`): подпись HMAC, таймаут (~8 с), разбор `error`, типизированные методы `getCurrenciesData`, `generateAddress`, `getTransaction({id|label})`, `listTransactions(...)`. Суммы из ответа — строкой → `Prisma.Decimal`, не float.
- Прокси: если задан `WESTWALLET_PROXY_URL` (`http://user:pass@ip:port`), запросы идут через `undici` `ProxyAgent` (`dispatcher`). Без него — напрямую (локальная разработка с домашним IP).
- Режим `WESTWALLET_MODE=mock|live` (по умолчанию `mock`, как AML): mock генерирует фейковые адреса и хранит фейковые транзакции, чтобы весь флоу работал без ключей.
- Маппинг наших сетей (`chainOf()`: TRC20, BEP20, …) ↔ тикеров WestWallet (`USDTTRC`, …) — явная таблица в коде, сверить с `currencies_data`.

### 4.2 Пул адресов WestWallet
- Адреса генерируются **заранее** задачей по расписанию (и кнопкой в `/admin/deposit-addresses`), а не при создании заявки: нет HTTP в транзакции, спам заявками не исчерпает `too_much_addresses_per_day`, при сбое WestWallet есть запас.
- Порог: `WESTWALLET_POOL_MIN_FREE` (например 10) свободных одноразовых адресов на сеть; ниже — догенерировать до `WESTWALLET_POOL_TARGET`.
- `label` = id строки `DepositAddress` (cuid, 25 символов ≤ 30). `ipn_url` = `${SITE_URL}/api/webhooks/westwallet?token=${WESTWALLET_IPN_SECRET}`.
- В `DepositAddress` добавить `provider` (`manual` | `westwallet`) и `externalLabel`; memo = `dest_tag`. Ручные адреса продолжают работать.
- Адрес одноразовый: после заявки в пул не возвращается (как сейчас).

### 4.3 Учёт входящих транзакций
- Новая модель, например `DepositTransaction`: `provider`, `externalId` (unique вместе с provider), `requestId?`, `depositAddressId?`, `address`, `memo`, `currency`, `amount Decimal`, `status`, `confirmations`, `txHash`, `raw Json`, `matchResult` (enum: `MATCHED`, `UNDERPAID`, `OVERPAID`, `LATE`, `UNKNOWN_ADDRESS`, `INSPECTION`), даты. Миграция Prisma.
- Одна функция `applyIncomingTransaction(tx)` в `lib/payments/` — общая для вебхука, расписания и ленивой проверки; идемпотентна (upsert по `externalId`, повторная обработка ничего не ломает).
- Правила сопоставления:
  - адрес → `DepositAddress.lockedByRequestId` → заявка;
  - `pending` → сохранить, на странице клиента показать «платёж обнаружен, ждём подтверждений», статус заявки не менять;
  - `completed` + сумма в пределах допуска + заявка `AWAITING_PAYMENT` → `PAYMENT_CHECK`, `paymentConfirmedAt`, `clientTxHash` = hash; дальше AML и менеджер как сейчас (в `IN_PROGRESS` автоматически не переводить);
  - недоплата/переплата, несколько транзакций (суммировать), оплата после `EXPIRED`/`CANCELLED`, неизвестный адрес, `inspection` → **не двигать автоматически**, пометить и уведомить менеджера (Telegram/email через `lib/notifications`), показать в CRM;
  - допуск суммы — настройка (например ±0.5% или фикс), сравнение в `Decimal`.
- Переходы статусов только через матрицу `lib/domain/policy.ts`; `writeAudit(...)` с актором «system/westwallet».

### 4.4 Вебхук — `app/api/webhooks/westwallet/route.ts`
1. Проверить `token` в query (сравнение за постоянное время) и IP отправителя (`x-forwarded-for`, первый адрес; список `WESTWALLET_IPN_ALLOWED_IPS`, по умолчанию `45.155.121.88`).
2. Разобрать `application/x-www-form-urlencoded`.
3. Не доверять телу: `getTransaction({ id })` через клиент → сверить address/currency.
4. `applyIncomingTransaction`, ответ 200. На ошибку WestWallet API — 500 (пусть повторят; если не повторят — подберёт расписание).

### 4.5 Сверка по расписанию — `app/api/cron/westwallet-sync/route.ts`
- Защита: `Authorization: Bearer ${CRON_SECRET}`.
- Шаги: `listTransactions({ type: "receive", order: "desc", limit: 100 })` с пагинацией до уже известных/старше N часов → `applyIncomingTransaction`; `expireOverdueRequests()`; пополнение пула.
- Повторный или пропущенный запуск безопасен.
- `vercel.json`: статическое расписание Schedules с path-target (синтаксис взять из docs vercel.com/docs/schedules → Configuration; мигрировать с `crons` не нужно, начинаем сразу со Schedules). Локально — вызывать маршрут вручную / `vercel dev`.
- Перед реализацией проверить в документации Next.js 16 (`node_modules/next/dist/docs/`) Route Handlers и максимальную длительность функции.

### 4.6 Ленивая проверка
- При опросе статуса на `/order/<token>` (и при открытии заявки в CRM), если заявка `AWAITING_PAYMENT` и прошло >30 с с прошлой проверки — `getTransaction({ label })` / поиск по адресу → `applyIncomingTransaction`. Троттлинг, чтобы не упереться в 429.
- Важно: при просрочке (`expireOverdueRequests`) сначала проверить, не пришла ли оплата.

### 4.7 CRM и клиент
- Детальная заявки: блок «Входящие транзакции» (сумма, статус, подтверждения, hash, результат сопоставления).
- `/admin/deposit-addresses`: колонка провайдера, кнопка «Догенерировать адреса WestWallet», счётчик свободных по сетям.
- Список/фильтр «Требует разбора» (недоплата, поздняя оплата, inspection).
- Клиентская страница: состояние «платёж обнаружен». Новые строки — во все три `messages/{uk,ru,en}.json`.
- Обновить `docs/ADMIN_CRM_FILES.md`.

### 4.8 Переменные окружения (`lib/config/env.ts`, `.env.example`)
```
WESTWALLET_MODE=mock            # mock | live
WESTWALLET_PUBLIC_KEY=
WESTWALLET_PRIVATE_KEY=         # никогда не NEXT_PUBLIC_
WESTWALLET_PROXY_URL=           # http://user:pass@VPS_IP:PORT; пусто = напрямую
WESTWALLET_IPN_SECRET=          # случайная строка для ipn_url
WESTWALLET_IPN_ALLOWED_IPS=45.155.121.88
WESTWALLET_POOL_MIN_FREE=10
WESTWALLET_POOL_TARGET=20
CRON_SECRET=
SITE_URL=                       # для ipn_url (если уже есть аналог в lib/seo.ts — переиспользовать)
```

### 4.9 Тесты (`tests/unit/*.test.ts`, node:test)
- Подпись: фиксированные timestamp/тело/ключ → ожидаемый hex (эталон посчитать официальной библиотекой).
- Разбор IPN (form-urlencoded), проверка IP/токена.
- `applyIncomingTransaction`: matched, недоплата, переплата, две транзакции, поздняя оплата, повтор той же транзакции, inspection, неизвестный адрес.
- Маппинг сетей ↔ тикеров.

## 5. Можно ли начинать сейчас без покупок — да

- **Mock-режим** (`WESTWALLET_MODE=mock`): весь флоу (пул, заявка, вебхук, сверка, CRM) работает на фейковых данных. Для имитации оплаты — dev-скрипт или кнопка «Симулировать платёж» в CRM (только `NODE_ENV !== "production"`), который шлёт фейковый IPN на локальный вебхук.
- **Реальный API локально**: создать dev-ключ (права: генерировать адреса + статус транзакции, белый список = домашний IP), `WESTWALLET_MODE=live`, `WESTWALLET_PROXY_URL` пусто. Генерация адресов бесплатна.
- **Реальный IPN локально**: туннель (cloudflared/ngrok) на `localhost:3000`, его URL в `ipn_url`. Проверку IP на время локального теста можно ослабить через env.
- **Реальный платёж**: песочницы нет, тестировать мелкой суммой в дешёвой сети (USDT BEP-20 или TON, минимум 1 USDT).
- Переход в прод = только env: боевые ключи, `WESTWALLET_PROXY_URL` на VPS, `CRON_SECRET`, `SITE_URL`, включить расписание. Код не меняется.

## 6. Открытые вопросы к поддержке WestWallet

1. Можно ли несколько IP в белом списке (VPS + запасной)?
2. Повторяют ли IPN при ответе не 200, сколько раз и с каким интервалом?
3. Что с депозитом ниже `min_receive`?
4. Сколько длится `inspection`, приходит ли IPN после её завершения?
5. Лимит `too_much_addresses_per_day` — точное число?
6. Есть ли тестовый режим / песочница?

## 7. Чеклист запуска

Локальный live-тест пройден 08.12.2026: IPN доставляется с `45.155.121.88`, pending → completed → `PAYMENT_CHECK` (заявка #1022, 3 USDT BEP-20), ленивая проверка — заявка #1020.

1. Удалить засвеченный ключ WestWallet; создать ключ сайта и dev-ключ с минимальными правами.
2. VPS-прокси: сделан (Vultr, Ubuntu 26.04 LTS, вход по SSH-ключу, `ufw`: SSH + 31288, tinyproxy с `BasicAuth`, `ConnectPort 443`, фильтр `^api\.westwallet\.io$`, разрешение в AppArmor `/etc/apparmor.d/local/tinyproxy`). Пароль прокси засвечивался в чате — сменить перед продом.
3. IP VPS → белый список ключа сайта.
4. Прод-пул: отдельная база Neon для прода **или** выключить в `/admin/deposit-addresses` все адреса, сгенерированные при разработке (в них зашит IPN на туннель).
5. Env в Vercel (Production): `WESTWALLET_MODE=live`, ключи, `WESTWALLET_PROXY_URL`, **новый** `WESTWALLET_IPN_SECRET`, `SITE_URL=https://lama-cash.com`, `CRON_SECRET` (≥ 32 символов). `DEV_ALLOWED_ORIGINS` в проде не нужен.
6. Деплой; пополнить пул в `/admin/deposit-addresses`.
7. cron-job.org (бесплатно, регистрация по email) → Create cronjob:
   - URL: `https://lama-cash.com/api/cron/westwallet-sync`;
   - Schedule: every 2 minutes;
   - Advanced → Request method `GET`; Headers: `Authorization` = `Bearer <CRON_SECRET>`; Timeout — максимальный;
   - Notifications: on failure (после 1–3 неудач) и on success after failure. 502 = нет связи с WestWallet (прокси, ключ, белый список), 401 = неверный `CRON_SECRET`.
   - Проверить кнопкой Test run: ответ 200 с JSON `sync`.
8. Тестовый платёж 3 USDT BEP-20 на проде.

Если перейти на Vercel Pro: в `vercel.json` поставить `*/2 * * * *` и отключить задачу в cron-job.org (двойной запуск безопасен, но лишний).
