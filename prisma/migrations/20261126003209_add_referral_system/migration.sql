-- CreateEnum
CREATE TYPE "PartnerCommissionModel" AS ENUM ('PERCENT_OF_VOLUME', 'PERCENT_OF_PROFIT');

-- AlterTable
ALTER TABLE "exchange_requests" ADD COLUMN     "partner_commission_model" "PartnerCommissionModel",
ADD COLUMN     "partner_commission_percent" DECIMAL(5,2),
ADD COLUMN     "partner_id" TEXT,
ADD COLUMN     "partner_reward_amount" DECIMAL(18,8),
ADD COLUMN     "referral_code" TEXT;

-- CreateTable
CREATE TABLE "partners" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "email" TEXT,
    "password_hash" TEXT,
    "commission_model" "PartnerCommissionModel" NOT NULL DEFAULT 'PERCENT_OF_PROFIT',
    "commission_percent" DECIMAL(5,2) NOT NULL DEFAULT 25.00,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "partners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "referral_clicks" (
    "id" TEXT NOT NULL,
    "partner_id" TEXT NOT NULL,
    "ref_code" TEXT NOT NULL,
    "landing_path" TEXT NOT NULL,
    "ip_hash" TEXT,
    "user_agent" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "referral_clicks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "partners_code_key" ON "partners"("code");

-- CreateIndex
CREATE UNIQUE INDEX "partners_email_key" ON "partners"("email");

-- CreateIndex
CREATE INDEX "referral_clicks_partner_id_created_at_idx" ON "referral_clicks"("partner_id", "created_at");

-- CreateIndex
CREATE INDEX "exchange_requests_partner_id_created_at_idx" ON "exchange_requests"("partner_id", "created_at");

-- AddForeignKey
ALTER TABLE "exchange_requests" ADD CONSTRAINT "exchange_requests_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "referral_clicks" ADD CONSTRAINT "referral_clicks_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE CASCADE ON UPDATE CASCADE;
