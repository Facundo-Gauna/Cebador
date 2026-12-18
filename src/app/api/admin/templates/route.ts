import { desc, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { assignments, templates, user } from "@/db/schema";
import { randomId } from "@/lib/codes";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { json, readJson, requireAdmin, route } from "@/server/http";
import { loadTemplate, saveTemplate } from "@/server/templates";

export const GET = route(async (req) => {
  const env = getEnv();
  await requireAdmin(req, env);
  const db = getDb(env);
  const rows = await db
    .select({
      id: templates.id,
      title: templates.title,
      description: templates.description,
      status: templates.status,
      version: templates.version,
      archived: templates.archived,
      updatedAt: templates.updatedAt,
      updatedByName: user.name,
      assignments: sql<number>`(select count(*) from ${assignments} where ${assignments.templateId} = ${templates.id})`,
    })
    .from(templates)
    .leftJoin(user, eq(user.id, templates.updatedBy))
    .orderBy(desc(templates.updatedAt));
  return json({ templates: rows });
});

const body = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  duplicateOf: z.string().optional(),
});

/** Remaps section and question ids so a copy never collides with the original. */
function withNewIds(tree: Awaited<ReturnType<typeof loadTemplate>>["tree"]) {
  const map = new Map<string, string>();
  for (const s of tree.sections) for (const q of s.questions) map.set(q.id, randomId(9));
  return {
    ...tree,
    sections: tree.sections.map((s) => ({
      ...s,
      id: randomId(9),
      questions: s.questions.map((q) => ({
        ...q,
        id: map.get(q.id)!,
        condition: q.condition ? { ...q.condition, questionId: map.get(q.condition.questionId) ?? q.condition.questionId } : null,
      })),
    })),
  };
}

export const POST = route(async (req) => {
  const env = getEnv();
  const admin = await requireAdmin(req, env);
  const input = await readJson(req, body);
  const db = getDb(env);
  const id = randomId();
  if (input.duplicateOf) {
    const { tree } = await loadTemplate(db, input.duplicateOf);
    await db.insert(templates).values({
      id,
      title: `${tree.title} (copia)`,
      createdBy: admin.id,
      updatedBy: admin.id,
    });
    await saveTemplate(db, id, { ...withNewIds(tree), title: `${tree.title} (copia)` }, admin.id);
  } else {
    await db.insert(templates).values({
      id,
      title: input.title ?? "Plantilla sin título",
      createdBy: admin.id,
      updatedBy: admin.id,
    });
  }
  return json({ id }, { status: 201 });
});
