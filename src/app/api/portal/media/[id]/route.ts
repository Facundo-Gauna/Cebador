import { eq } from "drizzle-orm";
import { media } from "@/db/schema";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { HttpError, route } from "@/server/http";
import { portalContext } from "@/server/portal";
import { presignGet } from "@/server/storage";
import { referencedMedia } from "@/server/templates";

/** Images and videos of the questionnaire, only those in the client's own snapshot. */
export const GET = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const env = getEnv();
  const db = getDb(env);
  const pc = await portalContext(db, env, req);
  const { id } = await ctx.params;
  if (!referencedMedia(pc.snapshot).has(id)) throw new HttpError(404, "No encontré ese archivo");
  const m = await db.query.media.findFirst({ where: eq(media.id, id) });
  if (!m || m.status !== "ready") throw new HttpError(404, "No encontré ese archivo");
  return new Response(null, {
    status: 302,
    headers: { location: await presignGet(env, m.r2Key), "cache-control": "private, max-age=240" },
  });
});
