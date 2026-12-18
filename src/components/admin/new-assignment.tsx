"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { Alert, Button, Dialog, Field, Input, Select } from "../ui";
import { ClientForm } from "./client-form";
import { ShareCode } from "./share-code";

type ClientRow = { id: string; name: string; company: string | null; email: string | null; phone: string | null };
type TemplateRow = { id: string; title: string; status: string; archived: boolean; version: number };
type Created = { id: string; code: string; link: string };

/** Dialog to give a client a questionnaire: pick client, template and expiry, then share the code. */
export function NewAssignmentDialog({
  open,
  onClose,
  onCreated,
  clientId: fixedClient,
}: {
  open: boolean;
  onClose: () => void;
  onCreated?: () => void;
  clientId?: string;
}) {
  const [clients, setClients] = useState<ClientRow[]>([]);
  const [templates, setTemplates] = useState<TemplateRow[]>([]);
  const [clientId, setClientId] = useState(fixedClient ?? "");
  const [templateId, setTemplateId] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [newClient, setNewClient] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<Created | null>(null);

  const loadLists = async (selectClient?: string) => {
    const [c, t] = await Promise.all([
      api<{ clients: ClientRow[] }>("/api/admin/clients"),
      api<{ templates: TemplateRow[] }>("/api/admin/templates"),
    ]);
    setClients(c.clients);
    const usable = t.templates.filter((x) => x.status === "published" && !x.archived);
    setTemplates(usable);
    if (selectClient) setClientId(selectClient);
    if (usable.length === 1) setTemplateId((v) => v || usable[0].id);
  };

  useEffect(() => {
    if (!open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCreated(null);
    setError(null);
    setNewClient(false);
    setClientId(fixedClient ?? "");
    setExpiresAt("");
    loadLists().catch((e) => setError((e as Error).message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  const client = clients.find((c) => c.id === clientId);
  const template = templates.find((t) => t.id === templateId);

  return (
    <Dialog open={open} onClose={onClose} title={created ? "Listo para mandar" : "Nuevo cuestionario"} wide>
      {created && client && template ? (
        <>
          <ShareCode
            code={created.code}
            link={created.link}
            clientName={client.name}
            clientEmail={client.email}
            clientPhone={client.phone}
            title={template.title}
          />
          <div className="mt-5 flex justify-end">
            <Button onClick={onClose}>Listo</Button>
          </div>
        </>
      ) : newClient ? (
        <>
          <p className="mb-3 text-sm text-gray-600">Cliente nuevo</p>
          <ClientForm
            compact
            onCancel={() => setNewClient(false)}
            onSaved={async (id) => {
              setNewClient(false);
              await loadLists(id);
            }}
          />
        </>
      ) : (
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            setError(null);
            try {
              const r = await api<Created>("/api/admin/assignments", {
                method: "POST",
                body: { clientId, templateId, expiresAt: expiresAt || null },
              });
              setCreated(r);
              onCreated?.();
            } catch (err) {
              setError((err as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          <Field label="Cliente" htmlFor="na-client">
            <div className="flex gap-2">
              <Select
                id="na-client"
                required
                value={clientId}
                disabled={Boolean(fixedClient)}
                onChange={(e) => setClientId(e.target.value)}
                className="flex-1"
              >
                <option value="">Elegí un cliente…</option>
                {clients.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.company ? ` · ${c.company}` : ""}
                  </option>
                ))}
              </Select>
              {!fixedClient && (
                <Button type="button" variant="outline" onClick={() => setNewClient(true)}>
                  + Nuevo
                </Button>
              )}
            </div>
          </Field>
          <Field
            label="Plantilla"
            htmlFor="na-template"
            hint={templates.length === 0 ? "No hay plantillas publicadas. Publicá una en Plantillas." : undefined}
          >
            <Select id="na-template" required value={templateId} onChange={(e) => setTemplateId(e.target.value)}>
              <option value="">Elegí una plantilla…</option>
              {templates.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.title} (versión {t.version})
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Vence (opcional)" htmlFor="na-exp" hint="Hasta el final de ese día. Lo podés cambiar después.">
            <Input
              id="na-exp"
              type="date"
              className="max-w-56"
              value={expiresAt}
              min={new Date().toLocaleDateString("en-CA")}
              onChange={(e) => setExpiresAt(e.target.value)}
            />
          </Field>
          {error && <Alert tone="error">{error}</Alert>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>
              Cancelar
            </Button>
            <Button type="submit" loading={busy}>
              Crear y ver el código
            </Button>
          </div>
        </form>
      )}
    </Dialog>
  );
}
