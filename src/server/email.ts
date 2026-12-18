import type { Env } from "./env";

export type Mail = {
  to: string[];
  subject: string;
  text: string;
  html: string;
};

/**
 * Sends a transactional email through Brevo. Without BREVO_API_KEY (local
 * development) the email is printed in the console instead.
 */
export async function sendMail(env: Env, mail: Mail): Promise<void> {
  if (!env.BREVO_API_KEY) {
    console.log(
      `\n[email] Para: ${mail.to.join(", ")}\n[email] Asunto: ${mail.subject}\n${mail.text}\n`,
    );
    return;
  }
  if (!env.BREVO_SENDER_EMAIL) throw new Error("Missing BREVO_SENDER_EMAIL");
  const res = await fetch("https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: {
      "api-key": env.BREVO_API_KEY,
      "content-type": "application/json",
      accept: "application/json",
    },
    body: JSON.stringify({
      sender: { email: env.BREVO_SENDER_EMAIL, name: env.BREVO_SENDER_NAME || "Cebador" },
      to: mail.to.map((email) => ({ email })),
      subject: mail.subject,
      textContent: mail.text,
      htmlContent: mail.html,
    }),
  });
  if (!res.ok) {
    throw new Error(`Brevo error ${res.status}: ${await res.text()}`);
  }
}

export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Simple branded layout for every email. */
export function layout(title: string, bodyHtml: string): string {
  return `<!doctype html><html lang="es"><body style="margin:0;background:#f4f1ea;font-family:Arial,Helvetica,sans-serif;color:#1f2a1f">
<div style="max-width:520px;margin:0 auto;padding:24px">
<div style="font-weight:bold;font-size:18px;color:#3f6b3a;margin-bottom:16px">Cebador</div>
<div style="background:#fff;border-radius:12px;padding:24px">
<h1 style="font-size:20px;margin:0 0 12px">${escapeHtml(title)}</h1>
${bodyHtml}
</div></div></body></html>`;
}
