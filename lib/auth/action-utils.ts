import "server-only";

import { Prisma } from "@prisma/client";
import { ZodError } from "zod";

export function isRedirectError(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const digest = (error as { digest?: unknown }).digest;
  return typeof digest === "string" && digest.startsWith("NEXT_REDIRECT");
}

export function formatActionError(error: unknown, fallbackMessage = "Произошла ошибка при выполнении операции"): string {
  if (isRedirectError(error)) {
    throw error;
  }

  if (error instanceof ZodError) {
    const firstIssue = error.issues[0];
    return firstIssue?.message || "Неверные входные данные.";
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      return "Запись с такими уникальными данными уже существует.";
    }
    if (error.code === "P2025") {
      return "Запрашиваемая запись не найдена или была удалена.";
    }
    return "Ошибка базы данных при сохранении.";
  }

  if (error instanceof Error) {
    // Known business domain error messages can be returned directly
    if (error.message && !error.message.includes("\n") && error.message.length < 200) {
      return error.message;
    }
  }

  return fallbackMessage;
}
