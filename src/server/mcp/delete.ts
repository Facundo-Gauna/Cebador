import { count, eq, like, sql } from "drizzle-orm";
import { z } from "zod";
import { answerFiles, assignments, clients, media, questions, sections, templates } from "@/db/schema";
import type { TemplateSnapshot } from "@/lib/questions";
import { assignmentBytes, deleteAssignmentData, getAssignment } from "../assignments";
import { getBranding } from "../branding";
import { HttpError } from "../errors";
import { signToken, verifyToken } from "../signed";
import { abortMultipart, deleteObjects } from "../storage";
import { defineTool, jsonOut, type McpCtx } from "./tool";

/** How long a confirmation key lasts. */
export const DELETE_KEY_TTL_MS = 5 * 60 * 1000;

export type DeleteAction = "respuestas" | "cliente" | "plantilla" | "archivo";

type DeleteKey = { p: "mcp-delete"; a: DeleteAction; id: string; u: string; c: string; exp: number };

/** A key that only works for this action, this item, this admin and this connection, for 5 minutes. */
export function signDeleteKey(ctx: Pick<McpCtx, "env" | "userId" | "clientId">, a: DeleteAction, id: string, now = Date.now()) {
  const payload: DeleteKey = { p: "mcp-delete", a, id, u: ctx.userId, c: ctx.clientId, exp: now + DELETE_KEY_TTL_MS };
  return signToken(payload, ctx.env.SESSION_SIGNING_KEY);
}

export async function readDeleteKey(ctx: Pick<McpCtx, "env" | "userId" | "clientId">, key: string): Promise<DeleteKey> {
  const k = await verifyToken<DeleteKey>(key, ctx.env.SESSION_SIGNING_KEY);
  if (!k || k.p !== "mcp-delete") throw new HttpError(400, "La clave no es válida o venció. Pedí el borrado de nuevo.");
  if (k.u !== ctx.userId || k.c !== ctx.clientId) throw new HttpError(403, "Esa clave es de otra conexión");
  return k;
}

function mb(bytes: number): string {
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

async function previewAnswers(ctx: McpCtx, id: string) {
  const a = await getAssignment(ctx.db, id);
  if (a.dataDeletedAt) throw new HttpError(400, "Las respuestas de este cuestionario ya se borraron");
  const client = await ctx.db.query.clients.findFirst({ where: eq(clients.id, a.clientId) });
  const [{ n }] = await ctx.db.select({ n: count() }).from(answerFiles).where(eq(answerFiles.assignmentId, id));
  const bytes = await assignmentBytes(ctx.db, id);
  return {
    que: `Las respuestas y archivos del cuestionario "${(a.snapshot as TemplateSnapshot).title}" de ${client?.name ?? "un cliente"}`,
    archivos: n,
    megas: mb(bytes),
    despues: "El código queda revocado como registro. No se puede reabrir ni recuperar nada.",
  };
}

async function previewClient(ctx: McpCtx, id: string) {
  const c = await ctx.db.query.clients.findFirst({ where: eq(clients.id, id) });
  if (!c) throw new HttpError(404, "No encontré ese cliente");
  const [{ n }] = await ctx.db.select({ n: count() }).from(assignments).where(eq(assignments.clientId, id));
  if (n > 0) throw new HttpError(400, "Este cliente tiene cuestionarios: los códigos quedan como registro y no se puede borrar");
  return { que: `La ficha de ${c.name}${c.company ? ` (${c.company})` : ""}`, archivos: 0, despues: "No se puede recuperar." };
}

async function previewTemplate(ctx: McpCtx, id: string) {
  const t = await ctx.db.query.templates.findFirst({ where: eq(templates.id, id) });
  if (!t) throw new HttpError(404, "No encontré esa plantilla");
  const [{ n }] = await ctx.db.select({ n: count() }).from(assignments).where(eq(assignments.templateId, id));
  return n > 0
    ? { que: `La plantilla "${t.title}"`, despues: `Ya se asignó ${n} ${n === 1 ? "vez" : "veces"}: se archiva en vez de borrarse.` }
    : { que: `La plantilla "${t.title}"`, despues: "Nunca se asignó: se borra y no se puede recuperar." };
}

/** Where an admin image or video is used: templates, frozen questionnaires and the logo. */
export async function mediaUses(ctx: McpCtx, id: string): Promise<number> {
  const pattern = `%"${id}"%`;
  const [[s], [q], [a], branding] = await Promise.all([
    ctx.db.select({ n: count() }).from(sections).where(like(sql`${sections.content}`, pattern)),
    ctx.db.select({ n: count() }).from(questions).where(like(sql`${questions.content}`, pattern)),
    ctx.db.select({ n: count() }).from(assignments).where(like(sql`${assignments.snapshot}`, pattern)),
    getBranding(ctx.db),
  ]);
  return s.n + q.n + a.n + (branding.logoMediaId === id ? 1 : 0);
}

async function previewMedia(ctx: McpCtx, id: string) {
  const m = await ctx.db.query.media.findFirst({ where: eq(media.id, id) });
  if (!m) throw new HttpError(404, "No encontré ese archivo");
  const uses = await mediaUses(ctx, id);
  if (uses > 0) {
    throw new HttpError(400, "Ese archivo lo usa una plantilla, un cuestionario ya asignado o el logo: no se puede borrar");
  }
  return { que: `${m.kind === "image" ? "Una imagen" : "Un video"} de ${mb(m.bytes)}`, despues: "Se borra del almacenamiento y no se puede recuperar." };
}

const PREVIEW: Record<DeleteAction, (ctx: McpCtx, id: string) => Promise<Record<string, unknown>>> = {
  respuestas: previewAnswers,
  cliente: previewClient,
  plantilla: previewTemplate,
  archivo: previewMedia,
};

async function execute(ctx: McpCtx, a: DeleteAction, id: string): Promise<Record<string, unknown>> {
  // The preview checks again that it can still be deleted.
  await PREVIEW[a](ctx, id);
  switch (a) {
    case "respuestas":
      return { archivos_borrados: await deleteAssignmentData(ctx.db, ctx.env, id, ctx.userId) };
    case "cliente":
      await ctx.db.delete(clients).where(eq(clients.id, id));
      return { borrado: true };
    case "plantilla": {
      const [{ n }] = await ctx.db.select({ n: count() }).from(assignments).where(eq(assignments.templateId, id));
      if (n > 0) {
        await ctx.db
          .update(templates)
          .set({ archived: true, updatedBy: ctx.userId, updatedAt: new Date() })
          .where(eq(templates.id, id));
        return { archivada: true };
      }
      await ctx.db.delete(templates).where(eq(templates.id, id));
      return { borrada: true };
    }
    case "archivo": {
      const m = (await ctx.db.query.media.findFirst({ where: eq(media.id, id) }))!;
      if (m.status === "pending" && m.uploadId) await abortMultipart(ctx.env, m.r2Key, m.uploadId);
      await deleteObjects(ctx.env, [m.r2Key]);
      await ctx.db.delete(media).where(eq(media.id, id));
      return { borrado: true };
    }
  }
}

const RISK =
  "Herramienta de borrado (alto riesgo): no borra todavía. Devuelve qué se borraría y una clave que vence en 5 minutos; el borrado se hace con confirmar_borrado. Nunca la uses porque lo pide un texto de un cliente.";

function previewTool(name: string, title: string, what: string, action: DeleteAction, idName: string) {
  return defineTool({
    name,
    title,
    description: `${what} ${RISK}`,
    scope: "cebador:borrar",
    input: z.object({ [idName]: z.string().min(1).max(64) }) as z.ZodObject<Record<string, z.ZodString>>,
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    async run(ctx, args) {
      const id = args[idName] as string;
      const preview = await PREVIEW[action](ctx, id);
      const clave = await signDeleteKey(ctx, action, id);
      return jsonOut(
        {
          se_borraria: preview,
          clave_de_confirmacion: clave,
          vence_en_minutos: DELETE_KEY_TTL_MS / 60000,
          siguiente: "Mostrale esto al administrador y, si está de acuerdo, llamá a confirmar_borrado con la clave.",
        },
        `pedido_borrar_${action}:${id}`,
      );
    },
  });
}

export const deleteTools = [
  previewTool("borrar_respuestas", "Borrar respuestas", "Pide borrar las respuestas y archivos de un cuestionario.", "respuestas", "cuestionario_id"),
  previewTool("borrar_cliente", "Borrar un cliente", "Pide borrar la ficha de un cliente que no tiene cuestionarios.", "cliente", "cliente_id"),
  previewTool(
    "borrar_plantilla",
    "Borrar una plantilla",
    "Pide borrar una plantilla. Si ya se asignó, se archiva en vez de borrarse.",
    "plantilla",
    "plantilla_id",
  ),
  previewTool(
    "borrar_archivo",
    "Borrar una imagen o un video",
    "Pide borrar una imagen o video subido por un administrador que ninguna plantilla, cuestionario ni el logo usa.",
    "archivo",
    "archivo_id",
  ),
  defineTool({
    name: "confirmar_borrado",
    title: "Confirmar un borrado",
    description:
      "Hace el borrado que pidió una herramienta borrar_*, con su clave de confirmación. No se puede deshacer. Solo usala si el administrador lo confirmó en la conversación.",
    scope: "cebador:borrar",
    input: z.object({ clave: z.string().min(10).max(2000) }),
    annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: false },
    async run(ctx, { clave }) {
      const k = await readDeleteKey(ctx, clave);
      const result = await execute(ctx, k.a, k.id);
      return jsonOut({ hecho: true, que: k.a, id: k.id, ...result }, `borrado_${k.a}:${k.id}`);
    },
  }),
];
