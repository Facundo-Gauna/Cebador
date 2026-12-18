import { z } from "zod";

export const clientSchema = z.object({
  name: z.string().trim().min(1, "Poné el nombre del cliente").max(200),
  company: z.string().trim().max(200).default(""),
  email: z.union([z.literal(""), z.string().trim().toLowerCase().email("Email inválido")]).default(""),
  phone: z.string().trim().max(60).default(""),
  notes: z.string().max(4000).default(""),
});
export type ClientInput = z.input<typeof clientSchema>;
