"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import { Alert, Badge, Button, EmptyState, Spinner } from "../ui";
import { PageHeader } from "./shell";

type TemplateRow = {
  id: string;
  title: string;
  description: string;
  status: "draft" | "published";
  version: number;
  archived: boolean;
  updatedAt: string;
  updatedByName: string | null;
  assignments: number;
};

export function TemplatesPage() {
  const router = useRouter();
  const [rows, setRows] = useState<TemplateRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  const [busy, setBusy] = useState<"" | "new" | "import">("");
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    api<{ templates: TemplateRow[] }>("/api/admin/templates").then(
      (r) => setRows(r.templates),
      (e) => setError((e as Error).message),
    );
  }, []);

  const create = async () => {
    setBusy("new");
    try {
      const r = await api<{ id: string }>("/api/admin/templates", { body: {} });
      router.push(`/admin/plantillas/${r.id}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy("");
    }
  };

  /** Creates a draft from a template exported from Cebador (or one of the files in plantillas/). */
  const importFile = async (file: File | undefined) => {
    if (!file) return;
    setError(null);
    if (file.size > 2 * 1024 * 1024) {
      setError("Ese archivo es muy grande para ser una plantilla.");
      return;
    }
    let tree: unknown;
    try {
      tree = JSON.parse(await file.text());
    } catch {
      setError("No pude leer ese archivo. Tiene que ser una plantilla exportada desde Cebador (.json).");
      return;
    }
    setBusy("import");
    try {
      const r = await api<{ id: string; droppedMedia: number }>("/api/admin/templates", { body: { import: tree } });
      router.push(`/admin/plantillas/${r.id}?importada=${r.droppedMedia}`);
    } catch (e) {
      setError((e as Error).message);
      setBusy("");
    }
  };

  const shown = (rows ?? []).filter((r) => r.archived === showArchived);
  const archivedCount = (rows ?? []).filter((r) => r.archived).length;

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title="Plantillas">
        <Button variant="outline" onClick={() => fileInput.current?.click()} loading={busy === "import"}>
          Importar archivo
        </Button>
        <Button onClick={create} loading={busy === "new"}>
          + Nueva plantilla
        </Button>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          className="hidden"
          onChange={(e) => {
            void importFile(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </PageHeader>
      <p className="mb-4 text-sm text-gray-600">
        Una plantilla es el cuestionario armado. Cuando la publicás, cada cliente recibe una copia de esa versión: si
        después la cambiás, los cuestionarios ya mandados no se tocan.
      </p>
      {error && <Alert tone="error">{error}</Alert>}
      {!rows && !error && (
        <div className="flex justify-center py-10 text-mate-700">
          <Spinner />
        </div>
      )}
      {rows && shown.length === 0 && (
        <EmptyState>{showArchived ? "No hay plantillas archivadas." : "Todavía no hay plantillas. Creá la primera."}</EmptyState>
      )}
      {shown.length > 0 && (
        <ul className="divide-y divide-cream-100 rounded-xl border border-cream-200 bg-surface">
          {shown.map((t) => (
            <li key={t.id}>
              <Link href={`/admin/plantillas/${t.id}`} className="flex min-h-16 flex-wrap items-center gap-3 px-4 py-3 hover:bg-cream-50">
                <span className="min-w-0 flex-1">
                  <span className="block font-medium text-mate-800">{t.title}</span>
                  <span className="block text-sm text-gray-500">
                    Cambiada {fmtDateTime(t.updatedAt)}
                    {t.updatedByName ? ` por ${t.updatedByName}` : ""} ·{" "}
                    {t.assignments === 1 ? "1 cuestionario" : `${t.assignments} cuestionarios`}
                  </span>
                </span>
                {t.archived ? (
                  <Badge>Archivada</Badge>
                ) : t.status === "published" ? (
                  <Badge tone="green">Publicada · v{t.version}</Badge>
                ) : (
                  <Badge tone="yellow">{t.version > 0 ? `Cambios sin publicar · v${t.version}` : "Borrador"}</Badge>
                )}
              </Link>
            </li>
          ))}
        </ul>
      )}
      {archivedCount > 0 && (
        <button type="button" className="mt-4 min-h-11 text-sm text-mate-700 hover:underline" onClick={() => setShowArchived(!showArchived)}>
          {showArchived ? "Ver plantillas activas" : `Ver archivadas (${archivedCount})`}
        </button>
      )}
    </div>
  );
}
