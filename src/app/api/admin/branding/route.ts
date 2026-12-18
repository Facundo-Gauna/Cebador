import { eq } from "drizzle-orm";
import { media } from "@/db/schema";
import { brandingSchema } from "@/lib/branding";
import { getBranding, saveBranding } from "@/server/branding";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { HttpError, json, readJson, requireAdmin, route } from "@/server/http";

export const GET = route(async (req) => {
  const env = getEnv();
  await requireAdmin(req, env);
  return json({ branding: await getBranding(getDb(env)) });
});

export const PUT = route(async (req) => {
  const env = getEnv();
  const admin = await requireAdmin(req, env);
  const input = await readJson(req, brandingSchema);
  const db = getDb(env);
  if (input.logoMediaId) {
    const m = await db.query.media.findFirst({ where: eq(media.id, input.logoMediaId) });
    if (!m || m.status !== "ready" || m.kind !== "image") throw new HttpError(400, "El logo no terminó de subirse; probá de nuevo");
  }
  await saveBranding(db, input, admin.id);
  return json({ branding: input });
});
