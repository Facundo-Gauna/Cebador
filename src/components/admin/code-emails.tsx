"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { Alert, Badge, Button, Card } from "../ui";

type CodeEmail = {
  id: string;
  to: string;
  subject: string;
  text: string;
  status: "pending" | "sent" | "discarded";
  createdAt: string;
  sentAt: string | null;
};

/**
 * Emails with the code that a model connected by MCP left ready. Nothing goes
 * out until you press Send here.
 */
export function CodeEmails({ assignmentId }: { assignmentId: string }) {
  const [emails, setEmails] = useState<CodeEmail[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<{ emails: CodeEmail[] }>(`/api/admin/assignments/${assignmentId}/emails`).then(
      (r) => setEmails(r.emails),
      (e) => setError((e as Error).message),
    );
  }, [assignmentId]);

  useEffect(load, [load]);

  if (!emails.length && !error) return null;

  const act = async (id: string, action: "send" | "discard") => {
    setBusy(`${id}:${action}`);
    setError(null);
    try {
      await api(`/api/admin/code-emails/${id}`, { method: "POST", body: { action } });
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  return (
    <section className="mb-6">
      <h2 className="mb-2 text-lg font-semibold">Mails con el código</h2>
      {error && (
        <Alert tone="error" className="mb-3">
          {error}
        </Alert>
      )}
      <div className="space-y-3">
        {emails.map((m) => (
          <Card key={m.id} className="p-4">
            <div className="mb-2 flex flex-wrap items-center gap-2">
              {m.status === "pending" && <Badge tone="yellow">Esperando que lo mandes</Badge>}
              {m.status === "sent" && <Badge tone="green">Mandado {m.sentAt ? fmtDateTime(m.sentAt) : ""}</Badge>}
              {m.status === "discarded" && <Badge tone="gray">Descartado</Badge>}
              <span className="text-sm text-gray-500">Preparado por una app conectada el {fmtDateTime(m.createdAt)}</span>
            </div>
            <p className="text-sm">
              <strong>Para:</strong> {m.to}
            </p>
            <p className="mb-2 text-sm">
              <strong>Asunto:</strong> {m.subject}
            </p>
            <pre className="rounded-lg bg-cream-50 p-3 text-sm whitespace-pre-wrap">{m.text}</pre>
            {m.status === "pending" && (
              <div className="mt-3 flex gap-2">
                <Button loading={busy === `${m.id}:send`} disabled={busy !== null} onClick={() => void act(m.id, "send")}>
                  Mandar
                </Button>
                <Button variant="ghost" loading={busy === `${m.id}:discard`} disabled={busy !== null} onClick={() => void act(m.id, "discard")}>
                  Descartar
                </Button>
              </div>
            )}
          </Card>
        ))}
      </div>
    </section>
  );
}
