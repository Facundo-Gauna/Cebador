import { user } from "@/db/schema";
import { describeDevice, type DeviceInfo } from "@/lib/device";
import type { DB } from "./db";
import { escapeHtml, layout, sendMail } from "./email";
import { appUrl, type Env } from "./env";

export async function notifySubmitted(
  db: DB,
  env: Env,
  info: { assignmentId: string; clientName: string; company: string; templateTitle: string; at: Date; device: DeviceInfo },
) {
  const admins = await db.select({ email: user.email }).from(user);
  if (!admins.length) return;
  const when = info.at.toLocaleString("es-AR", {
    timeZone: "America/Argentina/Cordoba",
    dateStyle: "long",
    timeStyle: "short",
  });
  const who = info.company ? `${info.clientName} (${info.company})` : info.clientName;
  const link = `${appUrl(env)}/admin/cuestionarios/${info.assignmentId}`;
  const device = describeDevice(info.device);
  const text = `${who} terminó "${info.templateTitle}".\n\nCuándo: ${when}\nDesde: ${device}\n\nVer respuestas: ${link}`;
  const html = layout(
    `${who} terminó el cuestionario`,
    `<p><strong>${escapeHtml(info.templateTitle)}</strong></p>
<p>Cuándo: ${escapeHtml(when)}<br>Desde: ${escapeHtml(device)}</p>
<p><a href="${escapeHtml(link)}" style="display:inline-block;background:#3f6b3a;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Ver respuestas</a></p>`,
  );
  await sendMail(env, {
    to: admins.map((a) => a.email),
    subject: `${who} terminó el cuestionario`,
    text,
    html,
  });
}
