"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { Alert, Button, Field, Input, Textarea } from "../ui";

export type ClientInput = { name: string; company: string; email: string; phone: string; notes: string };

export const emptyClient: ClientInput = { name: "", company: "", email: "", phone: "", notes: "" };

/** Creates a client (no id) or edits one. Calls onSaved with the id. */
export function ClientForm({
  id,
  initial = emptyClient,
  onSaved,
  onCancel,
  compact,
}: {
  id?: string;
  initial?: ClientInput;
  onSaved: (id: string) => void;
  onCancel?: () => void;
  compact?: boolean;
}) {
  const [v, setV] = useState<ClientInput>(initial);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = (k: keyof ClientInput) => (e: { target: { value: string } }) => setV((x) => ({ ...x, [k]: e.target.value }));
  return (
    <form
      className="space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          if (id) {
            await api(`/api/admin/clients/${id}`, { method: "PUT", body: v });
            onSaved(id);
          } else {
            const r = await api<{ id: string }>("/api/admin/clients", { method: "POST", body: v });
            onSaved(r.id);
          }
        } catch (err) {
          setError((err as Error).message);
        } finally {
          setBusy(false);
        }
      }}
    >
      <Field label="Nombre *" htmlFor="c-name">
        <Input id="c-name" required autoFocus value={v.name} onChange={set("name")} />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Empresa" htmlFor="c-company">
          <Input id="c-company" value={v.company} onChange={set("company")} />
        </Field>
        <Field label="Teléfono" htmlFor="c-phone" hint="Con código de país para WhatsApp, ej. 54 9 351…">
          <Input id="c-phone" type="tel" value={v.phone} onChange={set("phone")} />
        </Field>
      </div>
      <Field label="Mail" htmlFor="c-email">
        <Input id="c-email" type="email" value={v.email} onChange={set("email")} />
      </Field>
      {!compact && (
        <Field label="Notas" htmlFor="c-notes">
          <Textarea id="c-notes" rows={3} value={v.notes} onChange={set("notes")} />
        </Field>
      )}
      {error && <Alert tone="error">{error}</Alert>}
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            Cancelar
          </Button>
        )}
        <Button type="submit" loading={busy}>
          Guardar
        </Button>
      </div>
    </form>
  );
}
