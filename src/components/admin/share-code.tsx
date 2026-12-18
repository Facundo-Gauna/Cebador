"use client";

import { useState } from "react";
import { Button } from "../ui";

export function shareText(name: string, title: string, link: string, code: string) {
  return `Hola${name ? ` ${name.split(" ")[0]}` : ""}, te paso el cuestionario "${title}". Entrá desde este link: ${link}\n\nSi te pide un código, es ${code}. Tus respuestas se guardan solas, así que podés hacerlo en varias veces.`;
}

export function CopyButton({ text, label = "Copiar" }: { text: string; label?: string }) {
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
}: {
  code: string;
  link: string;
  clientName: string;
  clientEmail?: string | null;
  clientPhone?: string | null;
  title: string;
}) {
  const text = shareText(clientName, title, link, code);
  const phone = (clientPhone ?? "").replace(/\D/g, "");
  const wa = `https://wa.me/${phone}?text=${encodeURIComponent(text)}`;
  const mail = `mailto:${clientEmail ?? ""}?subject=${encodeURIComponent(title)}&body=${encodeURIComponent(text)}`;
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
      <div className="flex flex-wrap gap-2">
        <CopyButton text={text} label="Copiar mensaje" />
        <a href={wa} target="_blank" rel="noreferrer">
          <Button type="button" variant="secondary" size="sm">
            Mandar por WhatsApp
          </Button>
        </a>
        <a href={mail}>
          <Button type="button" variant="secondary" size="sm">
            Mandar por mail
          </Button>
        </a>
      </div>
      <p className="text-xs text-gray-500">
        El código queda guardado: podés volver a verlo desde el cuestionario cuando quieras.
      </p>
    </div>
  );
}
