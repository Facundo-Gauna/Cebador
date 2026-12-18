import { eq, sql } from "drizzle-orm";
import { z } from "zod";
import { assignments } from "@/db/schema";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { HttpError, json, readJson, requireAdmin, route } from "@/server/http";
import { effectiveStatus, getAssignment } from "@/server/assignments";
import { REMINDABLE } from "@/lib/status";

const body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("revoke") }),
  z.object({ action: z.literal("reopen") }),
  // He opened the reminder in WhatsApp or mail. Nothing is sent from here: it only keeps count.
  z.object({ action: z.literal("reminded") }),
  z.object({
    action: z.literal("expiry"),
    expiresAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
  }),
]);

export const POST = route(async (req, ctx: { params: Promise<{ id: string }> }) => {
  const env = getEnv();
  const admin = await requireAdmin(req, env);
  const { id } = await ctx.params;
  const input = await readJson(req, body);
  const db = getDb(env);
  const a = await getAssignment(db, id);
  const current = effectiveStatus(a);
  const set: Partial<typeof assignments.$inferInsert> = { updatedBy: admin.id, updatedAt: new Date() };

  if (input.action === "reminded") {
    if (!REMINDABLE.includes(current)) throw new HttpError(400, "Este cuestionario no está esperando respuestas");
    await db
      .update(assignments)
      .set({ remindedAt: new Date(), reminderCount: sql`${assignments.reminderCount} + 1`, updatedBy: admin.id })
      .where(eq(assignments.id, id));
    return json({ status: current });
  }
  if (input.action === "revoke") {
    if (current === "revoked") return json({ status: current });
    set.status = "revoked";
  } else if (input.action === "reopen") {
    if (a.dataDeletedAt) throw new HttpError(400, "Las respuestas de este cuestionario se borraron; asigná uno nuevo");
    // Reopening also lifts a revoke or an expiry (the expiry date is cleared).
    set.status = "reopened";
    if (current === "expired") set.expiresAt = null;
  } else {
    const expiresAt = input.expiresAt ? new Date(`${input.expiresAt}T23:59:59-03:00`) : null;
    set.expiresAt = expiresAt;
    if (a.status === "expired" && (!expiresAt || expiresAt.getTime() > Date.now())) {
      set.status = a.submittedAt ? "reopened" : a.startedAt ? "in_progress" : "pending";
    }
  }
  await db.update(assignments).set(set).where(eq(assignments.id, id));
  const updated = await getAssignment(db, id);
  return json({ status: effectiveStatus(updated) });
});
