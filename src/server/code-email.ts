import { and, desc, eq } from "drizzle-orm";
import { clients, codeEmails } from "@/db/schema";
import { randomId } from "@/lib/codes";
import type { TemplateSnapshot } from "@/lib/questions";
import { effectiveStatus, getAssignment, revealCode, WRITABLE } from "./assignments";
import { getBranding } from "./branding";
import type { DB } from "./db";
import { escapeHtml, layout, sendMail, type Mail } from "./email";
import type { Env } from "./env";
import { HttpError } from "./errors";

export type CodeEmailInput = {
  brandName: string;
  clientName: string;
  title: string;
  /** The code, or a masked version for previews the model sees. */
  code: string;
  link: string;
  message: string;
  expiresAt: Date | null;
};

export const DEFAULT_SUBJECT = "Tu cuestionario para empezar";

function day(d: Date): string {
  return d.toLocaleDateString("es-AR", { timeZone: "America/Argentina/Cordoba" });
}

/** The email a client gets with their code. Built when it is sent, so the code is never stored in plain text. */
export function buildCodeEmail(i: CodeEmailInput, subject: string): Omit<Mail, "to"> {
  const from = i.brandName.trim() || "Cebador";
  const first = i.clientName.trim().split(/\s+/)[0] || "";
  const greeting = first ? `Hola ${first}:` : "Hola:";
  const intro = `Te mando el cuestionario "${i.title}" para conocer tu proyecto. Lo podés completar desde el celular o la compu, y guarda lo que vas respondiendo.`;
  const expiry = i.expiresAt ? `El código vence el ${day(i.expiresAt)}.` : "";
  const message = i.message.trim();
  const text = [
    greeting,
    "",
    ...(message ? [message, ""] : []),
    intro,
    "",
    `Entrá acá: ${i.link}`,
    `O abrí la página y escribí este código: ${i.code}`,
    ...(expiry ? ["", expiry] : []),
    "",
    `Saludos,`,
    from,
  ].join("\n");
  const html = layout(
    i.title,
    `<p>${escapeHtml(greeting)}</p>
${message ? `<p style="white-space:pre-line">${escapeHtml(message)}</p>` : ""}
<p>${escapeHtml(intro)}</p>
<p><a href="${escapeHtml(i.link)}" style="display:inline-block;background:#3f6b3a;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;font-weight:bold">Abrir el cuestionario</a></p>
<p>O abrí la página y escribí este código:</p>
<p style="font-size:24px;letter-spacing:4px;font-weight:bold;font-family:monospace">${escapeHtml(i.code)}</p>
${expiry ? `<p>${escapeHtml(expiry)}</p>` : ""}
<p>Saludos,<br>${escapeHtml(from)}</p>`,
  );
  return { subject: subject.trim() || DEFAULT_SUBJECT, text, html };
}

/** Questionnaire, client and branding needed to build the email. */
async function emailContext(db: DB, assignmentId: string) {
  const a = await getAssignment(db, assignmentId);
  const client = await db.query.clients.findFirst({ where: eq(clients.id, a.clientId) });
  if (!client) throw new HttpError(404, "No encontré el cliente de ese cuestionario");
  const branding = await getBranding(db);
  return { a, client, branding, title: (a.snapshot as TemplateSnapshot).title };
}

function assertSendable(a: Awaited<ReturnType<typeof getAssignment>>) {
  if (a.dataDeletedAt) throw new HttpError(400, "Las respuestas de este cuestionario se borraron; asigná uno nuevo");
  if (!WRITABLE.includes(effectiveStatus(a))) {
    throw new HttpError(400, "Este cuestionario no espera respuestas (está enviado, revocado o vencido)");
  }
}

/**
 * Leaves an email ready in the panel. Nothing goes out until an admin presses
 * Send. The address is always the one in the client's record.
 */
export async function prepareCodeEmail(
  db: DB,
  input: { assignmentId: string; subject?: string; message?: string; adminId: string; preparedBy: string },
) {
  const { a, client, branding, title } = await emailContext(db, input.assignmentId);
  assertSendable(a);
  if (!client.email) throw new HttpError(400, "El cliente no tiene mail en su ficha. Cargalo con editar_cliente.");
  const id = randomId();
  const subject = input.subject?.trim() || DEFAULT_SUBJECT;
  const message = input.message?.trim() ?? "";
  await db.insert(codeEmails).values({
    id,
    assignmentId: a.id,
    toEmail: client.email,
    subject,
    message,
    preparedBy: input.preparedBy,
    createdBy: input.adminId,
  });
  const preview = buildCodeEmail(
    {
      brandName: branding.name,
      clientName: client.name,
      title,
      code: `••••-${a.codeLast4}`,
      link: "(link con el código)",
      message,
      expiresAt: a.expiresAt,
    },
    subject,
  );
  return { id, to: client.email, subject: preview.subject, text: preview.text };
}

/** Emails waiting for confirmation (and the ones already sent) of a questionnaire, with the real text. */
export async function listCodeEmails(db: DB, env: Env, assignmentId: string) {
  const rows = await db
    .select()
    .from(codeEmails)
    .where(eq(codeEmails.assignmentId, assignmentId))
    .orderBy(desc(codeEmails.createdAt))
    .limit(20);
  if (!rows.length) return [];
  const { a, client, branding, title } = await emailContext(db, assignmentId);
  const { code, link } = await revealCode(env, a);
  return rows.map((r) => {
    const mail = buildCodeEmail(
      { brandName: branding.name, clientName: client.name, title, code, link, message: r.message, expiresAt: a.expiresAt },
      r.subject,
    );
    return {
      id: r.id,
      to: r.toEmail,
      subject: mail.subject,
      text: mail.text,
      status: r.status,
      createdAt: r.createdAt,
      sentAt: r.sentAt,
    };
  });
}

/** An admin pressed Send: the email goes out through Brevo with the current code. */
export async function sendCodeEmail(db: DB, env: Env, id: string, adminId: string) {
  const row = await db.query.codeEmails.findFirst({ where: eq(codeEmails.id, id) });
  if (!row) throw new HttpError(404, "No encontré ese mail");
  if (row.status !== "pending") throw new HttpError(400, "Ese mail ya se mandó o se descartó");
  const { a, client, branding, title } = await emailContext(db, row.assignmentId);
  assertSendable(a);
  const { code, link } = await revealCode(env, a);
  const mail = buildCodeEmail(
    { brandName: branding.name, clientName: client.name, title, code, link, message: row.message, expiresAt: a.expiresAt },
    row.subject,
  );
  // Mark it first so two clicks can't send it twice.
  const claimed = await db
    .update(codeEmails)
    .set({ status: "sent", sentBy: adminId, sentAt: new Date() })
    .where(and(eq(codeEmails.id, id), eq(codeEmails.status, "pending")))
    .returning({ id: codeEmails.id });
  if (!claimed.length) throw new HttpError(400, "Ese mail ya se mandó o se descartó");
  try {
    await sendMail(env, { ...mail, to: [row.toEmail] });
  } catch (e) {
    await db.update(codeEmails).set({ status: "pending", sentBy: null, sentAt: null }).where(eq(codeEmails.id, id));
    console.error(e);
    throw new HttpError(502, "No se pudo mandar el mail. Probá de nuevo en un rato.");
  }
}

export async function discardCodeEmail(db: DB, id: string) {
  const res = await db
    .update(codeEmails)
    .set({ status: "discarded" })
    .where(and(eq(codeEmails.id, id), eq(codeEmails.status, "pending")))
    .returning({ id: codeEmails.id });
  if (!res.length) throw new HttpError(400, "Ese mail ya se mandó o se descartó");
}
