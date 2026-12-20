import { and, asc, eq, inArray } from "drizzle-orm";
import { questions, sections, templates } from "@/db/schema";
import { randomId } from "@/lib/codes";
import {
  allQuestions,
  normalizeCondition,
  remapCondition,
  templateInputSchema,
  type Attachment,
  type Content,
  type TemplateInput,
  type TemplateSnapshot,
} from "@/lib/questions";
import type { DB } from "./db";
import { HttpError } from "./http";

export type TemplateRow = typeof templates.$inferSelect;

/** D1 accepts at most 100 bound parameters per statement. */
function chunk<T>(rows: T[], columns: number): T[][] {
  const size = Math.max(1, Math.floor(99 / columns));
  const out: T[][] = [];
  for (let i = 0; i < rows.length; i += size) out.push(rows.slice(i, i + size));
  return out;
}

export async function loadTemplate(db: DB, id: string) {
  const t = await db.query.templates.findFirst({ where: eq(templates.id, id) });
  if (!t) throw new HttpError(404, "No encontré esa plantilla");
  const secs = await db.select().from(sections).where(eq(sections.templateId, id)).orderBy(asc(sections.position));
  const qs = (
    await db
      .select({ q: questions })
      .from(questions)
      .innerJoin(sections, eq(questions.sectionId, sections.id))
      .where(eq(sections.templateId, id))
      .orderBy(asc(questions.position))
  ).map((r) => r.q);
  const tree: TemplateInput = {
    title: t.title,
    description: t.description,
    consentText: t.consentText,
    aiConsent: t.aiConsent,
    sections: secs.map((s) => ({
      id: s.id,
      title: s.title,
      description: s.description,
      content: (s.content as Content | null) ?? null,
      condition: normalizeCondition(s.condition),
      questions: qs
        .filter((q) => q.sectionId === s.id)
        .map((q) => ({
          id: q.id,
          type: q.type as TemplateInput["sections"][number]["questions"][number]["type"],
          prompt: q.prompt,
          help: q.help,
          required: q.required,
          config: q.config as never,
          content: (q.content as Content | null) ?? null,
          condition: normalizeCondition(q.condition),
        })),
    })),
  };
  return { meta: t, tree };
}

/** Replaces the whole tree of a template (sections and questions). */
export async function saveTemplate(db: DB, id: string, input: unknown, adminId: string) {
  const parsed = templateInputSchema.safeParse(input);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new HttpError(400, issue?.message ?? "Datos inválidos", {
      issues: parsed.error.issues.map((i) => ({ path: i.path, message: i.message })),
    });
  }
  const tree = parsed.data;
  const t = await db.query.templates.findFirst({ where: eq(templates.id, id) });
  if (!t) throw new HttpError(404, "No encontré esa plantilla");

  const secRows = tree.sections.map((s, i) => ({
    id: s.id,
    templateId: id,
    title: s.title,
    description: s.description,
    content: s.content,
    condition: s.condition,
    position: i,
  }));
  const qRows = tree.sections.flatMap((s) =>
    s.questions.map((q, i) => ({
      id: q.id,
      sectionId: s.id,
      type: q.type,
      prompt: q.prompt,
      help: q.help,
      required: q.required,
      config: q.config,
      content: q.content,
      condition: q.condition,
      position: i,
    })),
  );

  const stmts = [
    db.delete(questions).where(
      inArray(questions.sectionId, db.select({ id: sections.id }).from(sections).where(eq(sections.templateId, id))),
    ),
    db.delete(sections).where(eq(sections.templateId, id)),
    ...chunk(secRows, 7).map((rows) => db.insert(sections).values(rows)),
    ...chunk(qRows, 10).map((rows) => db.insert(questions).values(rows)),
    db
      .update(templates)
      .set({
        title: tree.title,
        description: tree.description,
        consentText: tree.consentText,
        aiConsent: tree.aiConsent,
        // Editing a published template turns it into a draft until published again,
        // so new assignments always get a reviewed version.
        status: "draft",
        updatedBy: adminId,
        updatedAt: new Date(),
      })
      .where(eq(templates.id, id)),
  ];
  try {
    await db.batch(stmts as unknown as Parameters<DB["batch"]>[0]);
  } catch (e) {
    // D1 batches are transactional: nothing was changed.
    if (String(e).includes("UNIQUE")) {
      throw new HttpError(409, "Hay ids repetidos con otra plantilla. Recargá la página.");
    }
    throw e;
  }
  return tree;
}

export async function publishTemplate(db: DB, id: string, adminId: string) {
  const { meta, tree } = await loadTemplate(db, id);
  const check = templateInputSchema.safeParse(tree);
  if (!check.success) throw new HttpError(400, check.error.issues[0]?.message ?? "La plantilla tiene errores");
  if (allQuestions(tree).length === 0) throw new HttpError(400, "Agregá al menos una pregunta antes de publicar");
  const empty = allQuestions(tree).find((q) => q.type !== "info" && !q.prompt.trim());
  if (empty) throw new HttpError(400, "Hay una pregunta sin texto. Escribila o borrala antes de publicar");
  if (!tree.consentText.trim()) throw new HttpError(400, "Escribí el aviso de consentimiento antes de publicar");
  const version = meta.version + 1;
  await db
    .update(templates)
    .set({ status: "published", version, updatedBy: adminId, updatedAt: new Date() })
    .where(and(eq(templates.id, id)));
  return version;
}

export async function snapshotTemplate(db: DB, id: string): Promise<TemplateSnapshot> {
  const { meta, tree } = await loadTemplate(db, id);
  if (meta.status !== "published") throw new HttpError(400, "Publicá la plantilla antes de asignarla");
  if (meta.archived) throw new HttpError(400, "La plantilla está archivada");
  return { ...tree, templateId: id, version: meta.version };
}

/** All admin media ids referenced by a template tree or snapshot. */
export function referencedMedia(tree: { sections: TemplateInput["sections"] }): Set<string> {
  const out = new Set<string>();
  const add = (c: Content | null | undefined) =>
    c?.attachments.forEach((a: Attachment) => {
      if (a.type === "image" || a.type === "video") out.add(a.mediaId);
    });
  for (const s of tree.sections) {
    add(s.content);
    for (const q of s.questions) add(q.content);
  }
  return out;
}

/** A new template starts with one part and one question, ready to fill in. */
export function starterTree(title: string): TemplateInput {
  return templateInputSchema.parse({
    title,
    description: "",
    consentText: "",
    sections: [
      {
        id: randomId(9),
        title: "Parte 1",
        questions: [{ id: randomId(9), type: "short_text", prompt: "", required: true, config: {} }],
      },
    ],
  });
}

/** Gives parts and questions new ids so a copy never collides with the original. */
export function withNewIds(tree: TemplateInput): TemplateInput {
  const map = new Map<string, string>();
  for (const s of tree.sections) for (const q of s.questions) map.set(q.id, randomId(9));
  return {
    ...tree,
    sections: tree.sections.map((s) => ({
      ...s,
      id: randomId(9),
      condition: remapCondition(s.condition, map),
      questions: s.questions.map((q) => ({
        ...q,
        id: map.get(q.id)!,
        condition: remapCondition(q.condition, map),
      })),
    })),
  };
}

/**
 * Removes images and videos that point at files this install doesn't have
 * (for example in a template exported from another Cebador). Returns how many.
 */
export function dropMissingMedia(tree: TemplateInput, existing: Set<string>): number {
  let dropped = 0;
  const clean = (c: Content | null): Content | null => {
    if (!c) return c;
    const attachments = c.attachments.filter((a) => {
      const keep = a.type === "youtube" || existing.has(a.mediaId);
      if (!keep) dropped++;
      return keep;
    });
    return { ...c, attachments };
  };
  for (const s of tree.sections) {
    s.content = clean(s.content);
    for (const q of s.questions) q.content = clean(q.content);
  }
  return dropped;
}
