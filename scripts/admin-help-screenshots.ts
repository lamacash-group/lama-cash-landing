/**
 * Скриншоты для раздела «Помощь» админки (/admin/help).
 *
 *   npm run dev                     # в соседнем терминале, лучше без уведомлений в Telegram
 *   npm run docs:screenshots        # все кадры
 *   npm run docs:screenshots -- requests-list payments   # только перечисленные
 *
 * Логин: ADMIN_HELP_EMAIL / ADMIN_HELP_PASSWORD, иначе SEED_FOUNDER_EMAIL / SEED_FOUNDER_PASSWORD
 * из .env.local. Нужен учредитель: часть кадров из разделов только для FOUNDER.
 * Браузер: установленный Chrome или Edge (ADMIN_HELP_BROWSER — путь к другому).
 * Запускать на тестовой базе: адреса email на кадрах заменяются, остальные данные снимаются как есть.
 *
 * Скрипт только смотрит и кликает по вкладкам, данные не меняет. Заявки для кадров
 * подбираются по статусу (см. REQUEST_PICKS); если подходящей нет, кадр пропускается.
 */
import { existsSync, mkdirSync } from "node:fs";
import path from "node:path";
import { PrismaClient, type Prisma } from "@prisma/client";
import { chromium, type Locator, type Page } from "playwright-core";

const BASE_URL = (process.env.ADMIN_HELP_BASE_URL ?? "http://localhost:3000").replace(/\/$/, "");
const OUT_DIR = path.join(process.cwd(), "components/admin/help/screenshots");
const VIEWPORT = { width: 1360, height: 900 };
const PAD = 12;

const REQUEST_PICKS = {
  /** Крипта, клиент нажал «Я оплатил» и прислал TXID. */
  paymentCheck: { status: "PAYMENT_CHECK", giveCategory: "CRYPTO" },
  /** Оплата подтверждена, осталось выплатить. */
  inProgress: { status: "IN_PROGRESS" },
  /** Ручная заявка: наличные. */
  manual: { status: "NEW", giveCategory: "CASH" },
} satisfies Record<string, Prisma.ExchangeRequestWhereInput>;

type Ctx = { page: Page; requests: Partial<Record<keyof typeof REQUEST_PICKS, string>> };
type Shot = { name: string; run: (ctx: Ctx) => Promise<Locator | null> };

function findBrowser(): string {
  const candidates = [
    process.env.ADMIN_HELP_BROWSER,
    "C:/Program Files/Google/Chrome/Application/chrome.exe",
    "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe",
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].filter((value): value is string => Boolean(value));
  const found = candidates.find((candidate) => existsSync(candidate));
  if (!found) throw new Error("Не найден Chrome/Edge. Укажите путь в ADMIN_HELP_BROWSER.");
  return found;
}

async function open(page: Page, url: string) {
  await page.goto(`${BASE_URL}${url}`, { waitUntil: "networkidle" });
  await tidy(page);
}

/** Убирает индикатор Next dev и заменяет email на нейтральные (одинаковые адреса остаются одинаковыми). */
// Строкой, а не функцией: tsx добавляет в функции хелпер __name, которого нет в браузере.
const TIDY_SCRIPT = `(() => {
  document.querySelectorAll("nextjs-portal").forEach((node) => node.remove());
  // Липкая шапка при съёмке длинных кадров ложится поверх содержимого.
  document.querySelectorAll("header").forEach((node) => { node.style.position = "static"; });
  const map = new Map();
  const replace = (text) => text.replace(/[\\w.+-]+@[\\w-]+(\\.[\\w-]+)+/g, (email) => {
    if (!map.has(email)) map.set(email, map.size === 0 ? "founder@lama.cash" : "user" + map.size + "@example.com");
    return map.get(email);
  });
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    if (node.nodeValue && node.nodeValue.includes("@")) node.nodeValue = replace(node.nodeValue);
  }
  document.querySelectorAll("input").forEach((input) => {
    if (input.value.includes("@")) input.value = replace(input.value);
  });
})()`;

async function tidy(page: Page) {
  await page.evaluate(TIDY_SCRIPT);
}

const card = (page: Page, text: string | RegExp) => page.locator('[data-slot="card"]').filter({ hasText: text }).first();
const section = (page: Page, heading: string) =>
  page.locator("section").filter({ has: page.locator("h2", { hasText: heading }) }).first();

/** Кадр по элементу с отступом; maxHeight обрезает длинные таблицы. */
async function capture(page: Page, target: Locator, name: string, maxHeight?: number) {
  await target.scrollIntoViewIfNeeded();
  const rect = await target.boundingBox();
  if (!rect) throw new Error(`${name}: элемент не виден`);
  const scroll = (await page.evaluate("({ x: window.scrollX, y: window.scrollY })")) as { x: number; y: number };
  const box = { x: rect.x + scroll.x, y: rect.y + scroll.y, width: rect.width, height: rect.height };
  const height = Math.min(box.height, maxHeight ?? Number.POSITIVE_INFINITY);
  await page.screenshot({
    path: path.join(OUT_DIR, `${name}.png`),
    fullPage: true,
    clip: {
      x: Math.max(0, box.x - PAD),
      y: Math.max(0, box.y - PAD),
      width: box.width + PAD * 2,
      height: height + PAD * 2,
    },
  });
}

const MAX: Record<string, number> = {
  "requests-list": 720,
  "payments": 620,
  "commissions-matrix": 640,
  "commissions-pairs": 760,
  "currencies": 640,
  "cities": 820,
  "deposit-addresses": 760,
  "payment-requisites": 760,
  "request-card-top": 560,
};

const SHOTS: Shot[] = [
  { name: "navbar", run: async ({ page }) => { await open(page, "/admin"); return page.locator("header").first(); } },
  { name: "requests-list", run: async ({ page }) => { await open(page, "/admin"); return card(page, "Входящие заявки"); } },
  {
    name: "requests-filters",
    run: async ({ page }) => {
      await open(page, "/admin");
      return page.getByPlaceholder("Поиск по номеру").locator("xpath=ancestor::div[contains(@class,'lg:flex-row')]");
    },
  },
  {
    name: "request-card-top",
    run: async ({ page, requests }) => {
      if (!requests.paymentCheck) return null;
      await open(page, `/admin/requests/${requests.paymentCheck}`);
      return page.locator("main > div").first();
    },
  },
  { name: "request-card-payment", run: async ({ page, requests }) => requests.paymentCheck ? (await open(page, `/admin/requests/${requests.paymentCheck}`), section(page, "Оплата и реквизиты")) : null },
  { name: "request-card-aml", run: async ({ page, requests }) => requests.paymentCheck ? (await open(page, `/admin/requests/${requests.paymentCheck}`), section(page, "Кошелёк и AML")) : null },
  {
    name: "request-card-actions",
    run: async ({ page, requests }) => {
      if (!requests.paymentCheck) return null;
      await open(page, `/admin/requests/${requests.paymentCheck}`);
      return page.locator("section").filter({ has: page.getByRole("button", { name: "Отклонить" }) }).first();
    },
  },
  { name: "request-card-transactions", run: async ({ page, requests }) => requests.paymentCheck ? (await open(page, `/admin/requests/${requests.paymentCheck}`), card(page, "Входящие транзакции")) : null },
  {
    name: "request-inprogress-actions",
    run: async ({ page, requests }) => {
      if (!requests.inProgress) return null;
      await open(page, `/admin/requests/${requests.inProgress}`);
      return page.locator("section").filter({ has: page.getByRole("button", { name: "Выплачено, завершить" }) }).first();
    },
  },
  { name: "request-manual", run: async ({ page, requests }) => requests.manual ? (await open(page, `/admin/requests/${requests.manual}`), section(page, "Оплата и реквизиты")) : null },
  { name: "payments", run: async ({ page }) => { await open(page, "/admin/payments?filter=all"); return page.locator("main > div").first(); } },
  { name: "payment-requisites", run: async ({ page }) => { await open(page, "/admin/payment-requisites"); return page.locator("main > div").first(); } },
  { name: "commissions-base", run: async ({ page }) => { await open(page, "/admin/calculator"); return card(page, "Пять базовых категорий"); } },
  { name: "commissions-matrix", run: async ({ page }) => { await open(page, "/admin/calculator"); return card(page, "Инлайн-переопределение"); } },
  {
    name: "commissions-pairs",
    run: async ({ page }) => {
      await open(page, "/admin/calculator");
      await page.getByRole("button", { name: "Точечные правила для пар" }).click();
      await tidy(page);
      return card(page, /Добавить точечное правило|Редактировать точечное правило/).locator("xpath=..");
    },
  },
  { name: "commissions-simulator", run: async ({ page }) => { await open(page, "/admin/calculator"); return card(page, "Проверка расчёта"); } },
  {
    name: "currencies",
    run: async ({ page }) => {
      await open(page, "/admin/calculator");
      await page.getByRole("button", { name: "Валюты, лимиты и резервы" }).click();
      await tidy(page);
      return card(page, "Сети, коды Obmify, лимиты и резервы");
    },
  },
  { name: "cities", run: async ({ page }) => { await open(page, "/admin/cities"); return page.locator("main > div").first(); } },
  { name: "deposit-addresses", run: async ({ page }) => { await open(page, "/admin/deposit-addresses"); return page.locator("main > div").first(); } },
  { name: "partners", run: async ({ page }) => { await open(page, "/admin/partners"); return page.locator("main > div").first(); } },
  { name: "payouts", run: async ({ page }) => { await open(page, "/admin/payouts"); return page.locator("main > div").first(); } },
  { name: "team", run: async ({ page }) => { await open(page, "/admin/team"); return page.locator("main > div").first(); } },
  { name: "settings", run: async ({ page }) => { await open(page, "/admin/settings"); return page.locator("main > div").first(); } },
];

async function pickRequests(): Promise<Ctx["requests"]> {
  const db = new PrismaClient();
  try {
    const entries = await Promise.all(
      Object.entries(REQUEST_PICKS).map(async ([key, where]) => {
        const row = await db.exchangeRequest.findFirst({ where, orderBy: { createdAt: "desc" }, select: { id: true } });
        return [key, row?.id] as const;
      }),
    );
    return Object.fromEntries(entries.filter(([, id]) => id));
  } finally {
    await db.$disconnect();
  }
}

async function main() {
  const email = process.env.ADMIN_HELP_EMAIL ?? process.env.SEED_FOUNDER_EMAIL;
  const password = process.env.ADMIN_HELP_PASSWORD ?? process.env.SEED_FOUNDER_PASSWORD;
  if (!email || !password) throw new Error("Задайте ADMIN_HELP_EMAIL и ADMIN_HELP_PASSWORD (или SEED_FOUNDER_*).");

  const only = new Set(process.argv.slice(2));
  const shots = only.size ? SHOTS.filter((shot) => only.has(shot.name)) : SHOTS;
  mkdirSync(OUT_DIR, { recursive: true });

  const browser = await chromium.launch({ executablePath: findBrowser() });
  const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: 2, colorScheme: "dark", locale: "ru-RU" });
  const page = await context.newPage();

  try {
    await open(page, "/admin/login");
    if (!only.size || only.has("login")) {
      await capture(page, card(page, /./), "login");
      console.log("✓ login");
    }
    await page.locator('input[name="email"]').fill(email);
    await page.locator('input[name="password"]').fill(password);
    await Promise.all([page.waitForURL((url) => url.pathname === "/admin", { timeout: 30_000 }), page.locator('button[type="submit"]').click()]);

    const ctx: Ctx = { page, requests: await pickRequests() };
    for (const shot of shots) {
      const target = await shot.run(ctx);
      if (!target) {
        console.log(`– ${shot.name}: нет подходящей заявки, пропущено`);
        continue;
      }
      await target.waitFor({ state: "visible", timeout: 15_000 });
      await capture(page, target, shot.name, MAX[shot.name]);
      console.log(`✓ ${shot.name}`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
