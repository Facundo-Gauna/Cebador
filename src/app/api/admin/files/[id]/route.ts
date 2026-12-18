import { eq } from "drizzle-orm";
import { answerFiles } from "@/db/schema";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { HttpError, requireAdmin, route } from "@/server/http";
import { extForMime, presignGet } from "@/server/storage";

/** Redirects to a short-lived signed URL of a client's file. ?download=1 forces a download. */
export const GET = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const env = getEnv();
  await requireAdmin(req, env);
  const { id } = await ctx.params;
  const f = await getDb(env).query.answerFiles.findFirst({ where: eq(answerFiles.id, id) });
  if (!f || f.status !== "ready") throw new HttpError(404, "No encontré ese archivo");
  const download = new URL(req.url).searchParams.get("download") === "1";
  const url = await presignGet(env, f.r2Key, download ? { filename: `${f.kind}-${f.id}${extForMime(f.mime)}` } : {});
  return new Response(null, { status: 302, headers: { location: url, "cache-control": "private, max-age=240" } });
});
