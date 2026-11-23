import { PrismaClient, UserRole } from "@prisma/client";
import bcrypt from "bcryptjs";
import { currencies, locations } from "../lib/data/calculator-mocks";

const prisma = new PrismaClient();

async function main() {
  const email = process.env.SEED_FOUNDER_EMAIL?.trim().toLowerCase();
  const password = process.env.SEED_FOUNDER_PASSWORD;

  let founderId: string | undefined;
  if (email && password) {
    const passwordHash = await bcrypt.hash(password, 12);
    const founder = await prisma.user.upsert({
      where: { email },
      update: { name: "Founder", passwordHash, role: UserRole.FOUNDER, isActive: true },
      create: { email, name: "Founder", passwordHash, role: UserRole.FOUNDER },
    });
    founderId = founder.id;
    await prisma.systemSetting.upsert({
      where: { key: "risk_threshold_percent" },
      update: { value: 50, updatedById: founder.id },
      create: { key: "risk_threshold_percent", value: 50, updatedById: founder.id },
    });
  } else {
    console.warn("SEED_FOUNDER_EMAIL/SEED_FOUNDER_PASSWORD are not set; skipping founder seed.");
  }

  const countryByName = new Map<string, string>();
  for (const location of locations) {
    let countryId = countryByName.get(location.country);
    if (!countryId) {
      const country = await prisma.calculatorCountry.upsert({
        where: { slug: location.country.toLowerCase().replace(/\s+/g, "-") },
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
      where: { slug: `${location.country.toLowerCase().replace(/\s+/g, "-")}-${location.city.toLowerCase().replace(/\s+/g, "-")}` },
      update: { name: location.city, countryId, isActive: true },
      create: {
        slug: `${location.country.toLowerCase().replace(/\s+/g, "-")}-${location.city.toLowerCase().replace(/\s+/g, "-")}`,
        name: location.city,
        countryId,
      },
    });
  }

  for (const currency of currencies) {
    await prisma.calculatorCurrency.upsert({
      where: { ticker: currency.ticker },
      update: {
        name: currency.name,
        category: currency.category,
        iconPlaceholderColor: currency.iconPlaceholderColor,
        iconPath: currency.iconPath,
        isActive: true,
      },
      create: {
        ticker: currency.ticker,
        name: currency.name,
        category: currency.category,
        iconPlaceholderColor: currency.iconPlaceholderColor,
        iconPath: currency.iconPath,
      },
    });
  }

  if (founderId) {
    console.info("Seeded founder, calculator currencies, countries and cities.");
  } else {
    console.info("Seeded calculator currencies, countries and cities.");
  }
}

main().finally(() => prisma.$disconnect());
