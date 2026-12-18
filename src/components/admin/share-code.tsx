"use client";

import { useState } from "react";
import { Button } from "../ui";

export function shareText(name: string, title: string, link: string, code: string) {
  return `Hola${name ? ` ${name.split(" ")[0]}` : ""}, te paso el cuestionario "${title}". Entrá desde este link: ${link}\n\nSi te pide un código, es ${code}. Tus respuestas se guardan solas, así que podés hacerlo en varias veces.`;
}

/** Friendly nudge for someone who hasn't finished. He sends it himself; nothing goes out automatically. */
export function reminderText(name: string, title: string, link: string, code: string, started: boolean) {
  const first = name ? ` ${name.split(" ")[0]}` : "";
  const where = started
    ? "Vi que empezaste, y lo que ya respondiste quedó guardado, así que seguís desde donde lo dejaste."
    : "Te lleva unos minutos y lo podés hacer en varias veces.";
  return `Hola${first}, ¿cómo va? Te recuerdo el cuestionario "${title}". ${where}\n\nEntrá desde acá: ${link}\nSi te pide un código, es ${code}.\n\nCualquier duda me escribís.`;
}

export function CopyButton({
  text,
  label = "Copiar",
  onCopied,
}: {
  text: string;
  label?: string;
  onCopied?: () => void;
}) {
  const [done, setDone] = useState(false);
  return (
    <Button
      type="button"
      variant="outline"
      size="sm"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          const ta = document.createElement("textarea");
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          ta.remove();
        }
        setDone(true);
        onCopied?.();
        setTimeout(() => setDone(false), 1500);
      }}
    >
      {done ? "Copiado ✓" : label}
    </Button>
  );
}

/** Code, link and ways to send them to the client. */
export function ShareCode({
  code,
  link,
  clientName,
  clientEmail,
  clientPhone,
  title,
  message,
  onShare,
}: {
  code: string;
  link: string;
  clientName: string;
  clientEmail?: string | null;
  clientPhone?: string | null;
  title: string;
  /** Text to send instead of the first invitation (a reminder, for example). */
  message?: string;
  /** Called when he copies the message or opens WhatsApp or mail with it. */
  onShare?: () => void;
}) {
  const text = message ?? shareText(clientName, title, link, code);
  const phone = (clientPhone ?? "").replace(/\D/g, "");
  const wa = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  const subject = message ? `Recordatorio: ${title}` : title;
  const mail = `mailto:${clientEmail ?? ""}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(text)}`;
  return (
    <div className="space-y-4">
      <div className="rounded-xl bg-cream-100 p-4 text-center">
        <p className="text-sm text-gray-600">Código</p>
        <p className="font-mono text-3xl font-semibold tracking-widest text-mate-800 select-all">{code}</p>
      </div>
      <div>
        <p className="mb-1 text-sm text-gray-600">Link (ya trae el código)</p>
        <div className="flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-lg border border-cream-200 bg-surface px-3 py-2 text-sm">{link}</code>
          <CopyButton text={link} />
        </div>
      </div>
      {message && (
        <div>
          <p className="mb-1 text-sm text-gray-600">Mensaje</p>
          <p className="rounded-lg border border-cream-200 bg-surface px-3 py-2 text-sm whitespace-pre-wrap">{text}</p>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <CopyButton text={text} label="Copiar mensaje" onCopied={onShare} />
        <a href={wa} target="_blank" rel="noreferrer" onClick={onShare}>
          <Button type="button" variant="secondary" size="sm">
            {message ? "Abrir en WhatsApp" : "Mandar por WhatsApp"}
          </Button>
        </a>
        <a href={mail} onClick={onShare}>
          <Button type="button" variant="secondary" size="sm">
            {message ? "Abrir en el mail" : "Mandar por mail"}
          </Button>
        </a>
      </div>
      <p className="text-xs text-gray-500">
        El código queda guardado: podés volver a verlo desde el cuestionario cuando quieras.
      </p>
    </div>
  );
}
