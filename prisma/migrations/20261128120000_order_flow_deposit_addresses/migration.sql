-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "RequestStatus" ADD VALUE 'AWAITING_PAYMENT';
ALTER TYPE "RequestStatus" ADD VALUE 'PAYMENT_CHECK';
ALTER TYPE "RequestStatus" ADD VALUE 'CANCELLED';
ALTER TYPE "RequestStatus" ADD VALUE 'EXPIRED';

-- AlterTable
ALTER TABLE "calculator_currencies" ADD COLUMN     "feed_params" TEXT[] DEFAULT ARRAY[]::TEXT[];

-- AlterTable
ALTER TABLE "exchange_requests" ADD COLUMN     "cancelled_at" TIMESTAMP(3),
ADD COLUMN     "client_paid_at" TIMESTAMP(3),
ADD COLUMN     "client_tx_hash" TEXT,
ADD COLUMN     "deposit_address" TEXT,
ADD COLUMN     "deposit_address_id" TEXT,
ADD COLUMN     "deposit_memo" TEXT,
ADD COLUMN     "deposit_network" TEXT,
ADD COLUMN     "expires_at" TIMESTAMP(3),
ADD COLUMN     "get_category" "AssetCategory",
ADD COLUMN     "give_category" "AssetCategory",
ADD COLUMN     "number" SERIAL NOT NULL,
ADD COLUMN     "payment_confirmed_at" TIMESTAMP(3),
ADD COLUMN     "public_token" TEXT,
ADD COLUMN     "recipient_account" TEXT,
ADD COLUMN     "recipient_name" TEXT,
ADD COLUMN     "wallet_memo" TEXT;

-- CreateTable
CREATE TABLE "deposit_addresses" (
    "id" TEXT NOT NULL,
    "network" TEXT NOT NULL,
    "address" TEXT NOT NULL,
    "memo" TEXT,
    "label" TEXT,
    "is_reusable" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "locked_by_request_id" TEXT,
    "times_assigned" INTEGER NOT NULL DEFAULT 0,
    "last_assigned_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deposit_addresses_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "deposit_addresses_locked_by_request_id_key" ON "deposit_addresses"("locked_by_request_id");

-- CreateIndex
CREATE INDEX "deposit_addresses_network_is_active_is_reusable_idx" ON "deposit_addresses"("network", "is_active", "is_reusable");

-- CreateIndex
CREATE UNIQUE INDEX "deposit_addresses_network_address_key" ON "deposit_addresses"("network", "address");

-- CreateIndex
CREATE UNIQUE INDEX "exchange_requests_number_key" ON "exchange_requests"("number");

-- CreateIndex
CREATE UNIQUE INDEX "exchange_requests_public_token_key" ON "exchange_requests"("public_token");

-- CreateIndex
CREATE INDEX "exchange_requests_status_expires_at_idx" ON "exchange_requests"("status", "expires_at");

-- AddForeignKey
ALTER TABLE "exchange_requests" ADD CONSTRAINT "exchange_requests_deposit_address_id_fkey" FOREIGN KEY ("deposit_address_id") REFERENCES "deposit_addresses"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- Номера заявок для клиентов начинаются с 1001, чтобы не выглядеть «первой заявкой сервиса».
SELECT setval(
  pg_get_serial_sequence('exchange_requests', 'number'),
  GREATEST(1000, (SELECT COALESCE(MAX("number"), 0) FROM "exchange_requests"))
);
