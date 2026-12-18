import { and, desc, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { media, templates, user } from "@/db/schema";
import { templateInputSchema, type TemplateInput } from "@/lib/questions";
import { randomId } from "@/lib/codes";
import { assignmentCount } from "@/server/counts";
import { getDb } from "@/server/db";
import { getEnv } from "@/server/env";
import { HttpError, json, readJson, requireAdmin, route } from "@/server/http";
import {
  dropMissingMedia,
  loadTemplate,
  referencedMedia,
  saveTemplate,
  starterTree,
  withNewIds,
} from "@/server/templates";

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
      assignments: assignmentCount("templates"),
    })
    .from(templates)
    .leftJoin(user, eq(user.id, templates.updatedBy))
    .orderBy(desc(templates.updatedAt));
  return json({ templates: rows });
});

const body = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  duplicateOf: z.string().optional(),
  /** A template exported as JSON (same shape as the files in plantillas/). */
  import: z.unknown().optional(),
});

export const POST = route(async (req) => {
  const env = getEnv();
  const admin = await requireAdmin(req, env);
  const input = await readJson(req, body);
  const db = getDb(env);
  const id = randomId();
  let tree: TemplateInput;
  let droppedMedia = 0;
  if (input.import !== undefined) {
    const parsed = templateInputSchema.safeParse(input.import);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      throw new HttpError(400, `Ese archivo no es una plantilla de Cebador válida${issue ? `: ${issue.message}` : ""}`);
    }
    tree = withNewIds(parsed.data);
    const ids = [...referencedMedia(tree)];
    const found = ids.length
      ? await db.select({ id: media.id }).from(media).where(and(inArray(media.id, ids), eq(media.status, "ready")))
      : [];
    droppedMedia = dropMissingMedia(tree, new Set(found.map((m) => m.id)));
  } else if (input.duplicateOf) {
    const loaded = await loadTemplate(db, input.duplicateOf);
    tree = { ...withNewIds(loaded.tree), title: `${loaded.tree.title} (copia)` };
  } else {
    tree = starterTree(input.title ?? "Plantilla sin título");
  }
  await db.insert(templates).values({ id, title: tree.title, createdBy: admin.id, updatedBy: admin.id });
  await saveTemplate(db, id, tree, admin.id);
  return json({ id, droppedMedia }, { status: 201 });
});
