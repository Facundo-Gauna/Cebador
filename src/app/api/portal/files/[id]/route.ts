import { and, eq } from "drizzle-orm";
import { answerFiles } from "@/db/schema";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { HttpError, route } from "@/server/http";
import { portalContext } from "@/server/portal";
import { presignGet } from "@/server/storage";

/** The client can only see the files of their own questionnaire. */
export const GET = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const env = getEnv();
  const db = getDb(env);
  const pc = await portalContext(db, env, req);
  const { id } = await ctx.params;
  const f = await db.query.answerFiles.findFirst({
    where: and(eq(answerFiles.id, id), eq(answerFiles.assignmentId, pc.assignment.id)),
  });
  if (!f || f.status !== "ready") throw new HttpError(404, "No encontré ese archivo");
  return new Response(null, {
    status: 302,
    headers: { location: await presignGet(env, f.r2Key), "cache-control": "private, max-age=240" },
  });
});
