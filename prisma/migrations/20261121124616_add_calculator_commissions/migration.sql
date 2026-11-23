-- CreateEnum
CREATE TYPE "CommissionSide" AS ENUM ('GIVE', 'GET');

-- CreateTable
CREATE TABLE "calculator_currencies" (
    "id" TEXT NOT NULL,
    "ticker" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "icon_placeholder_color" TEXT NOT NULL,
    "icon_path" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "calculator_currencies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calculator_countries" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "icon_placeholder_color" TEXT NOT NULL,
    "icon_path" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "calculator_countries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "calculator_cities" (
    "id" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "country_id" TEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "calculator_cities_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "commission_rules" (
    "id" TEXT NOT NULL,
    "scope_key" TEXT NOT NULL,
    "currency_id" TEXT NOT NULL,
    "country_id" TEXT,
    "city_id" TEXT,
    "side" "CommissionSide" NOT NULL,
    "give_currency_id" TEXT,
    "get_currency_id" TEXT,
    "fee_percent" DECIMAL(7,2) NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" TEXT,
    "updated_by_id" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "commission_rules_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "calculator_currencies_ticker_key" ON "calculator_currencies"("ticker");

-- CreateIndex
CREATE INDEX "calculator_currencies_is_active_ticker_idx" ON "calculator_currencies"("is_active", "ticker");

-- CreateIndex
CREATE UNIQUE INDEX "calculator_countries_slug_key" ON "calculator_countries"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "calculator_countries_name_key" ON "calculator_countries"("name");

-- CreateIndex
CREATE INDEX "calculator_countries_is_active_name_idx" ON "calculator_countries"("is_active", "name");

-- CreateIndex
CREATE UNIQUE INDEX "calculator_cities_slug_key" ON "calculator_cities"("slug");

-- CreateIndex
CREATE INDEX "calculator_cities_country_id_is_active_name_idx" ON "calculator_cities"("country_id", "is_active", "name");

-- CreateIndex
CREATE UNIQUE INDEX "calculator_cities_country_id_name_key" ON "calculator_cities"("country_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "commission_rules_scope_key_key" ON "commission_rules"("scope_key");

-- CreateIndex
CREATE INDEX "commission_rules_is_active_currency_id_side_idx" ON "commission_rules"("is_active", "currency_id", "side");

-- CreateIndex
CREATE INDEX "commission_rules_country_id_city_id_is_active_idx" ON "commission_rules"("country_id", "city_id", "is_active");

-- AddForeignKey
ALTER TABLE "calculator_cities" ADD CONSTRAINT "calculator_cities_country_id_fkey" FOREIGN KEY ("country_id") REFERENCES "calculator_countries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_currency_id_fkey" FOREIGN KEY ("currency_id") REFERENCES "calculator_currencies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_country_id_fkey" FOREIGN KEY ("country_id") REFERENCES "calculator_countries"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_city_id_fkey" FOREIGN KEY ("city_id") REFERENCES "calculator_cities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_give_currency_id_fkey" FOREIGN KEY ("give_currency_id") REFERENCES "calculator_currencies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_get_currency_id_fkey" FOREIGN KEY ("get_currency_id") REFERENCES "calculator_currencies"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "commission_rules" ADD CONSTRAINT "commission_rules_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
