/**
 * Проверка живого API WestWallet dev-ключом (белый список = ваш IP). БД не трогает.
 *
 *   npm run westwallet:check                      # GET /wallet/currencies_data: какие тикеры принимаются
 *   npm run westwallet:check -- transactions      # последние 10 входящих (сырой ответ + разбор)
 *   npm run westwallet:check -- tx <id>           # одна транзакция по id
 *   npm run westwallet:check -- generate USDTTRC  # сгенерировать адрес (бесплатно, без ipn_url)
 *
 * Нужны WESTWALLET_PUBLIC_KEY и WESTWALLET_PRIVATE_KEY в .env.local; WESTWALLET_PROXY_URL — если ходите через прокси.
 * Цель — сверить формат ответов с lib/payments/westwallet/api.ts до включения WESTWALLET_MODE=live.
 */
import { LiveWestWalletClient } from "../lib/payments/westwallet/api";
import { resolveWestWalletConfig } from "../lib/payments/westwallet/config";
import { DEFAULT_WESTWALLET_TICKERS } from "../lib/payments/westwallet/currencies";
import { WESTWALLET_MIN_RECEIVE } from "../lib/payments/westwallet/min-deposit";
import { describeWestWalletError } from "../lib/payments/westwallet/types";

async function main() {
  const config = resolveWestWalletConfig({ ...process.env, WESTWALLET_MODE: "live" }, "development");
  if (!config.publicKey || !config.privateKey) {
    console.error("Задайте WESTWALLET_PUBLIC_KEY и WESTWALLET_PRIVATE_KEY в .env.local");
    process.exit(1);
  }
  const client = new LiveWestWalletClient({
    apiUrl: config.apiUrl,
    publicKey: config.publicKey,
    privateKey: config.privateKey,
    proxyUrl: config.proxyUrl,
    timeoutMs: config.timeoutMs,
  });
  const [command = "currencies", arg] = process.argv.slice(2);
  console.log(`API ${config.apiUrl}${config.proxyUrl ? " через прокси" : " напрямую"}\n`);

  if (command === "currencies") {
    const currencies = await client.getCurrenciesData();
    const active = new Set(currencies.filter((c) => c.receiveActive).flatMap((c) => c.tickers));
    console.table(currencies.map((c) => ({ tickers: c.tickers.join(","), name: c.name, minReceive: c.minReceive, destTag: c.requireDestTag, receive: c.receiveActive })));
    console.log("\nНаша таблица тикеров (lib/payments/westwallet/currencies.ts):");
    console.table(Object.entries(DEFAULT_WESTWALLET_TICKERS).map(([key, ticker]) => ({ key, ticker, accepted: active.has(ticker) })));
    const minMismatches = currencies.filter((c) => c.receiveActive).flatMap((c) =>
      c.tickers
        .filter((t) => c.minReceive !== null && Number(WESTWALLET_MIN_RECEIVE[t.toUpperCase()]) !== Number(c.minReceive))
        .map((t) => ({ ticker: t, api: c.minReceive, ours: WESTWALLET_MIN_RECEIVE[t.toUpperCase()] ?? "нет" })),
    );
    if (minMismatches.length) {
      console.log("\n⚠ min_receive расходится с WESTWALLET_MIN_RECEIVE (lib/payments/westwallet/min-deposit.ts), обновите таблицу:");
      console.table(minMismatches);
    } else {
      console.log("\nmin_receive совпадает с WESTWALLET_MIN_RECEIVE (lib/payments/westwallet/min-deposit.ts).");
    }
    if (currencies[0]) console.log("\nСырой первый элемент:", JSON.stringify(currencies[0].raw, null, 2));
  } else if (command === "transactions") {
    const list = await client.listTransactions({ type: "receive", order: "desc", limit: 10 });
    console.table(list.map((tx) => ({ id: tx.id, currency: tx.currency, amount: tx.amount, status: tx.status, conf: tx.confirmations, label: tx.label, address: tx.address })));
    if (list[0]) console.log("\nСырой первый элемент:", JSON.stringify(list[0].raw, null, 2));
  } else if (command === "tx" && arg) {
    console.log(JSON.stringify(await client.getTransaction({ id: arg }), null, 2));
  } else if (command === "generate" && arg) {
    console.log(JSON.stringify(await client.generateAddress({ currency: arg.toUpperCase(), label: `check${Date.now().toString(36)}` }), null, 2));
  } else {
    console.error("Команды: currencies | transactions | tx <id> | generate <TICKER>");
    process.exit(1);
  }
}

main().catch((error) => {
  console.error("Ошибка:", describeWestWalletError(error), error instanceof Error && error.name !== "WestWalletApiError" ? error : "");
  process.exit(1);
});
