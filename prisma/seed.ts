import {AssetCategory, PrismaClient, UserRole} from "@prisma/client";
import bcrypt from "bcryptjs";
import {currencies, locations} from "@/lib/data/calculator-mocks";

const prisma = new PrismaClient();

function resolveAssetCategory(ticker: string, category: string): AssetCategory {
    const t = ticker.toUpperCase();
    if (["USD", "EUR", "UAH", "PLN", "GBP", "CZK"].includes(t)) return AssetCategory.CASH;
    if (["WISE", "REVOLUT", "PAYPAL", "PAYONEER", "SEPA", "ZEN", "MONOBANK"].includes(t)) return AssetCategory.PAYMENT;
    if (category === "Банки" || category === "Платіжні системи") return AssetCategory.PAYMENT;
    if (category === "Валюта" && !["BTC", "ETH", "USDT", "TRX", "SOL"].includes(t)) {
        // If it's a known fiat currency in category "Валюта"
        if (["USD", "EUR", "UAH"].includes(t)) return AssetCategory.CASH;
    }
    return AssetCategory.CRYPTO;
}

async function main() {
    const email = process.env.SEED_FOUNDER_EMAIL?.trim().toLowerCase();
    const password = process.env.SEED_FOUNDER_PASSWORD;

    let founderId: string | undefined;
    if (email && password) {
        const passwordHash = await bcrypt.hash(password, 12);
        const founder = await prisma.user.upsert({
            where: {email},
            update: {name: "Founder", passwordHash, role: UserRole.FOUNDER, isActive: true},
            create: {email, name: "Founder", passwordHash, role: UserRole.FOUNDER},
        });
        founderId = founder.id;
        await prisma.systemSetting.upsert({
            where: {key: "risk_threshold_percent"},
            update: {value: 50, updatedById: founder.id},
            create: {key: "risk_threshold_percent", value: 50, updatedById: founder.id},
        });
    } else {
        console.warn("SEED_FOUNDER_EMAIL/SEED_FOUNDER_PASSWORD are not set; skipping founder seed.");
    }

    const countryByName = new Map<string, string>();
    for (const location of locations) {
        let countryId = countryByName.get(location.country);
        if (!countryId) {
            const country = await prisma.calculatorCountry.upsert({
                where: {slug: location.country.toLowerCase().replace(/\s+/g, "-")},
                update: {
                    name: location.country,
                    category: location.category,
                    iconPlaceholderColor: location.iconPlaceholderColor,
                    iconPath: location.iconPath,
                    isActive: true,
                },
                create: {
                    slug: location.country.toLowerCase().replace(/\s+/g, "-"),
                    name: location.country,
                    category: location.category,
                    iconPlaceholderColor: location.iconPlaceholderColor,
                    iconPath: location.iconPath,
                },
            });
            countryId = country.id;
            countryByName.set(location.country, country.id);
        }
        await prisma.calculatorCity.upsert({
            where: {slug: `${location.country.toLowerCase().replace(/\s+/g, "-")}-${location.city.toLowerCase().replace(/\s+/g, "-")}`},
            update: {name: location.city, countryId, isActive: true},
            create: {
                slug: `${location.country.toLowerCase().replace(/\s+/g, "-")}-${location.city.toLowerCase().replace(/\s+/g, "-")}`,
                name: location.city,
                countryId,
                // Код Obmify ставим только при создании: в админке его могли поменять.
                exchangeCode: location.exchangeCode ?? null,
            },
        });
    }

    for (const currency of currencies) {
        const assetCategory = resolveAssetCategory(currency.ticker, currency.category);
        await prisma.calculatorCurrency.upsert({
            where: {ticker: currency.ticker},
            update: {
                name: currency.name,
                category: currency.category,
                assetCategory,
                iconPlaceholderColor: currency.iconPlaceholderColor,
                iconPath: currency.iconPath,
                isActive: true,
                ...(currency.rateTicker ? {rateTicker: currency.rateTicker} : {}),
                ...(currency.network ? {network: currency.network} : {}),
            },
            // Код Obmify, лимиты и резервы задаются при создании и дальше живут в /admin/calculator.
            create: {
                ticker: currency.ticker,
                name: currency.name,
                category: currency.category,
                assetCategory,
                iconPlaceholderColor: currency.iconPlaceholderColor,
                iconPath: currency.iconPath,
                rateTicker: currency.rateTicker ?? null,
                network: currency.network ?? null,
                exchangeCode: currency.exchangeCode ?? null,
            },
        });
    }

    // Seed default calculator commission mode and base 4 categories
    await prisma.systemSetting.upsert({
        where: {key: "calculator_commission_mode"},
        update: {},
        create: {
            key: "calculator_commission_mode",
            value: "categories_v2",
            updatedById: founderId ?? (await prisma.user.findFirst())?.id ?? "system",
        },
    });

    const defaultCategoryRates = {
        CRYPTO_TO_CASH: 1.5,
        CASH_TO_CRYPTO: 2.0,
        CRYPTO_PAYMENT: 2.5,
        PAYMENT_TO_CRYPTO: 3.5,
        CRYPTO_TO_CRYPTO: 0.5,
    };

    await prisma.systemSetting.upsert({
        where: {key: "calculator_base_categories"},
        update: {},
        create: {
            key: "calculator_base_categories",
            value: defaultCategoryRates,
            updatedById: founderId ?? (await prisma.user.findFirst())?.id ?? "system",
        },
    });

    await prisma.partner.upsert({
        where: {code: "obmify"},
        update: {
            name: "Obmify",
            commissionModel: "PERCENT_OF_PROFIT",
            commissionPercent: 25,
            isActive: true,
        },
        create: {
            code: "obmify",
            name: "Obmify",
            commissionModel: "PERCENT_OF_PROFIT",
            commissionPercent: 25,
            isActive: true,
        },
    });

    if (founderId) {
        console.info("Seeded founder, calculator currencies, countries and cities.");
    } else {
        console.info("Seeded calculator currencies, countries and cities.");
    }
}

main().finally(() => prisma.$disconnect());
