import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { assignments, clients } from "@/db/schema";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { HttpError, json, readJson, requireAdmin, route } from "@/server/http";
import { createAssignment, effectiveStatus } from "@/server/assignments";

export const GET = route(async (req) => {
  const env = getEnv();
  await requireAdmin(req, env);
  const rows = await getDb(env)
    .select({
      id: assignments.id,
      // Only the title: a whole snapshot can weigh hundreds of KB.
      title: sql<string>`json_extract(${assignments.snapshot}, '$.title')`,
      status: assignments.status,
      expiresAt: assignments.expiresAt,
      submittedAt: assignments.submittedAt,
      startedAt: assignments.startedAt,
      codeLast4: assignments.codeLast4,
      stage: assignments.stage,
      remindedAt: assignments.remindedAt,
      createdAt: assignments.createdAt,
      updatedAt: assignments.updatedAt,
      clientId: clients.id,
      clientName: clients.name,
      company: clients.company,
    })
    .from(assignments)
    .innerJoin(clients, eq(clients.id, assignments.clientId))
    .orderBy(desc(assignments.updatedAt))
    .limit(500);
  return json({
    assignments: rows.map((r) => ({
      ...r,
      status: effectiveStatus(r),
    })),
  });
});

const body = z.object({
  clientId: z.string().min(1, "Elegí un cliente"),
  templateId: z.string().min(1, "Elegí una plantilla"),
  expiresAt: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional(),
});

export const POST = route(async (req) => {
  const env = getEnv();
  const admin = await requireAdmin(req, env);
  const input = await readJson(req, body);
  const db = getDb(env);
  const client = await db.query.clients.findFirst({ where: eq(clients.id, input.clientId) });
  if (!client) throw new HttpError(404, "No encontré ese cliente");
  // Expiry at the end of that day, Argentina time (UTC-3).
  const expiresAt = input.expiresAt ? new Date(`${input.expiresAt}T23:59:59-03:00`) : null;
  if (expiresAt && expiresAt.getTime() < Date.now()) throw new HttpError(400, "La fecha de vencimiento ya pasó");
  const created = await createAssignment(db, env, { ...input, expiresAt }, admin.id);
  return json(created, { status: 201 });
});
