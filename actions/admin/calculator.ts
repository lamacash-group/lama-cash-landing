"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/lib/db";
import { requireStaff } from "@/lib/auth/require-staff";
import { writeAudit } from "@/lib/audit/audit-service";
import { commissionRuleIdSchema, commissionRuleInputSchema, makeCommissionScopeKey } from "@/lib/validation/calculator";

function refreshCalculator() {
  for (const locale of ["uk", "ru", "en"]) revalidatePath(`/${locale}/rates`);
  revalidatePath("/admin/calculator");
}

async function validateScope(input: ReturnType<typeof commissionRuleInputSchema.parse>) {
  if (input.cityId && !input.countryId) throw new Error("CITY_REQUIRES_COUNTRY");
  if ((input.giveCurrencyId && !input.getCurrencyId) || (!input.giveCurrencyId && input.getCurrencyId)) throw new Error("PAIR_REQUIRES_BOTH_CURRENCIES");
  if (input.side === "GIVE" && input.giveCurrencyId && input.currencyId !== input.giveCurrencyId) throw new Error("GIVE_CURRENCY_MISMATCH");
  if (input.side === "GET" && input.getCurrencyId && input.currencyId !== input.getCurrencyId) throw new Error("GET_CURRENCY_MISMATCH");
  if (input.cityId) {
    const city = await db.calculatorCity.findUnique({ where: { id: input.cityId } });
    if (!city || city.countryId !== input.countryId) throw new Error("CITY_COUNTRY_MISMATCH");
  }
}

export async function createCommissionRule(rawInput: unknown) {
  const staff = await requireStaff();
  const input = commissionRuleInputSchema.parse(rawInput);
  await validateScope(input);
  const scopeKey = makeCommissionScopeKey(input);
  const existing = await db.commissionRule.findUnique({ where: { scopeKey } });
  if (existing) throw new Error("COMMISSION_RULE_ALREADY_EXISTS");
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
  await writeAudit({ actorUserId: staff.id, action: "COMMISSION_RULE_CREATED", entityType: "CommissionRule", entityId: created.id, after: { ...input, scopeKey } });
  refreshCalculator();
  return { ok: true, id: created.id };
}

export async function updateCommissionRule(rawId: string, rawInput: unknown) {
  const staff = await requireStaff();
  const id = commissionRuleIdSchema.parse(rawId);
  const input = commissionRuleInputSchema.parse(rawInput);
  await validateScope(input);
  const current = await db.commissionRule.findUnique({ where: { id } });
  if (!current) throw new Error("COMMISSION_RULE_NOT_FOUND");
  const scopeKey = makeCommissionScopeKey(input);
  const conflict = await db.commissionRule.findFirst({ where: { scopeKey, NOT: { id } } });
  if (conflict) throw new Error("COMMISSION_RULE_ALREADY_EXISTS");
  const updated = await db.commissionRule.update({ where: { id }, data: { ...input, countryId: input.countryId ?? null, cityId: input.cityId ?? null, giveCurrencyId: input.giveCurrencyId ?? null, getCurrencyId: input.getCurrencyId ?? null, scopeKey, updatedById: staff.id } });
  await writeAudit({ actorUserId: staff.id, action: "COMMISSION_RULE_UPDATED", entityType: "CommissionRule", entityId: id, before: current, after: updated });
  refreshCalculator();
  return { ok: true };
}

export async function toggleCommissionRule(rawId: string) {
  const staff = await requireStaff();
  const id = commissionRuleIdSchema.parse(rawId);
  const current = await db.commissionRule.findUnique({ where: { id } });
  if (!current) throw new Error("COMMISSION_RULE_NOT_FOUND");
  const updated = await db.commissionRule.update({ where: { id }, data: { isActive: !current.isActive, updatedById: staff.id } });
  await writeAudit({ actorUserId: staff.id, action: updated.isActive ? "COMMISSION_RULE_ACTIVATED" : "COMMISSION_RULE_DEACTIVATED", entityType: "CommissionRule", entityId: id, before: { isActive: current.isActive }, after: { isActive: updated.isActive } });
  refreshCalculator();
  return { ok: true, isActive: updated.isActive };
}
