import { eq } from "drizzle-orm";
import { z } from "zod";
import { clients, templates } from "@/db/schema";
import { randomId } from "@/lib/codes";
import { clientSchema } from "@/lib/schemas";
import { STATUS_LABELS } from "@/lib/status";
import { changeStatus, createAssignment, endOfDayAr, getAssignment, rotateCode } from "../assignments";
import { prepareCodeEmail } from "../code-email";
import { HttpError } from "../errors";
import { loadTemplate, saveTemplate } from "../templates";
import { assertMediaReady, idsOf, parseDraft } from "./drafts";
import { panelLink } from "./read";
import { defineTool, jsonOut, maskedCode, type McpCtx } from "./tool";

const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Usá el formato AAAA-MM-DD");
const id = z.string().min(1).max(64);

const TREE_HELP =
  'Misma forma que devuelve ver_plantilla en "plantilla": { title, description, consentText, aiConsent, sections: [{ id, title, description, content, condition, questions: [{ id, type, prompt, help, required, config, content, condition }] }] }. Los ids que falten se generan solos; las condiciones solo pueden depender de preguntas anteriores.';

function validationError(e: z.ZodError): HttpError {
  return new HttpError(400, e.issues[0]?.message ?? "Datos inválidos");
}

async function newDraft(ctx: McpCtx, tree: ReturnType<typeof parseDraft>) {
  await assertMediaReady(ctx.db, tree);
  const templateId = randomId();
  await ctx.db.insert(templates).values({ id: templateId, title: tree.title, createdBy: ctx.userId, updatedBy: ctx.userId });
  await saveTemplate(ctx.db, templateId, tree, ctx.userId);
  return templateId;
}

export const writeTools = [
  defineTool({
    name: "crear_cliente",
    title: "Crear un cliente",
    description: "Carga un cliente nuevo con las mismas validaciones del panel. Devuelve su id.",
    scope: "cebador:escribir",
    input: z.object({
      nombre: z.string().max(200),
      empresa: z.string().max(200).optional(),
      mail: z.string().max(320).optional(),
      telefono: z.string().max(60).optional(),
      notas: z.string().max(4000).optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run(ctx, a) {
      const parsed = clientSchema.safeParse({ name: a.nombre, company: a.empresa, email: a.mail, phone: a.telefono, notes: a.notas });
      if (!parsed.success) throw validationError(parsed.error);
      const clientId = randomId();
      await ctx.db.insert(clients).values({ id: clientId, ...parsed.data, createdBy: ctx.userId, updatedBy: ctx.userId });
      return jsonOut({ id: clientId, panel: panelLink(ctx.env, `/admin/clientes/${clientId}`) }, `cliente:${clientId}`);
    },
  }),

  defineTool({
    name: "editar_cliente",
    title: "Editar un cliente",
    description: "Cambia los datos de la ficha de un cliente. Solo cambia los campos que mandes.",
    scope: "cebador:escribir",
    input: z.object({
      cliente_id: id,
      nombre: z.string().max(200).optional(),
      empresa: z.string().max(200).optional(),
      mail: z.string().max(320).optional(),
      telefono: z.string().max(60).optional(),
      notas: z.string().max(4000).optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    async run(ctx, a) {
      const c = await ctx.db.query.clients.findFirst({ where: eq(clients.id, a.cliente_id) });
      if (!c) throw new HttpError(404, "No encontré ese cliente");
      const parsed = clientSchema.safeParse({
        name: a.nombre ?? c.name,
        company: a.empresa ?? c.company,
        email: a.mail ?? c.email,
        phone: a.telefono ?? c.phone,
        notes: a.notas ?? c.notes,
      });
      if (!parsed.success) throw validationError(parsed.error);
      await ctx.db
        .update(clients)
        .set({ ...parsed.data, updatedBy: ctx.userId, updatedAt: new Date() })
        .where(eq(clients.id, c.id));
      return jsonOut({ ok: true, id: c.id }, `cliente:${c.id}`);
    },
  }),

  defineTool({
    name: "asignar_plantilla",
    title: "Asignar una plantilla a un cliente",
    description:
      "Crea un cuestionario para un cliente a partir de una plantilla publicada, con vencimiento opcional, y genera su código. Devuelve los últimos 4 caracteres del código y el link al cuestionario en el panel; el código completo solo se ve en el panel. Para mandárselo al cliente usá preparar_mail_codigo.",
    scope: "cebador:escribir",
    input: z.object({
      cliente_id: id,
      plantilla_id: id,
      vence: dateStr.optional().describe("Último día para responder (AAAA-MM-DD), hora de Argentina"),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run(ctx, a) {
      const client = await ctx.db.query.clients.findFirst({ where: eq(clients.id, a.cliente_id) });
      if (!client) throw new HttpError(404, "No encontré ese cliente");
      const expiresAt = a.vence ? endOfDayAr(a.vence) : null;
      if (expiresAt && expiresAt.getTime() < Date.now()) throw new HttpError(400, "La fecha de vencimiento ya pasó");
      const created = await createAssignment(
        ctx.db,
        ctx.env,
        { clientId: client.id, templateId: a.plantilla_id, expiresAt },
        ctx.userId,
      );
      const last4 = created.code.replace(/-/g, "").slice(-4);
      return jsonOut(
        {
          id: created.id,
          codigo: maskedCode(last4),
          panel: panelLink(ctx.env, `/admin/cuestionarios/${created.id}`),
          siguiente: "El código completo y el link para el cliente están en el panel. Podés dejar el mail listo con preparar_mail_codigo.",
        },
        `cuestionario:${created.id}`,
      );
    },
  }),

  defineTool({
    name: "cambiar_codigo",
    title: "Cambiar el código de un cuestionario",
    description:
      "Le da un código nuevo a un cuestionario. El código anterior y su link dejan de funcionar enseguida; las respuestas se mantienen.",
    scope: "cebador:escribir",
    input: z.object({ cuestionario_id: id }),
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run(ctx, { cuestionario_id }) {
      const a = await getAssignment(ctx.db, cuestionario_id);
      if (a.dataDeletedAt) throw new HttpError(400, "Las respuestas de este cuestionario se borraron; asigná uno nuevo");
      const fresh = await rotateCode(ctx.db, ctx.env, a.id, ctx.userId);
      return jsonOut(
        {
          id: a.id,
          codigo: maskedCode(fresh.code.replace(/-/g, "").slice(-4)),
          panel: panelLink(ctx.env, `/admin/cuestionarios/${a.id}`),
        },
        `cuestionario:${a.id}`,
      );
    },
  }),

  defineTool({
    name: "crear_borrador",
    title: "Crear una plantilla borrador",
    description: `Crea una plantilla nueva como borrador. Tres formas: solo "titulo" (empieza con una parte y una pregunta), "copiar_de" con el id de otra plantilla (también sirve para cambiar una publicada sin tocarla), o "plantilla" completa. ${TREE_HELP} Publicar se hace solo desde el panel.`,
    scope: "cebador:escribir",
    input: z.object({
      titulo: z.string().trim().min(1).max(300).optional(),
      copiar_de: id.optional(),
      plantilla: z.record(z.string(), z.unknown()).optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false },
    async run(ctx, a) {
      let input: unknown;
      if (a.plantilla) input = a.titulo ? { ...a.plantilla, title: a.titulo } : a.plantilla;
      else if (a.copiar_de) {
        const { tree } = await loadTemplate(ctx.db, a.copiar_de);
        input = { ...tree, title: a.titulo ?? `${tree.title} (copia)` };
      } else {
        input = {
          title: a.titulo ?? "Plantilla sin título",
          sections: [{ title: "Parte 1", questions: [{ type: "short_text", prompt: "", required: true, config: {} }] }],
        };
      }
      const tree = parseDraft(input);
      const templateId = await newDraft(ctx, tree);
      return jsonOut(
        {
          id: templateId,
          estado: "borrador",
          panel: panelLink(ctx.env, `/admin/plantillas/${templateId}`),
          siguiente: "Revisala y publicala desde el panel para poder asignarla.",
        },
        `plantilla:${templateId}`,
      );
    },
  }),

  defineTool({
    name: "editar_borrador",
    title: "Editar una plantilla borrador",
    description: `Reemplaza el contenido completo de una plantilla que está en borrador. Las publicadas no se editan por acá: copialas con crear_borrador. ${TREE_HELP}`,
    scope: "cebador:escribir",
    input: z.object({ plantilla_id: id, plantilla: z.record(z.string(), z.unknown()) }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    async run(ctx, a) {
      const { meta, tree: current } = await loadTemplate(ctx.db, a.plantilla_id);
      if (meta.archived) throw new HttpError(400, "La plantilla está archivada");
      if (meta.status !== "draft") {
        throw new HttpError(
          400,
          "Esa plantilla está publicada y se sigue asignando. Copiala como borrador nuevo con crear_borrador y copiar_de.",
        );
      }
      const tree = parseDraft(a.plantilla, idsOf(current));
      await assertMediaReady(ctx.db, tree);
      await saveTemplate(ctx.db, meta.id, tree, ctx.userId);
      return jsonOut(
        { ok: true, id: meta.id, estado: "borrador", panel: panelLink(ctx.env, `/admin/plantillas/${meta.id}`) },
        `plantilla:${meta.id}`,
      );
    },
  }),

  defineTool({
    name: "reabrir_cuestionario",
    title: "Reabrir un cuestionario",
    description:
      "Deja que el cliente vuelva a entrar y cambiar sus respuestas. También levanta un código revocado o vencido. No sirve si las respuestas se borraron.",
    scope: "cebador:escribir",
    input: z.object({ cuestionario_id: id }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    async run(ctx, { cuestionario_id }) {
      const status = await changeStatus(ctx.db, cuestionario_id, { action: "reopen" }, ctx.userId);
      return jsonOut({ id: cuestionario_id, estado: status, estado_texto: STATUS_LABELS[status] }, `cuestionario:${cuestionario_id}`);
    },
  }),

  defineTool({
    name: "revocar_codigo",
    title: "Revocar el código de un cuestionario",
    description:
      "Corta el acceso del cliente: el código y su link dejan de funcionar. El cuestionario y sus respuestas quedan como registro y se puede reabrir después.",
    scope: "cebador:escribir",
    input: z.object({ cuestionario_id: id }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    async run(ctx, { cuestionario_id }) {
      const status = await changeStatus(ctx.db, cuestionario_id, { action: "revoke" }, ctx.userId);
      return jsonOut({ id: cuestionario_id, estado: status, estado_texto: STATUS_LABELS[status] }, `cuestionario:${cuestionario_id}`);
    },
  }),

  defineTool({
    name: "cambiar_vencimiento",
    title: "Cambiar el vencimiento",
    description: "Cambia el último día para responder (AAAA-MM-DD, hora de Argentina), o lo saca con null.",
    scope: "cebador:escribir",
    input: z.object({ cuestionario_id: id, vence: dateStr.nullable() }),
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true },
    async run(ctx, { cuestionario_id, vence }) {
      const status = await changeStatus(ctx.db, cuestionario_id, { action: "expiry", expiresAt: vence }, ctx.userId);
      return jsonOut(
        { id: cuestionario_id, vence, estado: status, estado_texto: STATUS_LABELS[status] },
        `cuestionario:${cuestionario_id}`,
      );
    },
  }),

  defineTool({
    name: "preparar_mail_codigo",
    title: "Preparar el mail con el código",
    description:
      "Deja listo en el panel el mail con el código y el link para el cliente, a la dirección de su ficha. No lo manda: queda esperando que el administrador lo revise y toque Mandar en el panel. Podés sumar un mensaje personal y un asunto.",
    scope: "cebador:escribir",
    input: z.object({
      cuestionario_id: id,
      mensaje: z.string().max(2000).optional().describe("Un párrafo personal que va antes del código"),
      asunto: z.string().max(150).optional(),
    }),
    annotations: { readOnlyHint: false, destructiveHint: false, openWorldHint: false },
    async run(ctx, a) {
      const prepared = await prepareCodeEmail(ctx.db, {
        assignmentId: a.cuestionario_id,
        subject: a.asunto,
        message: a.mensaje,
        adminId: ctx.userId,
        preparedBy: ctx.clientId,
      });
      return jsonOut(
        {
          id: prepared.id,
          para: prepared.to,
          asunto: prepared.subject,
          vista_previa: prepared.text,
          estado: "esperando confirmación",
          confirmar_en: panelLink(ctx.env, `/admin/cuestionarios/${a.cuestionario_id}`),
          aviso: "El mail no se mandó. El administrador lo revisa y lo manda desde el panel.",
        },
        `cuestionario:${a.cuestionario_id}`,
      );
    },
  }),
];
