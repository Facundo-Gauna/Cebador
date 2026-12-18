import { eq } from "drizzle-orm";
import { settings } from "@/db/schema";
import { brandingSchema, DEFAULT_BRANDING, type Branding } from "@/lib/branding";
import type { DB } from "./db";

const KEY = "branding";

export async function getBranding(db: DB): Promise<Branding> {
  const row = await db.query.settings.findFirst({ where: eq(settings.key, KEY) });
  const parsed = brandingSchema.safeParse(row?.value ?? {});
  return parsed.success ? parsed.data : DEFAULT_BRANDING;
}

export async function saveBranding(db: DB, value: Branding, by: string): Promise<void> {
  await db
    .insert(settings)
    .values({ key: KEY, value, updatedBy: by, updatedAt: new Date() })
    .onConflictDoUpdate({ target: settings.key, set: { value, updatedBy: by, updatedAt: new Date() } });
}
