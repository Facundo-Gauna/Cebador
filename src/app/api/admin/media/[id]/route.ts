import { eq } from "drizzle-orm";
import { media } from "@/db/schema";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { HttpError, requireAdmin, route } from "@/server/http";
import { presignGet } from "@/server/storage";

/** Redirects to a short-lived signed URL of an admin image or video. */
export const GET = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const env = getEnv();
  await requireAdmin(req, env);
  const { id } = await ctx.params;
  const m = await getDb(env).query.media.findFirst({ where: eq(media.id, id) });
  if (!m || m.status !== "ready") throw new HttpError(404, "No encontré ese archivo");
  return new Response(null, {
    status: 302,
    headers: { location: await presignGet(env, m.r2Key), "cache-control": "private, max-age=240" },
  });
});
