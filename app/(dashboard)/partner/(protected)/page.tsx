import { requirePagePartner } from "@/lib/auth/require-partner";
import { getPartnerDashboard } from "@/lib/partners/partner-service";
import { MIN_PAYOUT_USD } from "@/lib/referral/reward";
import { getReferralCookieMaxAgeSeconds } from "@/lib/referral/referral";
import { PartnerDashboard } from "@/components/partner/partner-dashboard";

export const dynamic = "force-dynamic";

export default async function PartnerDashboardPage() {
  const partner = await requirePagePartner();
  const data = await getPartnerDashboard(partner.partnerId);

  return <PartnerDashboard
      data={data}
      minPayout={MIN_PAYOUT_USD}
      cookieDays={Math.round(getReferralCookieMaxAgeSeconds() / 86400)}
    />;
}
