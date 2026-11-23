import { NextResponse } from "next/server";
import { z } from "zod";
import { exchangeRequestSchema } from "@/lib/validation/exchange-request";
import { getRateSnapshot } from "@/lib/rates/rate-service";
import { createExchangeRequest } from "@/lib/requests/request-service";
import { dispatchNewRequestNotification } from "@/lib/notifications/notification-dispatcher";
import { writeAudit } from "@/lib/audit/audit-service";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const input = exchangeRequestSchema.parse(body);
    const amount = Number(input.giveAmount.replace(",", "."));
    const calculation = await getRateSnapshot(input.giveCurrency, input.getCurrency, amount, { countryId: input.location.countryId, cityId: input.location.cityId });
    const created = await createExchangeRequest(input, calculation);
    const notification = await dispatchNewRequestNotification({
      requestId: created.id,
      subject: `Новая заявка #${created.id}`,
      text: `Новая заявка #${created.id}\n${created.giveAmount.toString()} ${created.giveCurrency} → ${created.getAmount.toString()} ${created.getCurrency}\n${created.locationCity ?? ""}\nTelegram: ${created.telegramUsername}`,
    });
    await writeAudit({
      action: "REQUEST_NOTIFICATION_DISPATCHED",
      entityType: "ExchangeRequest",
      entityId: created.id,
      metadata: notification,
    });
    return NextResponse.json({ requestId: created.id, status: created.status, receivedAt: created.createdAt, notification }, { status: 201 });
  } catch (error) {
    if (error instanceof z.ZodError) return NextResponse.json({ error: { code: "VALIDATION_ERROR", message: "Проверьте заполнение формы", fieldErrors: error.flatten().fieldErrors } }, { status: 400 });
    if (error instanceof Error && error.message.includes("Unique constraint")) return NextResponse.json({ error: { code: "DUPLICATE_SUBMIT", message: "Заявка с таким идентификатором уже существует" } }, { status: 409 });
    console.error("Public exchange request failed", error);
    return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: "Не удалось создать заявку" } }, { status: 500 });
  }
}
