"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { fmtAgo, fmtDate, fmtDateTime } from "@/lib/format";
import {
  SALES_STAGES,
  STAGE_LABELS,
  STAGE_TONES,
  STATUS_LABELS,
  STATUS_TONES,
  type AssignmentStatus,
  type SalesStage,
} from "@/lib/status";
import { Alert, Badge, Button, EmptyState, Input, Select, Spinner } from "../ui";
import { InstallHelp } from "./install-help";
import { NewAssignmentDialog } from "./new-assignment";
import { PageHeader } from "./shell";
import { StorageBar, useStorage } from "./storage-bar";

export type AssignmentRow = {
  id: string;
  title: string;
  status: AssignmentStatus;
  expiresAt: string | null;
  submittedAt: string | null;
  startedAt: string | null;
  codeLast4: string;
  stage: SalesStage;
  remindedAt: string | null;
  createdAt: string;
  updatedAt: string;
  clientId: string;
  clientName: string;
  company: string | null;
};

export function AssignmentsPage() {
  const [rows, setRows] = useState<AssignmentRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<"" | AssignmentStatus>("");
  const [stage, setStage] = useState<"" | SalesStage>("");
  const [open, setOpen] = useState(false);
  const storage = useStorage();

  const load = useCallback(() => {
    api<{ assignments: AssignmentRow[] }>("/api/admin/assignments").then(
      (r) => setRows(r.assignments),
      (e) => setError((e as Error).message),
    );
  }, []);
   
  useEffect(load, [load]);

  const shown = useMemo(() => {
    const term = q.trim().toLowerCase();
    return (rows ?? []).filter(
      (r) =>
        (!status || r.status === status) &&
        (!stage || r.stage === stage) &&
        (!term || `${r.clientName} ${r.company ?? ""} ${r.title} ${r.codeLast4}`.toLowerCase().includes(term)),
    );
  }, [rows, q, status, stage]);

  const counts = useMemo(() => {
    const c: Partial<Record<AssignmentStatus, number>> = {};
    for (const r of rows ?? []) c[r.status] = (c[r.status] ?? 0) + 1;
    return c;
  }, [rows]);

  return (
    <div className="mx-auto max-w-5xl">
      <InstallHelp />
      <StorageBar storage={storage} />
      <PageHeader title="Cuestionarios">
        <Button onClick={() => setOpen(true)}>+ Nuevo cuestionario</Button>
      </PageHeader>

      {rows && rows.length > 0 && (
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {(["pending", "in_progress", "submitted", "reopened"] as const).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => setStatus(status === s ? "" : s)}
              className={`rounded-xl border p-3 text-left ${status === s ? "border-mate-500 bg-mate-50" : "border-cream-200 bg-surface"}`}
            >
              <p className="text-2xl font-semibold">{counts[s] ?? 0}</p>
              <p className="text-sm text-gray-600">{STATUS_LABELS[s]}</p>
            </button>
          ))}
        </div>
      )}

      <div className="mb-4 grid gap-2 sm:grid-cols-[1fr_auto_auto]">
        <Input
          placeholder="Buscar por cliente, empresa o plantilla"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          className="min-w-0 flex-1"
        />
        <Select value={status} onChange={(e) => setStatus(e.target.value as AssignmentStatus | "")} className="w-auto">
          <option value="">Todos los estados</option>
          {Object.entries(STATUS_LABELS).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </Select>
        <Select value={stage} onChange={(e) => setStage(e.target.value as SalesStage | "")} className="w-auto">
          <option value="">Todas las etapas</option>
          {SALES_STAGES.map((k) => (
            <option key={k} value={k}>
              {STAGE_LABELS[k]}
            </option>
          ))}
        </Select>
      </div>

      {error && <Alert tone="error">{error}</Alert>}
      {!rows && !error && (
        <div className="flex justify-center py-10 text-mate-700">
          <Spinner />
        </div>
      )}
      {rows && rows.length === 0 && (
        <EmptyState>
          Todavía no mandaste cuestionarios. Primero armá una plantilla y publicala; después tocá{" "}
          <strong>Nuevo cuestionario</strong>.
        </EmptyState>
      )}
      {rows && rows.length > 0 && shown.length === 0 && <EmptyState>No hay cuestionarios con ese filtro.</EmptyState>}

      {shown.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-cream-200 bg-surface">
          <table className="w-full text-sm">
            <thead className="hidden bg-cream-50 text-left text-gray-600 sm:table-header-group">
              <tr>
                <th className="px-4 py-2 font-medium">Cliente</th>
                <th className="px-4 py-2 font-medium">Plantilla</th>
                <th className="px-4 py-2 font-medium">Estado</th>
                <th className="px-4 py-2 font-medium">Etapa</th>
                <th className="px-4 py-2 font-medium">Último cambio</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((r) => (
                <tr key={r.id} className="block border-t border-cream-100 first:border-t-0 sm:table-row">
                  <td className="block px-4 pt-3 sm:table-cell sm:py-3">
                    <Link href={`/admin/cuestionarios/${r.id}`} className="font-medium text-mate-800 hover:underline">
                      {r.clientName}
                    </Link>
                    {r.company && <span className="block text-gray-500">{r.company}</span>}
                  </td>
                  <td className="block px-4 sm:table-cell sm:py-3">{r.title}</td>
                  <td className="block px-4 py-1 sm:table-cell sm:py-3">
                    <Badge tone={STATUS_TONES[r.status]}>{STATUS_LABELS[r.status]}</Badge>
                    {r.expiresAt && r.status !== "submitted" && (
                      <span className="ml-2 text-xs text-gray-500">vence {fmtDate(r.expiresAt)}</span>
                    )}
                    {r.remindedAt && r.status !== "submitted" && (
                      <span className="ml-2 text-xs text-gray-500">recordado {fmtAgo(r.remindedAt)}</span>
                    )}
                  </td>
                  <td className="block px-4 py-1 sm:table-cell sm:py-3">
                    <Badge tone={STAGE_TONES[r.stage]}>{STAGE_LABELS[r.stage]}</Badge>
                  </td>
                  <td className="block px-4 pb-3 text-gray-500 sm:table-cell sm:py-3">
                    {r.submittedAt ? `Enviado ${fmtDateTime(r.submittedAt)}` : fmtDateTime(r.updatedAt)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <NewAssignmentDialog open={open} onClose={() => setOpen(false)} onCreated={load} />
    </div>
  );
}
