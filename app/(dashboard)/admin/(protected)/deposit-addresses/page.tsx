import { requirePageFounder } from "@/lib/auth/require-staff";
import { db } from "@/lib/db";
import { DepositAddressesManagement } from "@/components/admin/deposit-addresses-management";
import { WestWalletPoolPanel, type WestWalletPoolView } from "@/components/admin/westwallet-pool-panel";
import { getWestWalletClient, getWestWalletConfig } from "@/lib/payments/westwallet/client";
import { getPoolStats } from "@/lib/payments/westwallet/pool";
import { describeWestWalletError } from "@/lib/payments/westwallet/types";

async function loadWestWalletView(): Promise<WestWalletPoolView> {
  const config = getWestWalletConfig();
  const { stats } = await getPoolStats();
  let remote: WestWalletPoolView["remote"] = null;
  const client = getWestWalletClient();
  if (client && config.mode === "live") {
    try {
      const currencies = await client.getCurrenciesData();
      remote = { active: currencies.filter((c) => c.receiveActive).flatMap((c) => c.tickers), error: null };
    } catch (error) {
      remote = { active: [], error: describeWestWalletError(error) };
    }
  }
  return {
    mode: config.mode,
    ready: config.ready,
    issues: config.issues,
    proxy: Boolean(config.proxyUrl),
    ipn: config.ipnSecrets.length > 0,
    minFree: config.poolMinFree,
    target: config.poolTarget,
    tolerancePercent: config.tolerancePercent,
    stats,
    remote,
  };
}

export const dynamic = "force-dynamic";

export default async function AdminDepositAddressesPage() {
  await requirePageFounder();
  const [addresses, westwallet] = await Promise.all([db.depositAddress.findMany({
    orderBy: [{ source: "asc" }, { network: "asc" }, { isReusable: "asc" }, { createdAt: "asc" }],
    include: { requests: { select: { id: true, number: true, status: true }, orderBy: { createdAt: "desc" }, take: 1 } },
  }), loadWestWalletView()]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-white">Адреса депозита</h1>
        <p className="mt-1 max-w-3xl text-sm text-neutral-400">
          На эти адреса клиенты отправляют крипту. Одноразовый адрес выдаётся одной заявке и обратно в пул сам не возвращается,
          поэтому платёж однозначно связан с заявкой. Общий адрес выдаётся всем подряд, когда одноразовых в сети нет:
          он подходит для тестов, но платежи на нём оператор сверяет по сумме и TXID. Если адреса для сети нет совсем,
          заявка создаётся без него, и реквизиты клиенту отправляет оператор.
        </p>
      </div>
      <WestWalletPoolPanel view={westwallet} />
      <DepositAddressesManagement
        addresses={addresses.map((address) => ({
          id: address.id,
          network: address.network,
          address: address.address,
          memo: address.memo,
          label: address.label,
          isReusable: address.isReusable,
          source: address.source,
          externalCurrency: address.externalCurrency,
          isActive: address.isActive,
          timesAssigned: address.timesAssigned,
          lastAssignedAt: address.lastAssignedAt?.toISOString() ?? null,
          lockedByRequestId: address.lockedByRequestId,
          lastRequest: address.requests[0] ?? null,
        }))}
      />
    </div>
  );
}
