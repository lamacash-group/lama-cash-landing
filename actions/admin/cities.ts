"use server";

import { revalidatePath } from "next/cache";
import { requireStaff } from "@/lib/auth/require-staff";
import { writeAudit } from "@/lib/audit/audit-service";
import { formatActionError, isRedirectError } from "@/lib/auth/action-utils";
import {
  CityInputError,
  cityAuditView,
  createCalculatorCity,
  setCalculatorCityActive,
  updateCalculatorCity,
} from "@/lib/rates/calculator-cities";
import { calculatorCityIdSchema, calculatorCitySchema } from "@/lib/validation/city";

/**
 * Города калькулятора (MANAGER и FOUNDER): добавление, правка названий, кода Obmify и порядка, включение/выключение.
 * Логика в lib/rates/calculator-cities.ts, здесь доступ, валидация, аудит и сброс кэша.
 */

type Result = { ok: true } | { ok: false; error: string };

function refresh() {
  revalidatePath("/admin/cities");
  revalidatePath("/admin/calculator");
  for (const locale of ["uk", "ru", "en"]) {
    revalidatePath(`/${locale}/rates`);
    revalidatePath(`/${locale}`);
  }
  revalidatePath("/rates");
  revalidatePath("/export/rates.xml");
  revalidatePath("/api/exchange-directions");
}

function failure(error: unknown, fallback: string): { ok: false; error: string } {
  if (isRedirectError(error)) throw error;
  if (error instanceof CityInputError) return { ok: false, error: error.message };
  return { ok: false, error: formatActionError(error, fallback) };
}

export async function createCity(rawInput: unknown): Promise<Result> {
  try {
    const staff = await requireStaff();
    const parsed = calculatorCitySchema.safeParse(rawInput);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Проверьте данные города." };

    const created = await createCalculatorCity(parsed.data);
    await writeAudit({
      actorUserId: staff.id,
      action: "CITY_CREATED",
      entityType: "CalculatorCity",
      entityId: created.id,
      after: cityAuditView(created),
    });
    refresh();
    return { ok: true };
  } catch (error) {
    return failure(error, "Не удалось добавить город.");
  }
}

export async function updateCity(rawId: string, rawInput: unknown): Promise<Result> {
  try {
    const staff = await requireStaff();
    const id = calculatorCityIdSchema.safeParse(rawId);
    if (!id.success) return { ok: false, error: "Некорректный идентификатор." };
    const parsed = calculatorCitySchema.safeParse(rawInput);
    if (!parsed.success) return { ok: false, error: parsed.error.issues[0]?.message ?? "Проверьте данные города." };

    const { before, after } = await updateCalculatorCity(id.data, parsed.data);
    await writeAudit({
      actorUserId: staff.id,
      action: "CITY_UPDATED",
      entityType: "CalculatorCity",
      entityId: after.id,
      before: cityAuditView(before),
      after: cityAuditView(after),
    });
    refresh();
    return { ok: true };
  } catch (error) {
    return failure(error, "Не удалось сохранить город.");
  }
}

export async function toggleCity(rawId: string, isActive: boolean): Promise<Result> {
  try {
    const staff = await requireStaff();
    const id = calculatorCityIdSchema.safeParse(rawId);
    if (!id.success || typeof isActive !== "boolean") return { ok: false, error: "Некорректный запрос." };

    const { before, after } = await setCalculatorCityActive(id.data, isActive);
    await writeAudit({
      actorUserId: staff.id,
      action: isActive ? "CITY_ENABLED" : "CITY_DISABLED",
      entityType: "CalculatorCity",
      entityId: after.id,
      before: cityAuditView(before),
      after: cityAuditView(after),
    });
    refresh();
    return { ok: true };
  } catch (error) {
    return failure(error, "Не удалось изменить статус города.");
  }
}
