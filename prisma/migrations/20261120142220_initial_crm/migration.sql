-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('MANAGER', 'FOUNDER');

-- CreateEnum
CREATE TYPE "RequestStatus" AS ENUM ('NEW', 'IN_PROGRESS', 'COMPLETED', 'REJECTED');

-- CreateEnum
CREATE TYPE "AmlStatus" AS ENUM ('NOT_CHECKED', 'PENDING', 'CLEAR', 'REVIEW', 'HIGH_RISK', 'ERROR');

-- CreateTable
CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'MANAGER',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "session_version" INTEGER NOT NULL DEFAULT 0,
    "last_login_at" TIMESTAMP(3),
    "blocked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "exchange_requests" (
    "id" TEXT NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    "status" "RequestStatus" NOT NULL DEFAULT 'NEW',
    "give_amount" DECIMAL(30,12) NOT NULL,
    "give_currency" TEXT NOT NULL,
    "get_amount" DECIMAL(30,12) NOT NULL,
    "get_currency" TEXT NOT NULL,
    "location_country" TEXT,
    "location_city" TEXT,
    "rate_value" DECIMAL(30,12) NOT NULL,
    "rate_snapshot" JSONB NOT NULL,
    "rate_captured_at" TIMESTAMP(3) NOT NULL,
    "telegram_username" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "idempotency_key" TEXT,
    "wallet_address" TEXT,
    "wallet_asset" TEXT,
    "wallet_network" TEXT,
    "comment" TEXT,
    "manager_notes" TEXT,
    "aml_status" "AmlStatus" NOT NULL DEFAULT 'NOT_CHECKED',
    "aml_risk_percent" DECIMAL(7,4),
    "aml_provider" TEXT,
    "aml_checked_at" TIMESTAMP(3),
    "assigned_to_id" TEXT,
    "requires_attention" BOOLEAN NOT NULL DEFAULT false,
    "attention_reasons" JSONB NOT NULL DEFAULT '[]',
    "rejection_reason" TEXT,
    "founder_override_by_id" TEXT,
    "founder_override_at" TIMESTAMP(3),
    "founder_override_reason" TEXT,

    CONSTRAINT "exchange_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_settings" (
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "updated_by_id" TEXT NOT NULL,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "system_settings_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "aml_checks" (
    "id" TEXT NOT NULL,
    "request_id" TEXT NOT NULL,
    "provider" TEXT NOT NULL,
    "status" "AmlStatus" NOT NULL,
    "risk_percent" DECIMAL(7,4),
    "wallet_address" TEXT,
    "asset" TEXT,
    "network" TEXT,
    "provider_reference" TEXT,
    "raw_result" JSONB,
    "error_code" TEXT,
    "checked_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "aml_checks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" TEXT NOT NULL,
    "actor_user_id" TEXT,
    "action" TEXT NOT NULL,
    "entity_type" TEXT NOT NULL,
    "entity_id" TEXT,
    "before" JSONB,
    "after" JSONB,
    "metadata" JSONB,
    "ip_hash" TEXT,
    "user_agent" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "users_role_is_active_idx" ON "users"("role", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "exchange_requests_idempotency_key_key" ON "exchange_requests"("idempotency_key");

-- CreateIndex
CREATE INDEX "exchange_requests_status_created_at_idx" ON "exchange_requests"("status", "created_at");

-- CreateIndex
CREATE INDEX "exchange_requests_requires_attention_created_at_idx" ON "exchange_requests"("requires_attention", "created_at");

-- CreateIndex
CREATE INDEX "exchange_requests_assigned_to_id_status_idx" ON "exchange_requests"("assigned_to_id", "status");

-- CreateIndex
CREATE INDEX "aml_checks_request_id_created_at_idx" ON "aml_checks"("request_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_entity_type_entity_id_created_at_idx" ON "audit_logs"("entity_type", "entity_id", "created_at");

-- CreateIndex
CREATE INDEX "audit_logs_actor_user_id_created_at_idx" ON "audit_logs"("actor_user_id", "created_at");

-- AddForeignKey
ALTER TABLE "exchange_requests" ADD CONSTRAINT "exchange_requests_assigned_to_id_fkey" FOREIGN KEY ("assigned_to_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "exchange_requests" ADD CONSTRAINT "exchange_requests_founder_override_by_id_fkey" FOREIGN KEY ("founder_override_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aml_checks" ADD CONSTRAINT "aml_checks_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "exchange_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "aml_checks" ADD CONSTRAINT "aml_checks_checked_by_id_fkey" FOREIGN KEY ("checked_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
