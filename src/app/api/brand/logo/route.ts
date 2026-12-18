import { eq } from "drizzle-orm";
import { media } from "@/db/schema";
import { getBranding } from "@/server/branding";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { HttpError, route } from "@/server/http";
import { presignGet } from "@/server/storage";

/** The business logo, public on purpose: it shows on the code screen before anyone signs in. */
export const GET = route(async () => {
  const env = getEnv();
  const db = getDb(env);
  const { logoMediaId } = await getBranding(db);
  if (!logoMediaId) throw new HttpError(404, "No hay logo");
  const m = await db.query.media.findFirst({ where: eq(media.id, logoMediaId) });
  if (!m || m.status !== "ready") throw new HttpError(404, "No hay logo");
  return new Response(null, {
    status: 302,
    headers: { location: await presignGet(env, m.r2Key), "cache-control": "public, max-age=240" },
  });
});
