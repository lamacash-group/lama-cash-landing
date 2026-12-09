import { z } from "zod";

/** Пустое поле формы → null: название на ru/en и код необязательны. */
const optionalName = z
  .string()
  .trim()
  .max(60, "Название не длиннее 60 символов")
  .nullable()
  .transform((value) => value || null);

export const calculatorCitySchema = z.object({
  countryId: z.string().trim().min(1, "Выберите страну").max(64),
  name: z.string().trim().min(2, "Укажите название по-украински").max(60, "Название не длиннее 60 символов"),
  nameRu: optionalName,
  nameEn: optionalName,
  /** Код города из справочника BestChange (KIEV, VINN), https://www.bestchange.ru/wiki/rates.html. Без кода наличные в этом городе не попадают в фид. */
  exchangeCode: z
    .string()
    .trim()
    .toUpperCase()
    .nullable()
    .transform((value) => value || null)
    .refine((value) => value === null || /^[A-Z0-9_-]{2,32}$/.test(value), "Код: латиница, цифры, _ или -, от 2 до 32 символов"),
  sortOrder: z.number().int("Порядок: целое число").min(0, "Порядок от 0 до 9999").max(9999, "Порядок от 0 до 9999"),
});

export const calculatorCityIdSchema = z.string().trim().min(1).max(64);

export type CalculatorCityInput = z.infer<typeof calculatorCitySchema>;
