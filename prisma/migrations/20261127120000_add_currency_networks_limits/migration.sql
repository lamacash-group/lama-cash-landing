-- AlterTable
ALTER TABLE "calculator_currencies" ADD COLUMN "rate_ticker" TEXT,
ADD COLUMN "network" TEXT,
ADD COLUMN "exchange_code" TEXT,
ADD COLUMN "min_amount" DECIMAL(30,12),
ADD COLUMN "max_amount" DECIMAL(30,12),
ADD COLUMN "reserve" DECIMAL(30,12);

-- AlterTable
ALTER TABLE "calculator_cities" ADD COLUMN "exchange_code" TEXT;

-- CreateIndex
CREATE UNIQUE INDEX "calculator_currencies_exchange_code_key" ON "calculator_currencies"("exchange_code");

-- CreateIndex
CREATE UNIQUE INDEX "calculator_cities_exchange_code_key" ON "calculator_cities"("exchange_code");

-- Data: USDT превращается в USDT TRC20. Правила комиссий остаются на той же строке (id не меняется).
-- USDT ERC20 создаёт сид отдельной позицией.
UPDATE "calculator_currencies"
SET "ticker" = 'USDTTRC20', "rate_ticker" = 'USDT', "network" = 'TRC20', "name" = 'Tether TRC20'
WHERE "ticker" = 'USDT'
  AND NOT EXISTS (SELECT 1 FROM "calculator_currencies" WHERE "ticker" = 'USDTTRC20');

-- Data: коды Obmify/BestChange для известных позиций
UPDATE "calculator_currencies" SET "exchange_code" = 'USDTTRC20' WHERE "ticker" = 'USDTTRC20';
UPDATE "calculator_currencies" SET "exchange_code" = 'BTC' WHERE "ticker" = 'BTC';
UPDATE "calculator_currencies" SET "exchange_code" = 'ETH' WHERE "ticker" = 'ETH';
UPDATE "calculator_currencies" SET "exchange_code" = 'TRX' WHERE "ticker" = 'TRX';
UPDATE "calculator_currencies" SET "exchange_code" = 'CASHUSD' WHERE "ticker" = 'USD';
UPDATE "calculator_currencies" SET "exchange_code" = 'CASHEUR' WHERE "ticker" = 'EUR';
UPDATE "calculator_currencies" SET "exchange_code" = 'CASHUAH' WHERE "ticker" = 'UAH';

UPDATE "calculator_cities" SET "exchange_code" = 'KIEV' WHERE "name" = 'Київ';
UPDATE "calculator_cities" SET "exchange_code" = 'ODESSA' WHERE "name" = 'Одеса';
UPDATE "calculator_cities" SET "exchange_code" = 'KHARKOV' WHERE "name" = 'Харків';
UPDATE "calculator_cities" SET "exchange_code" = 'LVOV' WHERE "name" = 'Львів';
UPDATE "calculator_cities" SET "exchange_code" = 'DNEPR' WHERE "name" = 'Дніпро';
UPDATE "calculator_cities" SET "exchange_code" = 'WARSAW' WHERE "name" = 'Варшава';
UPDATE "calculator_cities" SET "exchange_code" = 'BERLIN' WHERE "name" = 'Берлін';
UPDATE "calculator_cities" SET "exchange_code" = 'NEWYORK' WHERE "name" = 'Нью-Йорк';
UPDATE "calculator_cities" SET "exchange_code" = 'DUBAI' WHERE "name" = 'Дубай';
