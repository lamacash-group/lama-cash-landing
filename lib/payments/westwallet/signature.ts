import { createHmac } from "node:crypto";

/**
 * Подпись запроса WestWallet, как в официальных библиотеках (westwallet-js-api lib/client.js,
 * westwallet-python-api westwallet_api/client.py):
 *   X-ACCESS-SIGN = hex(HMAC-SHA256(privateKey, `${timestamp}${payload}`))
 * где timestamp — unix-время в секундах, payload — JSON тела запроса (для GET — JSON параметров),
 * а при пустых параметрах пустая строка.
 *
 * Подписывается ровно та строка, что уходит в теле: сериализуем один раз и отправляем её же.
 */
export function signWestWalletPayload(privateKey: string, timestamp: number, payload: string): string {
  return createHmac("sha256", privateKey).update(`${timestamp}${payload}`, "utf8").digest("hex");
}

/** JSON для подписи: пустой объект → "", как в официальных клиентах. */
export function serializeWestWalletPayload(data: Record<string, unknown> | undefined): string {
  if (!data || Object.keys(data).length === 0) return "";
  return JSON.stringify(data);
}

export function westWalletHeaders(input: {
  publicKey: string;
  privateKey: string;
  payload: string;
  timestamp?: number;
}): Record<string, string> {
  const timestamp = input.timestamp ?? Math.floor(Date.now() / 1000);
  return {
    "X-API-KEY": input.publicKey,
    "X-ACCESS-TIMESTAMP": String(timestamp),
    "X-ACCESS-SIGN": signWestWalletPayload(input.privateKey, timestamp, input.payload),
    "Content-Type": "application/json",
  };
}
