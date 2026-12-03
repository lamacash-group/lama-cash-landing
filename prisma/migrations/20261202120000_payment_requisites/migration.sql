-- AlterTable
ALTER TABLE "exchange_requests" ADD COLUMN     "payment_account" TEXT,
ADD COLUMN     "payment_holder" TEXT,
ADD COLUMN     "payment_instructions" TEXT,
ADD COLUMN     "payment_requisite_id" TEXT;

-- CreateTable
CREATE TABLE "payment_requisites" (
    "id" TEXT NOT NULL,
    "currency_id" TEXT NOT NULL,
    "account" TEXT NOT NULL,
    "holder_name" TEXT,
    "instructions" TEXT,
    "label" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "times_assigned" INTEGER NOT NULL DEFAULT 0,
    "last_assigned_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payment_requisites_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payment_requisites_currency_id_is_active_idx" ON "payment_requisites"("currency_id", "is_active");

-- AddForeignKey
ALTER TABLE "exchange_requests" ADD CONSTRAINT "exchange_requests_payment_requisite_id_fkey" FOREIGN KEY ("payment_requisite_id") REFERENCES "payment_requisites"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_requisites" ADD CONSTRAINT "payment_requisites_currency_id_fkey" FOREIGN KEY ("currency_id") REFERENCES "calculator_currencies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

