import { test } from "node:test";
import assert from "node:assert/strict";
import {
  compareCities,
  localizedCityName,
  localizedCountryName,
  locationMatchesQuery,
  makeCitySlug,
  sortCitiesForDisplay,
} from "@/lib/rates/location-names";
import { calculatorCitySchema } from "@/lib/validation/city";

const kyiv = { city: "Київ", cityRu: "Киев", cityEn: "Kyiv", country: "Україна", countryRu: "Украина", countryEn: "Ukraine", exchangeCode: "KIEV" };
const uman = { city: "Умань", cityRu: null, cityEn: null, country: "Україна", countryRu: "Украина", countryEn: "Ukraine", exchangeCode: null };

test("название города и страны берётся на языке страницы, без перевода остаётся украинское", () => {
  assert.equal(localizedCityName(kyiv, "uk"), "Київ");
  assert.equal(localizedCityName(kyiv, "ru"), "Киев");
  assert.equal(localizedCityName(kyiv, "en"), "Kyiv");
  assert.equal(localizedCountryName(kyiv, "en"), "Ukraine");
  assert.equal(localizedCityName(uman, "ru"), "Умань");
  assert.equal(localizedCityName(uman, "en"), "Умань");
});

test("поиск города идёт по всем языкам и коду Obmify, без регистра и апострофов", () => {
  assert.ok(locationMatchesQuery(kyiv, "киев"));
  assert.ok(locationMatchesQuery(kyiv, "KYIV"));
  assert.ok(locationMatchesQuery(kyiv, "київ"));
  assert.ok(locationMatchesQuery(kyiv, "kie"));
  assert.ok(locationMatchesQuery(kyiv, "  "));
  assert.ok(!locationMatchesQuery(kyiv, "львів"));
  assert.ok(locationMatchesQuery({ ...uman, city: "Кам’янське" }, "кам'ян"));
});

test("порядок: меньший sortOrder выше, при равном по украинскому алфавиту", () => {
  const names = [
    { name: "Умань", sortOrder: 100 },
    { name: "Івано-Франківськ", sortOrder: 100 },
    { name: "Біла Церква", sortOrder: 100 },
    { name: "Київ", sortOrder: 10 },
  ]
    .sort(compareCities)
    .map((c) => c.name);
  assert.deepEqual(names, ["Київ", "Біла Церква", "Івано-Франківськ", "Умань"]);
});

test("страна с городом наверху списка идёт первой, остальные страны по алфавиту", () => {
  const rows = [
    { name: "Берлін", sortOrder: 100, countryId: "de", countryName: "Німеччина" },
    { name: "Дубай", sortOrder: 100, countryId: "ae", countryName: "ОАЕ" },
    { name: "Одеса", sortOrder: 100, countryId: "ua", countryName: "Україна" },
    { name: "Київ", sortOrder: 10, countryId: "ua", countryName: "Україна" },
  ];
  assert.deepEqual(
    sortCitiesForDisplay(rows).map((c) => c.name),
    ["Київ", "Одеса", "Берлін", "Дубай"],
  );
});

test("slug города в формате сида", () => {
  assert.equal(makeCitySlug("україна", "Біла Церква"), "україна-біла-церква");
  assert.equal(makeCitySlug("україна", " Кам’янське "), "україна-камянське");
});

test("форма города: пустые поля становятся null, код в верхнем регистре", () => {
  const parsed = calculatorCitySchema.parse({
    countryId: "ua",
    name: "  Мукачево ",
    nameRu: "",
    nameEn: "Mukachevo",
    exchangeCode: " mukachevo ",
    sortOrder: 100,
  });
  assert.deepEqual(parsed, {
    countryId: "ua",
    name: "Мукачево",
    nameRu: null,
    nameEn: "Mukachevo",
    exchangeCode: "MUKACHEVO",
    sortOrder: 100,
  });
  assert.equal(calculatorCitySchema.safeParse({ ...parsed, exchangeCode: "КИЇВ" }).success, false);
  assert.equal(calculatorCitySchema.safeParse({ ...parsed, name: "К" }).success, false);
  assert.equal(calculatorCitySchema.safeParse({ ...parsed, sortOrder: 1.5 }).success, false);
  assert.equal(calculatorCitySchema.safeParse({ ...parsed, sortOrder: Number.NaN }).success, false);
});
