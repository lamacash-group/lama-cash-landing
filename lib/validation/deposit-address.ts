import { z } from "zod";
import { isValidAddress } from "@/lib/requests/payout-details";

export const createDepositAddressSchema = z
  .object({
    network: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{2,20}$/, "Сеть: латиница и цифры, например TRC20"),
    address: z.string().trim().min(20, "Слишком короткий адрес").max(128),
    memo: z.string().trim().max(64).nullable().transform((value) => value || null),
    label: z.string().trim().max(80).nullable().transform((value) => value || null),
    isReusable: z.boolean(),
  })
  .refine((value) => isValidAddress(value.network, value.address), {
    message: "Адрес не похож на адрес этой сети",
    path: ["address"],
  });

export const depositAddressIdSchema = z.string().trim().min(1).max(64);
