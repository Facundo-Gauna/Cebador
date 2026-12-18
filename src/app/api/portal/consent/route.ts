import { eq } from "drizzle-orm";
import { consents } from "@/db/schema";
import { randomId } from "@/lib/codes";
import { parseDevice } from "@/lib/device";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { json, route } from "@/server/http";
import { markStarted, portalContext, requireWritable } from "@/server/portal";

/** Stores the exact text the client accepted, with date, time and device. */
export const POST = route(async (req) => {
  const env = getEnv();
  const db = getDb(env);
  const ctx = await portalContext(db, env, req);
  requireWritable(ctx);
  const existing = await db.query.consents.findFirst({ where: eq(consents.assignmentId, ctx.assignment.id) });
  if (!existing) {
    await db.insert(consents).values({
      id: randomId(),
      assignmentId: ctx.assignment.id,
      text: ctx.snapshot.consentText,
      acceptedAt: new Date(),
      device: parseDevice(req.headers.get("user-agent")),
    });
  }
  await markStarted(db, ctx.assignment);
  return json({ ok: true });
});
