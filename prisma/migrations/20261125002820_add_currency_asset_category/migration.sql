-- CreateEnum
CREATE TYPE "AssetCategory" AS ENUM ('CRYPTO', 'CASH', 'PAYMENT');

-- AlterTable
ALTER TABLE "calculator_currencies" ADD COLUMN     "asset_category" "AssetCategory" NOT NULL DEFAULT 'CRYPTO';
