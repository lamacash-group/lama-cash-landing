-- CreateEnum
CREATE TYPE "DepositAddressSource" AS ENUM ('MANUAL', 'WESTWALLET', 'WESTWALLET_MOCK');

-- CreateEnum
CREATE TYPE "DepositMatchResult" AS ENUM ('PENDING', 'MATCHED', 'UNDERPAID', 'OVERPAID', 'LATE', 'UNKNOWN_ADDRESS', 'INSPECTION');

-- AlterTable
ALTER TABLE "deposit_addresses" ADD COLUMN     "external_currency" TEXT,
ADD COLUMN     "external_label" TEXT,
ADD COLUMN     "last_checked_at" TIMESTAMP(3),
ADD COLUMN     "source" "DepositAddressSource" NOT NULL DEFAULT 'MANUAL';

-- CreateTable
CREATE TABLE "deposit_transactions" (
    "id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "external_id" TEXT NOT NULL,
    "request_id" TEXT,
    "deposit_address_id" TEXT,
    "address" TEXT NOT NULL,
    "memo" TEXT,
    "currency" TEXT NOT NULL,
    "amount" DECIMAL(30,12) NOT NULL,
    "fee" DECIMAL(30,12),
    "status" TEXT NOT NULL,
    "confirmations" INTEGER NOT NULL DEFAULT 0,
    "tx_hash" TEXT,
    "match_result" "DepositMatchResult" NOT NULL DEFAULT 'PENDING',
    "raw" JSONB NOT NULL,
    "first_seen_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),
    "reviewed_at" TIMESTAMP(3),
    "reviewed_by_id" TEXT,
    "review_note" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "deposit_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "deposit_transactions_request_id_created_at_idx" ON "deposit_transactions"("request_id", "created_at");

-- CreateIndex
CREATE INDEX "deposit_transactions_match_result_reviewed_at_idx" ON "deposit_transactions"("match_result", "reviewed_at");

-- CreateIndex
CREATE INDEX "deposit_transactions_address_idx" ON "deposit_transactions"("address");

-- CreateIndex
CREATE UNIQUE INDEX "deposit_transactions_provider_external_id_key" ON "deposit_transactions"("provider", "external_id");

-- CreateIndex
CREATE UNIQUE INDEX "deposit_addresses_external_label_key" ON "deposit_addresses"("external_label");

-- CreateIndex
CREATE INDEX "deposit_addresses_source_external_currency_is_active_idx" ON "deposit_addresses"("source", "external_currency", "is_active");

-- AddForeignKey
ALTER TABLE "deposit_transactions" ADD CONSTRAINT "deposit_transactions_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "exchange_requests"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deposit_transactions" ADD CONSTRAINT "deposit_transactions_deposit_address_id_fkey" FOREIGN KEY ("deposit_address_id") REFERENCES "deposit_addresses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "deposit_transactions" ADD CONSTRAINT "deposit_transactions_reviewed_by_id_fkey" FOREIGN KEY ("reviewed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

