-- AlterTable
ALTER TABLE "calculator_countries" ADD COLUMN     "name_en" TEXT,
ADD COLUMN     "name_ru" TEXT;

-- AlterTable
ALTER TABLE "calculator_cities" ADD COLUMN     "name_en" TEXT,
ADD COLUMN     "name_ru" TEXT,
ADD COLUMN     "sort_order" INTEGER NOT NULL DEFAULT 100;

-- Названия на ru/en для стран и городов, которые уже были в сиде. Новые города менеджер заводит в /admin/cities.
UPDATE "calculator_countries" AS c SET "name_ru" = v.ru, "name_en" = v.en
FROM (VALUES
    ('Україна', 'Украина', 'Ukraine'),
    ('Польща', 'Польша', 'Poland'),
    ('Німеччина', 'Германия', 'Germany'),
    ('США', 'США', 'USA'),
    ('ОАЕ', 'ОАЭ', 'UAE')
) AS v(uk, ru, en)
WHERE c."name" = v.uk AND c."name_ru" IS NULL AND c."name_en" IS NULL;

UPDATE "calculator_cities" AS c SET "name_ru" = v.ru, "name_en" = v.en
FROM (VALUES
    ('Київ', 'Киев', 'Kyiv'),
    ('Одеса', 'Одесса', 'Odesa'),
    ('Харків', 'Харьков', 'Kharkiv'),
    ('Львів', 'Львов', 'Lviv'),
    ('Дніпро', 'Днепр', 'Dnipro'),
    ('Варшава', 'Варшава', 'Warsaw'),
    ('Берлін', 'Берлин', 'Berlin'),
    ('Нью-Йорк', 'Нью-Йорк', 'New York'),
    ('Дубай', 'Дубай', 'Dubai')
) AS v(uk, ru, en)
WHERE c."name" = v.uk AND c."name_ru" IS NULL AND c."name_en" IS NULL;

-- Киев первым в списке, остальные по алфавиту
UPDATE "calculator_cities" SET "sort_order" = 10 WHERE "name" = 'Київ';
