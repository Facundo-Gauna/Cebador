import { and, eq } from "drizzle-orm";
import { answerFiles } from "@/db/schema";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { HttpError, json, readJson, route } from "@/server/http";
import { portalContext, requireWritable } from "@/server/portal";
import { partsRequestSchema, signParts } from "@/server/uploads";

/** Signs URLs for some parts of a multipart upload (also used to resume). */
export const POST = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const env = getEnv();
  const db = getDb(env);
  const pc = await portalContext(db, env, req);
  requireWritable(pc);
  const { id } = await ctx.params;
  const { partNumbers } = await readJson(req, partsRequestSchema);
  const f = await db.query.answerFiles.findFirst({
    where: and(eq(answerFiles.id, id), eq(answerFiles.assignmentId, pc.assignment.id)),
  });
  if (!f || f.status !== "pending") throw new HttpError(404, "No encontré esa subida");
  return json({ parts: await signParts(env, f.r2Key, f.uploadId, partNumbers) });
});
