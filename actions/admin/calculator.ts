"use server";

import { revalidatePath } from "next/cache";
import { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth/require-staff";
import { writeAudit } from "@/lib/audit/audit-service";
import {
  commissionRuleIdSchema,
  commissionRuleInputSchema,
  makeCommissionScopeKey,
  baseCategoriesSchema,
  inlineCurrencyRowSchema,
  currencySettingsSchema,
  newCurrencySchema,
  cityCodeSchema,
} from "@/lib/validation/calculator";
import { formatActionError, isRedirectError } from "@/lib/auth/action-utils";
import { minDepositFor } from "@/lib/payments/westwallet/client";
import { minDepositViolation } from "@/lib/payments/westwallet/min-deposit";

function refreshCalculator() {
  for (const locale of ["uk", "ru", "en"]) {
    revalidatePath(`/${locale}/rates`);
    revalidatePath(`/${locale}`);
    revalidatePath(`/rates`);
  }
  revalidatePath("/admin/calculator");
  revalidatePath("/export/rates.xml");
  revalidatePath("/api/exchange-directions");
}

async function validateScope(input: ReturnType<typeof commissionRuleInputSchema.parse>) {
  if (input.cityId && !input.countryId) {
    throw new Error("Для выбора города необходимо обязательно указать страну.");
  }
  if ((input.giveCurrencyId && !input.getCurrencyId) || (!input.giveCurrencyId && input.getCurrencyId)) {
    throw new Error("Для правила по паре укажите обе валюты обмена.");
  }
  if (input.side === "GIVE" && input.giveCurrencyId && input.currencyId !== input.giveCurrencyId) {
    throw new Error("Валюта правила для стороны «Отдаю» должна совпадать с первой валютой пары.");
  }
  if (input.side === "GET" && input.getCurrencyId && input.currencyId !== input.getCurrencyId) {
    throw new Error("Валюта правила для стороны «Получаю» должна совпадать со второй валютой пары.");
  }
  if (input.cityId) {
    const city = await db.calculatorCity.findUnique({ where: { id: input.cityId } });
    if (!city || city.countryId !== input.countryId) {
      throw new Error("Выбранный город не относится к указанной стране.");
    }
  }
}

/**
 * Обновление 4 базовых категорий
 */
export async function updateBaseCategories(rawInput: unknown) {
  try {
    const staff = await requireStaff();
    const categories = baseCategoriesSchema.parse(rawInput);

    const prevSetting = await db.systemSetting.findUnique({ where: { key: "calculator_base_categories" } });
    await db.systemSetting.upsert({
      where: { key: "calculator_base_categories" },
      update: { value: categories, updatedById: staff.id },
      create: { key: "calculator_base_categories", value: categories, updatedById: staff.id },
    });

    await writeAudit({
      actorUserId: staff.id,
      action: "BASE_CATEGORIES_UPDATED",
      entityType: "SystemSetting",
      entityId: "calculator_base_categories",
      before: prevSetting?.value,
      after: categories,
    });

    refreshCalculator();
    return { ok: true, categories };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    if (error instanceof Error && (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN")) throw error;
    throw new Error("Не удалось обновить базовые категории комиссий.");
  }
}

/**
 * Сохранение / сброс переопределения для валюты из Inline-таблицы (GIVE / GET)
 */
export async function saveInlineCurrencyRule(rawInput: unknown) {
  try {
    const staff = await requireStaff();
    const input = inlineCurrencyRowSchema.parse(rawInput);

    const countryId = input.countryId || null;
    const cityId = input.cityId || null;

    // Обработка GIVE
    const giveScopeKey = makeCommissionScopeKey({
      side: "GIVE",
      currencyId: input.currencyId,
      countryId,
      cityId,
      giveCurrencyId: null,
      getCurrencyId: null,
      feePercent: 0,
    });

    if (input.giveFeePercent === null || input.giveFeePercent === undefined) {
      // Сброс переопределения (удаляем правило)
      await db.commissionRule.deleteMany({ where: { scopeKey: giveScopeKey } });
    } else {
      await db.commissionRule.upsert({
        where: { scopeKey: giveScopeKey },
        update: { feePercent: input.giveFeePercent, isActive: true, updatedById: staff.id },
        create: {
          scopeKey: giveScopeKey,
          currencyId: input.currencyId,
          side: "GIVE",
          countryId,
          cityId,
          feePercent: input.giveFeePercent,
          createdById: staff.id,
          updatedById: staff.id,
        },
      });
    }

    // Обработка GET
    const getScopeKey = makeCommissionScopeKey({
      side: "GET",
      currencyId: input.currencyId,
      countryId,
      cityId,
      giveCurrencyId: null,
      getCurrencyId: null,
      feePercent: 0,
    });

    if (input.getFeePercent === null || input.getFeePercent === undefined) {
      await db.commissionRule.deleteMany({ where: { scopeKey: getScopeKey } });
    } else {
      await db.commissionRule.upsert({
        where: { scopeKey: getScopeKey },
        update: { feePercent: input.getFeePercent, isActive: true, updatedById: staff.id },
        create: {
          scopeKey: getScopeKey,
          currencyId: input.currencyId,
          side: "GET",
          countryId,
          cityId,
          feePercent: input.getFeePercent,
          createdById: staff.id,
          updatedById: staff.id,
        },
      });
    }

    await writeAudit({
      actorUserId: staff.id,
      action: "INLINE_CURRENCY_RULES_SAVED",
      entityType: "CalculatorCurrency",
      entityId: input.currencyId,
      after: { countryId, cityId, giveFeePercent: input.giveFeePercent, getFeePercent: input.getFeePercent },
    });

    refreshCalculator();
    return { ok: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    if (error instanceof Error && (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN")) throw error;
    throw new Error("Не удалось сохранить переопределения для валюты.");
  }
}

/**
 * Создание точечного правила (пара или одиночная валюта)
 */
export async function createCommissionRule(rawInput: unknown) {
  try {
    const staff = await requireStaff();
    const parsedInput = commissionRuleInputSchema.safeParse(rawInput);
    if (!parsedInput.success) {
      throw new Error(parsedInput.error.issues[0]?.message || "Проверьте введённые параметры комиссии.");
    }
    const input = parsedInput.data;

    await validateScope(input);
    const scopeKey = makeCommissionScopeKey(input);

    const existing = await db.commissionRule.findUnique({ where: { scopeKey } });
    if (existing) {
      throw new Error("Правило комиссии для такого сочетания уже существует.");
    }

    const created = await db.commissionRule.create({
      data: {
        scopeKey,
        currencyId: input.currencyId,
        side: input.side,
        countryId: input.countryId ?? null,
        cityId: input.cityId ?? null,
        giveCurrencyId: input.giveCurrencyId ?? null,
        getCurrencyId: input.getCurrencyId ?? null,
        feePercent: input.feePercent,
        createdById: staff.id,
        updatedById: staff.id,
      },
    });

    await writeAudit({
      actorUserId: staff.id,
      action: "COMMISSION_RULE_CREATED",
      entityType: "CommissionRule",
      entityId: created.id,
      after: { ...input, scopeKey },
    });

    refreshCalculator();
    return { ok: true, id: created.id };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new Error("Правило комиссии для такого сочетания уже существует.");
    }
    if (error instanceof Error) {
      if (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN") {
        throw error;
      }
      throw new Error(error.message);
    }
    throw new Error("Не удалось создать правило комиссии.");
  }
}

export async function updateCommissionRule(rawId: string, rawInput: unknown) {
  try {
    const staff = await requireStaff();

    const parsedId = commissionRuleIdSchema.safeParse(rawId);
    if (!parsedId.success) {
      throw new Error("Некорректный идентификатор правила.");
    }
    const id = parsedId.data;

    const parsedInput = commissionRuleInputSchema.safeParse(rawInput);
    if (!parsedInput.success) {
      throw new Error(parsedInput.error.issues[0]?.message || "Проверьте введённые параметры комиссии.");
    }
    const input = parsedInput.data;

    await validateScope(input);
    const current = await db.commissionRule.findUnique({ where: { id } });
    if (!current) throw new Error("Правило комиссии не найдено.");

    const scopeKey = makeCommissionScopeKey(input);
    const conflict = await db.commissionRule.findFirst({ where: { scopeKey, NOT: { id } } });
    if (conflict) {
      throw new Error("Правило комиссии для такого сочетания уже существует.");
    }

    const updated = await db.commissionRule.update({
      where: { id },
      data: {
        ...input,
        countryId: input.countryId ?? null,
        cityId: input.cityId ?? null,
        giveCurrencyId: input.giveCurrencyId ?? null,
        getCurrencyId: input.getCurrencyId ?? null,
        scopeKey,
        updatedById: staff.id,
      },
    });

    await writeAudit({
      actorUserId: staff.id,
      action: "COMMISSION_RULE_UPDATED",
      entityType: "CommissionRule",
      entityId: id,
      before: current,
      after: updated,
    });

    refreshCalculator();
    return { ok: true };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      throw new Error("Правило комиссии для такого сочетания уже существует.");
    }
    if (error instanceof Error) {
      if (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN") {
        throw error;
      }
      throw new Error(error.message);
    }
    throw new Error("Не удалось обновить правило комиссии.");
  }
}

export async function toggleCommissionRule(rawId: string) {
  try {
    const staff = await requireStaff();

    const parsedId = commissionRuleIdSchema.safeParse(rawId);
    if (!parsedId.success) {
      throw new Error("Некорректный идентификатор правила.");
    }
    const id = parsedId.data;

    const current = await db.commissionRule.findUnique({ where: { id } });
    if (!current) throw new Error("Правило комиссии не найдено.");

    const updated = await db.commissionRule.update({
      where: { id },
      data: { isActive: !current.isActive, updatedById: staff.id },
    });

    await writeAudit({
      actorUserId: staff.id,
      action: updated.isActive ? "COMMISSION_RULE_ACTIVATED" : "COMMISSION_RULE_DEACTIVATED",
      entityType: "CommissionRule",
      entityId: id,
      before: { isActive: current.isActive },
      after: { isActive: updated.isActive },
    });

    refreshCalculator();
    return { ok: true, isActive: updated.isActive };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    if (error instanceof Error) {
      if (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN") {
        throw error;
      }
      throw new Error(error.message);
    }
    throw new Error("Не удалось изменить активность правила комиссии.");
  }
}

function nullableDecimal(value: number | null) {
  return value === null ? null : new Prisma.Decimal(value.toString());
}

function currencyAuditView(c: {
  ticker: string;
  rateTicker: string | null;
  network: string | null;
  exchangeCode: string | null;
  minAmount: Prisma.Decimal | null;
  maxAmount: Prisma.Decimal | null;
  reserve: Prisma.Decimal | null;
  feedParams: string[];
  isActive: boolean;
}) {
  return {
    ticker: c.ticker,
    rateTicker: c.rateTicker,
    network: c.network,
    exchangeCode: c.exchangeCode,
    minAmount: c.minAmount?.toString() ?? null,
    maxAmount: c.maxAmount?.toString() ?? null,
    reserve: c.reserve?.toString() ?? null,
    feedParams: c.feedParams,
    isActive: c.isActive,
  };
}

/**
 * Сеть, код Obmify, лимиты и резерв валюты.
 */
export async function updateCurrencySettings(rawInput: unknown) {
  try {
    const staff = await requireStaff();
    const parsed = currencySettingsSchema.safeParse(rawInput);
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message || "Проверьте параметры валюты.");
    const input = parsed.data;

    const current = await db.calculatorCurrency.findUnique({ where: { id: input.currencyId } });
    if (!current) throw new Error("Валюта не найдена.");

    // Тикер WestWallet зависит от новых тикера курса и сети, поэтому минимум считаем по введённым значениям
    const depositFloor = minDepositFor({
      ticker: current.ticker,
      rateTicker: input.rateTicker,
      network: input.network,
      assetCategory: current.assetCategory,
    });
    const floorError = minDepositViolation(input, depositFloor, current.ticker);
    if (floorError) return { ok: false as const, error: floorError };

    const updated = await db.calculatorCurrency.update({
      where: { id: input.currencyId },
      data: {
        rateTicker: input.rateTicker,
        network: input.network,
        exchangeCode: input.exchangeCode,
        minAmount: nullableDecimal(input.minAmount),
        maxAmount: nullableDecimal(input.maxAmount),
        reserve: nullableDecimal(input.reserve),
        feedParams: input.feedParams,
        isActive: input.isActive,
      },
    });

    await writeAudit({
      actorUserId: staff.id,
      action: "CURRENCY_SETTINGS_UPDATED",
      entityType: "CalculatorCurrency",
      entityId: updated.id,
      before: currencyAuditView(current),
      after: currencyAuditView(updated),
    });

    refreshCalculator();
    return { ok: true as const };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false as const, error: "Такой код Obmify уже занят другой валютой." };
    }
    return { ok: false as const, error: formatActionError(error, "Не удалось сохранить настройки валюты.") };
  }
}

/**
 * Поднимает минимум валют до минимального депозита WestWallet там, где в БД меньше или пусто.
 * Сайт и так применяет этот минимум на лету; действие записывает его в БД, чтобы админка и аудит совпадали.
 */
export async function applyWestWalletMinDeposits() {
  try {
    const staff = await requireStaff();
    const currencies = await db.calculatorCurrency.findMany({ where: { assetCategory: "CRYPTO" } });

    const changed: Array<{ id: string; ticker: string; minAmount: number }> = [];
    const conflicts: string[] = [];
    for (const current of currencies) {
      const floor = minDepositFor(current);
      const min = current.minAmount?.toNumber() ?? null;
      if (floor === null || (min !== null && min >= floor)) continue;
      // Минимум выше максимума закрыл бы направление целиком: такие валюты админ правит руками
      const max = current.maxAmount?.toNumber() ?? null;
      if (max !== null && max < floor) {
        conflicts.push(`${current.ticker} (макс ${max} < ${floor})`);
        continue;
      }

      const updated = await db.calculatorCurrency.update({
        where: { id: current.id },
        data: { minAmount: nullableDecimal(floor) },
      });
      await writeAudit({
        actorUserId: staff.id,
        action: "CURRENCY_SETTINGS_UPDATED",
        entityType: "CalculatorCurrency",
        entityId: updated.id,
        before: currencyAuditView(current),
        after: { ...currencyAuditView(updated), reason: "westwallet_min_deposit" },
      });
      changed.push({ id: current.id, ticker: current.ticker, minAmount: floor });
    }

    if (changed.length) refreshCalculator();
    return { ok: true as const, changed, conflicts };
  } catch (error) {
    if (isRedirectError(error)) throw error;
    return { ok: false as const, error: formatActionError(error, "Не удалось применить минимумы WestWallet.") };
  }
}

/**
 * Новая позиция валюты, например USDT ERC20 рядом с USDT TRC20.
 */
export async function createCalculatorCurrency(rawInput: unknown) {
  try {
    const staff = await requireStaff();
    const parsed = newCurrencySchema.safeParse(rawInput);
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message || "Проверьте параметры валюты.");
    const input = parsed.data;

    const template = input.copyIconFromId
      ? await db.calculatorCurrency.findUnique({ where: { id: input.copyIconFromId } })
      : null;

    const created = await db.calculatorCurrency.create({
      data: {
        ticker: input.ticker,
        name: input.name,
        category: template?.category ?? (input.assetCategory === "PAYMENT" ? "Платіжні системи" : "Валюта"),
        assetCategory: input.assetCategory,
        iconPlaceholderColor: template?.iconPlaceholderColor ?? "bg-neutral-500",
        iconPath: template?.iconPath ?? null,
        rateTicker: input.rateTicker,
        network: input.network,
        exchangeCode: input.exchangeCode,
      },
    });

    await writeAudit({
      actorUserId: staff.id,
      action: "CURRENCY_CREATED",
      entityType: "CalculatorCurrency",
      entityId: created.id,
      after: { ...currencyAuditView(created), name: created.name, assetCategory: created.assetCategory },
    });

    refreshCalculator();
    return { ok: true as const, id: created.id };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false as const, error: "Валюта с таким тикером или кодом Obmify уже существует." };
    }
    return { ok: false as const, error: formatActionError(error, "Не удалось создать валюту.") };
  }
}

/**
 * Код города для Obmify (KIEV, ODESSA).
 */
export async function updateCityExchangeCode(rawInput: unknown) {
  try {
    const staff = await requireStaff();
    const parsed = cityCodeSchema.safeParse(rawInput);
    if (!parsed.success) throw new Error(parsed.error.issues[0]?.message || "Проверьте код города.");
    const input = parsed.data;

    const current = await db.calculatorCity.findUnique({ where: { id: input.cityId } });
    if (!current) throw new Error("Город не найден.");

    await db.calculatorCity.update({ where: { id: input.cityId }, data: { exchangeCode: input.exchangeCode } });

    await writeAudit({
      actorUserId: staff.id,
      action: "CITY_EXCHANGE_CODE_UPDATED",
      entityType: "CalculatorCity",
      entityId: input.cityId,
      before: { exchangeCode: current.exchangeCode },
      after: { exchangeCode: input.exchangeCode },
    });

    refreshCalculator();
    return { ok: true as const };
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
      return { ok: false as const, error: "Такой код уже назначен другому городу." };
    }
    return { ok: false as const, error: formatActionError(error, "Не удалось сохранить код города.") };
  }
}
