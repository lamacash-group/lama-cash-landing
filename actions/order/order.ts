"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { cancelOrder, markOrderPaid, OrderActionError } from "@/lib/requests/order-service";
import { dispatchNewRequestNotification } from "@/lib/notifications/notification-dispatcher";
import { writeAudit } from "@/lib/audit/audit-service";
import { maskAccount } from "@/lib/requests/payout-details";

/**
 * Публичные действия клиента на странице /order/<token>. Доступ только по секретному токену ссылки,
 * сессии нет. Ошибки возвращаются кодами: тексты берёт страница из messages/*.json (Order.errors).
 */

export type OrderActionResult = { ok: true } | { ok: false; code: "NOT_FOUND" | "NOT_ALLOWED" | "EXPIRED" | "INVALID" | "INTERNAL" };

const tokenSchema = z.string().trim().regex(/^[A-Za-z0-9_-]{24,64}$/);
/** Формат TXID или данных платежа зависит от категории заявки: проверяет markOrderPaid. */
const referenceSchema = z.string().max(200);

function failure(error: unknown): OrderActionResult {
  if (error instanceof OrderActionError) return { ok: false, code: error.code };
  console.error("Order action failed", error);
  return { ok: false, code: "INTERNAL" };
}

function refreshAdmin(id: string) {
  revalidatePath("/admin");
  revalidatePath(`/admin/requests/${id}`);
}

export async function markOrderPaidAction(rawToken: string, rawTxHash: string): Promise<OrderActionResult> {
  const token = tokenSchema.safeParse(rawToken);
  const reference = referenceSchema.safeParse(rawTxHash ?? "");
  if (!token.success || !reference.success) return { ok: false, code: "INVALID" };
  try {
    const order = await markOrderPaid(token.data, reference.data);
    const crypto = order.giveCategory === "CRYPTO";
    const target = crypto ? (order.depositAddress ?? "адрес не выдан") : order.paymentAccount ? maskAccount(order.paymentAccount) : "реквизиты не выданы";
    const notification = await dispatchNewRequestNotification({
      requestId: order.id,
      subject: `Заявка #${order.number}: клиент оплатил`,
      text: [
        `💸 Заявка #${order.number}: клиент сообщил об оплате`,
        `${order.giveAmount} ${order.giveCurrency} → ${target}`,
        order.reference ? `${crypto ? "TXID" : "Данные платежа"}: ${order.reference}` : `${crypto ? "TXID" : "Данные платежа"} не указаны`,
        "Проверьте поступление и подтвердите оплату в CRM.",
      ].join("\n"),
    });
    await writeAudit({ action: "REQUEST_NOTIFICATION_DISPATCHED", entityType: "ExchangeRequest", entityId: order.id, metadata: { event: "client_paid", ...notification } });
    refreshAdmin(order.id);
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}

export async function cancelOrderAction(rawToken: string): Promise<OrderActionResult> {
  const token = tokenSchema.safeParse(rawToken);
  if (!token.success) return { ok: false, code: "INVALID" };
  try {
    const order = await cancelOrder(token.data);
    await dispatchNewRequestNotification({
      requestId: order.id,
      subject: `Заявка #${order.number} отменена клиентом`,
      text: `❌ Заявка #${order.number} отменена клиентом`,
    });
    refreshAdmin(order.id);
    return { ok: true };
  } catch (error) {
    return failure(error);
  }
}
