import { and, asc, desc, eq, gte, like, lte, or, sql } from "drizzle-orm";
import { z } from "zod";
import { answerFiles, answers, assignments, clients, templates } from "@/db/schema";
import { answersToMarkdown } from "@/lib/answers-markdown";
import { b64encode } from "@/lib/codes";
import type { AnswerValue, TemplateSnapshot } from "@/lib/questions";
import { SALES_STAGES, STAGE_LABELS, STATUS_LABELS, type AssignmentStatus } from "@/lib/status";
import { effectiveStatus, getAssignment } from "../assignments";
import { assignmentCount } from "../counts";
import { appUrl, type Env } from "../env";
import { HttpError } from "../errors";
import { presignGet, URL_TTL_SEC } from "../storage";
import { loadTemplate } from "../templates";
import { defineTool, iso, jsonOut, maskedCode, textOut, type McpCtx } from "./tool";

const STATUSES = Object.keys(STATUS_LABELS) as AssignmentStatus[];
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Usá el formato AAAA-MM-DD");

/** Photos up to this size go inside the answer so the model can look at them. */
export const INLINE_PHOTO_MAX_BYTES = 4 * 1024 * 1024;

export function panelLink(env: Env, path: string): string {
  return `${appUrl(env)}${path}`;
}

/** Whether the client accepted a consent that mentions AI (older snapshots don't have the flag). */
export function consentAllowsAi(snapshot: Pick<TemplateSnapshot, "aiConsent"> | null | undefined): boolean {
  return snapshot?.aiConsent === true;
}

function escapeLike(s: string): string {
  return s.replace(/[\\%_]/g, (c) => `\\${c}`);
}

async function clientCard(ctx: McpCtx, id: string) {
  const c = await ctx.db.query.clients.findFirst({ where: eq(clients.id, id) });
  if (!c) throw new HttpError(404, "No encontré ese cliente");
  const rows = await ctx.db
    .select({
      id: assignments.id,
      title: sql<string>`json_extract(${assignments.snapshot}, '$.title')`,
      status: assignments.status,
      stage: assignments.stage,
      expiresAt: assignments.expiresAt,
      submittedAt: assignments.submittedAt,
      codeLast4: assignments.codeLast4,
      createdAt: assignments.createdAt,
    })
    .from(assignments)
    .where(eq(assignments.clientId, id))
    .orderBy(desc(assignments.createdAt));
  return {
    id: c.id,
    nombre: c.name,
    empresa: c.company,
    mail: c.email,
    telefono: c.phone,
    notas: c.notes,
    actualizado: iso(c.updatedAt),
    panel: panelLink(ctx.env, `/admin/clientes/${c.id}`),
    cuestionarios: rows.map((r) => {
      const status = effectiveStatus(r);
      return {
        id: r.id,
        titulo: r.title,
        estado: status,
        estado_texto: STATUS_LABELS[status],
        etapa: r.stage,
        etapa_texto: STAGE_LABELS[r.stage],
        codigo: maskedCode(r.codeLast4),
        vence: iso(r.expiresAt),
        enviado: iso(r.submittedAt),
        creado: iso(r.createdAt),
      };
    }),
  };
}

/** The client card as Markdown, for the `cebador://cliente/{id}` resource. */
export async function clientMarkdown(ctx: McpCtx, id: string): Promise<string> {
  const c = await clientCard(ctx, id);
  const lines = [`# ${c.nombre}${c.empresa ? ` (${c.empresa})` : ""}`, ""];
  if (c.mail) lines.push(`- **Mail:** ${c.mail}`);
  if (c.telefono) lines.push(`- **Teléfono:** ${c.telefono}`);
  if (c.notas.trim()) lines.push("", "## Notas", "", c.notas.trim());
  lines.push("", "## Cuestionarios", "");
  if (!c.cuestionarios.length) lines.push("_Todavía no tiene cuestionarios._");
  for (const q of c.cuestionarios) {
    lines.push(`- **${q.titulo}** (\`${q.id}\`): ${q.estado_texto}, etapa ${q.etapa_texto}, código ${q.codigo}`);
  }
  return `${lines.join("\n")}\n`;
}

/** The answers of a questionnaire as Markdown, with the files the model can ask for. */
export async function answersMarkdown(ctx: McpCtx, id: string): Promise<string> {
  const a = await getAssignment(ctx.db, id);
  const snapshot = a.snapshot as TemplateSnapshot;
  const [client, rows, files] = await Promise.all([
    ctx.db.query.clients.findFirst({ where: eq(clients.id, a.clientId) }),
    ctx.db.select().from(answers).where(eq(answers.assignmentId, id)),
    ctx.db
      .select({ id: answerFiles.id, questionId: answerFiles.questionId, kind: answerFiles.kind, bytes: answerFiles.bytes })
      .from(answerFiles)
      .where(and(eq(answerFiles.assignmentId, id), eq(answerFiles.status, "ready")))
      .orderBy(asc(answerFiles.createdAt)),
  ]);
  const status = effectiveStatus(a);
  const ai = consentAllowsAi(snapshot);
  const header = [
    `<!-- cuestionario ${a.id} · estado: ${STATUS_LABELS[status]} · etapa: ${STAGE_LABELS[a.stage]} -->`,
  ];
  if (!ai) {
    header.push(
      "> **Aviso sin IA:** el cliente aceptó un aviso que no menciona inteligencia artificial. Acá va solo el texto de sus respuestas, sin fotos, audios ni videos.",
    );
  }
  if (a.dataDeletedAt) {
    header.push(`> Las respuestas y archivos de este cuestionario se borraron el ${a.dataDeletedAt.toISOString().slice(0, 10)}.`);
  }
  const md = answersToMarkdown({
    snapshot,
    answers: Object.fromEntries(rows.map((r) => [r.questionId, r.value as AnswerValue])),
    client: { name: client?.name ?? "Cliente", company: client?.company },
    submittedAt: a.submittedAt,
    files,
    filesWithheld: !ai,
  });
  const notes = a.internalNotes.trim() ? `\n## Notas internas\n\n${a.internalNotes.trim()}\n` : "";
  return `${header.join("\n\n")}\n\n${md}${notes}`;
}

export const readTools = [
  defineTool({
    name: "buscar_clientes",
    title: "Buscar clientes",
    description:
      "Busca clientes por nombre, empresa o mail. Sin texto devuelve los más recientes. Devuelve el id de cada uno para usar con ver_cliente.",
    scope: "cebador:leer",
    input: z.object({
      texto: z.string().trim().max(200).optional().describe("Parte del nombre, la empresa o el mail"),
      limite: z.number().int().min(1).max(50).default(20),
    }),
    annotations: { readOnlyHint: true },
    async run(ctx, { texto, limite }) {
      const q = texto ? `%${escapeLike(texto.toLowerCase())}%` : null;
      const rows = await ctx.db
        .select({
          id: clients.id,
          name: clients.name,
          company: clients.company,
          email: clients.email,
          phone: clients.phone,
          updatedAt: clients.updatedAt,
          n: assignmentCount("clients"),
        })
        .from(clients)
        .where(
          q
            ? or(
                sql`lower(${clients.name}) like ${q} escape '\\'`,
                sql`lower(${clients.company}) like ${q} escape '\\'`,
                like(clients.email, q),
              )
            : undefined,
        )
        .orderBy(desc(clients.updatedAt))
        .limit(limite);
      return jsonOut(
        rows.map((r) => ({
          id: r.id,
          nombre: r.name,
          empresa: r.company,
          mail: r.email,
          telefono: r.phone,
          cuestionarios: Number(r.n),
          actualizado: iso(r.updatedAt),
        })),
        texto ? `busqueda:${texto}` : "clientes",
      );
    },
  }),

  defineTool({
    name: "ver_cliente",
    title: "Ver un cliente",
    description:
      "La ficha completa de un cliente (con tus notas) y sus cuestionarios con estado, etapa de venta y los últimos 4 caracteres del código.",
    scope: "cebador:leer",
    input: z.object({ cliente_id: z.string().min(1).max(64) }),
    annotations: { readOnlyHint: true },
    async run(ctx, { cliente_id }) {
      return jsonOut(await clientCard(ctx, cliente_id), `cliente:${cliente_id}`);
    },
  }),

  defineTool({
    name: "listar_cuestionarios",
    title: "Listar cuestionarios",
    description:
      "Cuestionarios asignados, del más reciente al más viejo. Se pueden filtrar por estado, etapa de venta, cliente o fecha de creación.",
    scope: "cebador:leer",
    input: z.object({
      estado: z.enum(STATUSES).optional(),
      etapa: z.enum(SALES_STAGES).optional(),
      cliente_id: z.string().min(1).max(64).optional(),
      desde: dateStr.optional().describe("Creados desde este día (AAAA-MM-DD)"),
      hasta: dateStr.optional().describe("Creados hasta este día (AAAA-MM-DD)"),
      limite: z.number().int().min(1).max(100).default(30),
    }),
    annotations: { readOnlyHint: true },
    async run(ctx, f) {
      const conds = [];
      if (f.etapa) conds.push(eq(assignments.stage, f.etapa));
      if (f.cliente_id) conds.push(eq(assignments.clientId, f.cliente_id));
      if (f.desde) conds.push(gte(assignments.createdAt, new Date(`${f.desde}T00:00:00-03:00`)));
      if (f.hasta) conds.push(lte(assignments.createdAt, new Date(`${f.hasta}T23:59:59-03:00`)));
      const rows = await ctx.db
        .select({
          id: assignments.id,
          title: sql<string>`json_extract(${assignments.snapshot}, '$.title')`,
          status: assignments.status,
          stage: assignments.stage,
          expiresAt: assignments.expiresAt,
          submittedAt: assignments.submittedAt,
          codeLast4: assignments.codeLast4,
          createdAt: assignments.createdAt,
          clientId: clients.id,
          clientName: clients.name,
          company: clients.company,
        })
        .from(assignments)
        .innerJoin(clients, eq(clients.id, assignments.clientId))
        .where(conds.length ? and(...conds) : undefined)
        .orderBy(desc(assignments.createdAt))
        .limit(500);
      const out = rows
        .map((r) => ({ ...r, status: effectiveStatus(r) }))
        .filter((r) => !f.estado || r.status === f.estado)
        .slice(0, f.limite)
        .map((r) => ({
          id: r.id,
          titulo: r.title,
          cliente: { id: r.clientId, nombre: r.clientName, empresa: r.company },
          estado: r.status,
          estado_texto: STATUS_LABELS[r.status],
          etapa: r.stage,
          codigo: maskedCode(r.codeLast4),
          vence: iso(r.expiresAt),
          enviado: iso(r.submittedAt),
          creado: iso(r.createdAt),
        }));
      return jsonOut(out, "cuestionarios");
    },
  }),

  defineTool({
    name: "ver_respuestas",
    title: "Ver las respuestas",
    description:
      "Las respuestas de un cuestionario en Markdown, solo lo que aplicó, con tus notas internas. Cada foto, audio o video aparece con su id para pedirlo con ver_archivo. Si el cliente aceptó un aviso sin IA, solo viene el texto.",
    scope: "cebador:leer",
    input: z.object({ cuestionario_id: z.string().min(1).max(64) }),
    annotations: { readOnlyHint: true },
    async run(ctx, { cuestionario_id }) {
      return textOut(await answersMarkdown(ctx, cuestionario_id), `cuestionario:${cuestionario_id}`);
    },
  }),

  defineTool({
    name: "ver_archivo",
    title: "Ver una foto, un audio o un video",
    description: `Un archivo de una respuesta, de a uno. Las fotos vienen dentro de la respuesta para mirarlas. Los audios y videos vienen como un link que dura ${URL_TTL_SEC / 60} minutos: no lo compartas.`,
    scope: "cebador:leer",
    input: z.object({ archivo_id: z.string().min(1).max(64) }),
    annotations: { readOnlyHint: true, openWorldHint: false },
    async run(ctx, { archivo_id }) {
      const f = await ctx.db.query.answerFiles.findFirst({ where: eq(answerFiles.id, archivo_id) });
      if (!f || f.status !== "ready") throw new HttpError(404, "No encontré ese archivo");
      const a = await getAssignment(ctx.db, f.assignmentId);
      if (!consentAllowsAi(a.snapshot as TemplateSnapshot)) {
        throw new HttpError(
          403,
          "El cliente aceptó un aviso que no menciona inteligencia artificial: sus fotos, audios y videos no se entregan por acá. Se pueden ver en el panel.",
        );
      }
      const target = `archivo:${f.id}`;
      if (f.kind === "photo" && f.bytes <= INLINE_PHOTO_MAX_BYTES) {
        const obj = await ctx.env.FILES.get(f.r2Key);
        if (!obj) throw new HttpError(404, "El archivo no está en el almacenamiento");
        const data = b64encode(new Uint8Array(await obj.arrayBuffer()));
        return {
          content: [
            { type: "image", data, mimeType: f.mime },
            { type: "text", text: `Foto ${f.id} del cuestionario ${a.id}.` },
          ],
          target,
        };
      }
      const url = await presignGet(ctx.env, f.r2Key);
      return jsonOut(
        {
          id: f.id,
          tipo: f.kind,
          mime: f.mime,
          bytes: f.bytes,
          duracion_ms: f.durationMs,
          link: url,
          vence_en_minutos: URL_TTL_SEC / 60,
          aviso: "El link lo puede abrir cualquiera que lo tenga mientras dura. No lo pegues en otro lado.",
        },
        target,
      );
    },
  }),

  defineTool({
    name: "listar_plantillas",
    title: "Listar plantillas",
    description: "Las plantillas con su estado (borrador o publicada), versión, si están archivadas y cuántas veces se asignaron.",
    scope: "cebador:leer",
    input: z.object({ incluir_archivadas: z.boolean().default(false) }),
    annotations: { readOnlyHint: true },
    async run(ctx, { incluir_archivadas }) {
      const rows = await ctx.db
        .select({
          id: templates.id,
          title: templates.title,
          description: templates.description,
          status: templates.status,
          version: templates.version,
          archived: templates.archived,
          aiConsent: templates.aiConsent,
          updatedAt: templates.updatedAt,
          n: assignmentCount("templates"),
        })
        .from(templates)
        .where(incluir_archivadas ? undefined : eq(templates.archived, false))
        .orderBy(desc(templates.updatedAt));
      return jsonOut(
        rows.map((r) => ({
          id: r.id,
          titulo: r.title,
          presentacion: r.description,
          estado: r.status === "published" ? "publicada" : "borrador",
          version: r.version,
          archivada: r.archived,
          aviso_con_ia: r.aiConsent,
          asignada: Number(r.n),
          actualizada: iso(r.updatedAt),
        })),
        "plantillas",
      );
    },
  }),

  defineTool({
    name: "ver_plantilla",
    title: "Ver una plantilla",
    description:
      "Una plantilla completa: partes, preguntas con su tipo, opciones y condiciones, y el aviso de consentimiento. Sirve de base para crear_borrador o editar_borrador.",
    scope: "cebador:leer",
    input: z.object({ plantilla_id: z.string().min(1).max(64) }),
    annotations: { readOnlyHint: true },
    async run(ctx, { plantilla_id }) {
      const { meta, tree } = await loadTemplate(ctx.db, plantilla_id);
      return jsonOut(
        {
          id: meta.id,
          estado: meta.status === "published" ? "publicada" : "borrador",
          version: meta.version,
          archivada: meta.archived,
          panel: panelLink(ctx.env, `/admin/plantillas/${meta.id}`),
          plantilla: tree,
        },
        `plantilla:${plantilla_id}`,
      );
    },
  }),
];
