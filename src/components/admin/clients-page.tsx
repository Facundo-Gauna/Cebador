"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { fmtDate, fmtDateTime } from "@/lib/format";
import { STATUS_LABELS, STATUS_TONES, type AssignmentStatus } from "@/lib/status";
import { Alert, Badge, Button, Card, Dialog, EmptyState, Input, Spinner } from "../ui";
import { ClientForm } from "./client-form";
import { NewAssignmentDialog } from "./new-assignment";
import { PageHeader } from "./shell";

type ClientRow = {
  id: string;
  name: string;
  company: string | null;
  email: string | null;
  phone: string | null;
  updatedAt: string;
  assignments: number;
};

export function ClientsPage() {
  const router = useRouter();
  const [rows, setRows] = useState<ClientRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [creating, setCreating] = useState(false);

  useEffect(() => {
    api<{ clients: ClientRow[] }>("/api/admin/clients").then(
      (r) => setRows(r.clients),
      (e) => setError((e as Error).message),
    );
  }, []);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (rows ?? []).filter((r) => !term || `${r.name} ${r.company ?? ""} ${r.email ?? ""} ${r.phone ?? ""}`.toLowerCase().includes(term));
  }, [rows, q]);

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Clientes">
        <Button onClick={() => setCreating(true)}>+ Nuevo cliente</Button>
      </PageHeader>
      <Input placeholder="Buscar" value={q} onChange={(e) => setQ(e.target.value)} className="mb-4" />
      {error && <Alert tone="error">{error}</Alert>}
      {!rows && !error && (
        <div className="flex justify-center py-10 text-mate-700">
          <Spinner />
        </div>
      )}
      {rows?.length === 0 && <EmptyState>Todavía no cargaste clientes.</EmptyState>}
      {shown.length > 0 && (
        <ul className="divide-y divide-cream-100 rounded-xl border border-cream-200 bg-surface">
          {shown.map((c) => (
            <li key={c.id}>
              <Link href={`/admin/clientes/${c.id}`} className="flex min-h-14 items-center gap-3 px-4 py-3 hover:bg-cream-50">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-mate-800">{c.name}</span>
                  <span className="block truncate text-sm text-gray-500">
                    {[c.company, c.email, c.phone].filter(Boolean).join(" · ")}
                  </span>
                </span>
                <span className="text-sm text-gray-500">
                  {c.assignments === 1 ? "1 cuestionario" : `${c.assignments} cuestionarios`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <Dialog open={creating} onClose={() => setCreating(false)} title="Nuevo cliente" wide>
        <ClientForm onCancel={() => setCreating(false)} onSaved={(id) => router.push(`/admin/clientes/${id}`)} />
      </Dialog>
    </div>
  );
}

type ClientDetailData = {
  client: { id: string; name: string; company: string; email: string; phone: string; notes: string; createdAt: string };
  assignments: {
    id: string;
    title: string;
    status: AssignmentStatus;
    expiresAt: string | null;
    submittedAt: string | null;
    codeLast4: string;
    createdAt: string;
  }[];
};

export function ClientDetail({ id }: { id: string }) {
  const router = useRouter();
  const [d, setD] = useState<ClientDetailData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [assigning, setAssigning] = useState(false);

  const load = useCallback(() => {
    api<ClientDetailData>(`/api/admin/clients/${id}`).then(setD, (e) => setError((e as Error).message));
  }, [id]);
   
  useEffect(load, [load]);

  if (error) return <Alert tone="error">{error}</Alert>;
  if (!d)
    return (
      <div className="flex justify-center py-10 text-mate-700">
        <Spinner />
      </div>
    );
  const c = d.client;
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={c.name} back="/admin/clientes">
        <Button variant="outline" onClick={() => setEditing(true)}>
          Editar
        </Button>
        <Button onClick={() => setAssigning(true)}>+ Cuestionario</Button>
      </PageHeader>
      <Card className="mb-5 p-4 text-sm">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
          <dt className="text-gray-500">Empresa</dt>
          <dd>{c.company || "—"}</dd>
          <dt className="text-gray-500">Mail</dt>
          <dd>{c.email || "—"}</dd>
          <dt className="text-gray-500">Teléfono</dt>
          <dd>{c.phone || "—"}</dd>
          <dt className="text-gray-500">Alta</dt>
          <dd>{fmtDate(c.createdAt)}</dd>
        </dl>
        {c.notes && <p className="mt-3 whitespace-pre-wrap text-gray-700">{c.notes}</p>}
      </Card>
      <h2 className="mb-2 text-lg font-semibold">Cuestionarios</h2>
      {d.assignments.length === 0 ? (
        <EmptyState>Este cliente todavía no tiene cuestionarios.</EmptyState>
      ) : (
        <ul className="divide-y divide-cream-100 rounded-xl border border-cream-200 bg-surface">
          {d.assignments.map((a) => (
            <li key={a.id}>
              <Link href={`/admin/cuestionarios/${a.id}`} className="flex min-h-14 flex-wrap items-center gap-3 px-4 py-3 hover:bg-cream-50">
                <span className="min-w-0 flex-1 font-medium text-mate-800">{a.title}</span>
                <Badge tone={STATUS_TONES[a.status]}>{STATUS_LABELS[a.status]}</Badge>
                <span className="text-sm text-gray-500">
                  {a.submittedAt ? `Enviado ${fmtDateTime(a.submittedAt)}` : `Creado ${fmtDate(a.createdAt)}`}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {d.assignments.length === 0 && (
        <Button
          variant="ghost"
          className="mt-6 text-red-700"
          onClick={async () => {
            if (!confirm(`¿Borrar a ${c.name}?`)) return;
            try {
              await api(`/api/admin/clients/${id}`, { method: "DELETE" });
              router.replace("/admin/clientes");
            } catch (e) {
              alert((e as Error).message);
            }
          }}
        >
          Borrar cliente
        </Button>
      )}
      <Dialog open={editing} onClose={() => setEditing(false)} title="Editar cliente" wide>
        <ClientForm
          id={id}
          initial={{ name: c.name, company: c.company ?? "", email: c.email ?? "", phone: c.phone ?? "", notes: c.notes ?? "" }}
          onCancel={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            load();
          }}
        />
      </Dialog>
      <NewAssignmentDialog open={assigning} onClose={() => setAssigning(false)} onCreated={load} clientId={id} />
    </div>
  );
}
