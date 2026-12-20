import { and, eq, inArray } from "drizzle-orm";
import { media } from "@/db/schema";
import { randomId } from "@/lib/codes";
import { DEFAULT_CONSENT } from "@/lib/consent";
import { remapCondition, templateInputSchema, type TemplateInput } from "@/lib/questions";
import type { DB } from "../db";
import { HttpError } from "../errors";
import { referencedMedia } from "../templates";

type Raw = Record<string, unknown>;

function isObj(v: unknown): v is Raw {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

/** Gives an id to every part and question the model left without one. */
export function fillMissingIds(input: unknown): unknown {
  if (!isObj(input) || !Array.isArray(input.sections)) return input;
  return {
    ...input,
    sections: input.sections.map((s) => {
      if (!isObj(s)) return s;
      const questions = Array.isArray(s.questions)
        ? s.questions.map((q) => (isObj(q) && !q.id ? { ...q, id: randomId(9) } : q))
        : s.questions;
      return { ...s, id: s.id || randomId(9), questions };
    }),
  };
}

/** Turns zod issues into one readable message with the path ("sections.0.questions.2.config: ..."). */
function invalid(issues: { path: PropertyKey[]; message: string }[]): HttpError {
  const lines = issues.slice(0, 5).map((i) => `${i.path.map(String).join(".") || "plantilla"}: ${i.message}`);
  return new HttpError(400, `La plantilla no es válida. ${lines.join(" | ")}`);
}

/**
 * Ids of parts and questions are unique across all templates. Ids that don't
 * belong to this template (`keep`) are replaced, and the conditions that
 * pointed at them follow.
 */
export function freshIds(tree: TemplateInput, keep: Set<string>): TemplateInput {
  const map = new Map<string, string>();
  for (const s of tree.sections) for (const q of s.questions) if (!keep.has(q.id)) map.set(q.id, randomId(9));
  return {
    ...tree,
    sections: tree.sections.map((s) => ({
      ...s,
      id: keep.has(s.id) ? s.id : randomId(9),
      condition: remapCondition(s.condition, map),
      questions: s.questions.map((q) => ({
        ...q,
        id: map.get(q.id) ?? q.id,
        condition: remapCondition(q.condition, map),
      })),
    })),
  };
}

/**
 * Validates a template written by a model, with the same rules as the editor.
 * An empty consent gets the default text (which mentions AI).
 */
export function parseDraft(input: unknown, keep: Set<string> = new Set()): TemplateInput {
  const parsed = templateInputSchema.safeParse(fillMissingIds(input));
  if (!parsed.success) throw invalid(parsed.error.issues);
  const tree = freshIds(parsed.data, keep);
  if (!tree.consentText.trim()) {
    tree.consentText = DEFAULT_CONSENT;
    tree.aiConsent = true;
  }
  return tree;
}

/** Every image or video the draft points at must exist and be fully uploaded. */
export async function assertMediaReady(db: DB, tree: TemplateInput): Promise<void> {
  const ids = [...referencedMedia(tree)];
  if (!ids.length) return;
  const found = await db
    .select({ id: media.id })
    .from(media)
    .where(and(inArray(media.id, ids), eq(media.status, "ready")));
  const ok = new Set(found.map((m) => m.id));
  const missing = ids.filter((id) => !ok.has(id));
  if (missing.length) {
    throw new HttpError(
      400,
      `Estas imágenes o videos no existen o no terminaron de subirse: ${missing.join(", ")}. Subilos con pedir_subida o subir_desde_link.`,
    );
  }
}

/** Ids of the parts and questions a template already has. */
export function idsOf(tree: TemplateInput): Set<string> {
  const out = new Set<string>();
  for (const s of tree.sections) {
    out.add(s.id);
    for (const q of s.questions) out.add(q.id);
  }
  return out;
}
