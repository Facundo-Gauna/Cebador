"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api } from "@/lib/api";
import { formatAnswer } from "@/lib/answer-format";
import { describeDevice, type DeviceInfo } from "@/lib/device";
import { fmtBytes, fmtDate, fmtDateTime, fmtDuration, isoDay } from "@/lib/format";
import { isFileType, visibleQuestionIds, type AnswerValue, type TemplateSnapshot } from "@/lib/questions";
import { STATUS_LABELS, STATUS_TONES, type AssignmentStatus } from "@/lib/status";
import { Markdown } from "../markdown";
import { Alert, Badge, Button, Card, Dialog, Field, Input, Spinner } from "../ui";
import { ShareCode } from "./share-code";
import { PageHeader } from "./shell";

export type DetailFile = {
  id: string;
  questionId: string;
  kind: "audio" | "photo" | "video";
  mime: string;
  bytes: number;
  durationMs: number | null;
  status: string;
  createdAt: string;
};

export type Detail = {
  assignment: {
    id: string;
    status: AssignmentStatus;
    snapshot: TemplateSnapshot;
    templateId: string | null;
    templateVersion: number;
    codeLast4: string;
    expiresAt: string | null;
    startedAt: string | null;
    submittedAt: string | null;
    submission: { device: DeviceInfo; at: string } | null;
    dataDeletedAt: string | null;
    createdAt: string;
    updatedAt: string;
    createdBy: string | null;
    updatedBy: string | null;
  };
  client: { id: string; name: string; company: string | null; email: string | null; phone: string | null };
  answers: Record<string, AnswerValue>;
  files: DetailFile[];
  consents: { id: string; text: string; acceptedAt: string; device: DeviceInfo }[];
};

export function AssignmentDetail({ id }: { id: string }) {
  const [d, setD] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<null | "code" | "expiry" | "delete">(null);
  const [code, setCode] = useState<{ code: string; link: string } | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [expiry, setExpiry] = useState("");
  const [confirmText, setConfirmText] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

  const load = useCallback(() => {
    api<Detail>(`/api/admin/assignments/${id}`).then(setD, (e) => setError((e as Error).message));
  }, [id]);
   
  useEffect(load, [load]);

  const visible = useMemo(() => (d ? visibleQuestionIds(d.assignment.snapshot, d.answers) : new Set<string>()), [d]);

  if (error) return <Alert tone="error">{error}</Alert>;
  if (!d)
    return (
      <div className="flex justify-center py-10 text-mate-700">
        <Spinner />
      </div>
    );

  const a = d.assignment;
  const t = a.snapshot;
  const ready = d.files.filter((f) => f.status === "ready");

  const act = async (name: string, fn: () => Promise<unknown>) => {
    setBusy(name);
    setActionError(null);
    try {
      await fn();
      load();
      return true;
    } catch (e) {
      setActionError((e as Error).message);
      return false;
    } finally {
      setBusy(null);
    }
  };

  const showCode = async () => {
    setDialog("code");
    if (!code) {
      try {
        setCode(await api(`/api/admin/assignments/${id}/code`));
      } catch (e) {
        setActionError((e as Error).message);
      }
    }
  };

  const pdf = async () => {
    setBusy("pdf");
    setActionError(null);
    try {
      const { downloadPdf } = await import("./pdf");
      await downloadPdf(d);
    } catch (e) {
      setActionError(`No se pudo armar el PDF: ${(e as Error).message}`);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader title={d.client.name} back="/admin">
        <Badge tone={STATUS_TONES[a.status]}>{STATUS_LABELS[a.status]}</Badge>
      </PageHeader>

      <div className="mb-5 grid items-start gap-4 md:grid-cols-[1fr_auto]">
        <Card className="p-4 text-sm">
          <p className="mb-2 text-base font-medium">
            {t.title} <span className="text-gray-500">· versión {a.templateVersion}</span>
          </p>
          <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
            <dt className="text-gray-500">Cliente</dt>
            <dd>
              <Link href={`/admin/clientes/${d.client.id}`} className="text-mate-700 hover:underline">
                {d.client.name}
              </Link>
              {d.client.company ? ` · ${d.client.company}` : ""}
            </dd>
            <dt className="text-gray-500">Creado</dt>
            <dd>
              {fmtDateTime(a.createdAt)}
              {a.createdBy ? ` por ${a.createdBy}` : ""}
            </dd>
            {a.startedAt && (
              <>
                <dt className="text-gray-500">Empezó</dt>
                <dd>{fmtDateTime(a.startedAt)}</dd>
              </>
            )}
            {a.submittedAt && (
              <>
                <dt className="text-gray-500">Enviado</dt>
                <dd>
                  {fmtDateTime(a.submittedAt)}
                  {a.submission?.device ? ` desde ${describeDevice(a.submission.device)}` : ""}
                </dd>
              </>
            )}
            <dt className="text-gray-500">Vence</dt>
            <dd>{a.expiresAt ? fmtDate(a.expiresAt) : "No vence"}</dd>
            <dt className="text-gray-500">Código</dt>
            <dd className="font-mono">…{a.codeLast4}</dd>
          </dl>
        </Card>
        <div className="flex flex-row flex-wrap gap-2 md:w-48 md:flex-col">
          {!a.dataDeletedAt && a.status !== "revoked" && (
            <Button variant="secondary" onClick={showCode}>
              Ver código y link
            </Button>
          )}
          {!a.dataDeletedAt && (
            <Button variant="outline" loading={busy === "pdf"} onClick={pdf}>
              Descargar PDF
            </Button>
          )}
          {(a.status === "submitted" || a.status === "expired" || a.status === "revoked") && !a.dataDeletedAt && (
            <Button
              variant="outline"
              loading={busy === "reopen"}
              onClick={() =>
                act("reopen", () => api(`/api/admin/assignments/${id}/status`, { method: "POST", body: { action: "reopen" } }))
              }
            >
              {a.status === "submitted" ? "Reabrir" : "Volver a habilitar"}
            </Button>
          )}
          {a.status !== "revoked" && !a.dataDeletedAt && (
            <Button
              variant="outline"
              onClick={() => {
                setExpiry(a.expiresAt ? isoDay(a.expiresAt) : "");
                setDialog("expiry");
              }}
            >
              Cambiar vencimiento
            </Button>
          )}
          {a.status !== "revoked" && (
            <Button
              variant="ghost"
              loading={busy === "revoke"}
              onClick={() =>
                confirm("El cliente ya no va a poder entrar con este código. ¿Revocarlo?") &&
                act("revoke", () => api(`/api/admin/assignments/${id}/status`, { method: "POST", body: { action: "revoke" } }))
              }
            >
              Revocar código
            </Button>
          )}
          {!a.dataDeletedAt && (
            <Button
              variant="ghost"
              className="text-red-700"
              onClick={() => {
                setConfirmText("");
                setDialog("delete");
              }}
            >
              Borrar datos
            </Button>
          )}
        </div>
      </div>

      {actionError && (
        <Alert tone="error" className="mb-4">
          {actionError}
        </Alert>
      )}
      {a.dataDeletedAt && (
        <Alert tone="warning" className="mb-4">
          Los datos de este cuestionario se borraron el {fmtDateTime(a.dataDeletedAt)}. Queda solo este registro con el
          código revocado.
        </Alert>
      )}

      {d.consents.length > 0 && (
        <details className="mb-5 rounded-xl border border-cream-200 bg-surface p-4 text-sm">
          <summary className="cursor-pointer font-medium">
            Aviso aceptado el {fmtDateTime(d.consents[0].acceptedAt)} desde {describeDevice(d.consents[0].device)}
          </summary>
          <Markdown text={d.consents[0].text} className="mt-3 text-gray-700" />
        </details>
      )}

      {!a.dataDeletedAt &&
        t.sections.map((s) => (
          <section key={s.id} className="mb-6">
            <h2 className="mb-2 text-lg font-semibold">{s.title || "Sin título"}</h2>
            <div className="divide-y divide-cream-100 rounded-xl border border-cream-200 bg-surface">
              {s.questions
                .filter((q) => q.type !== "info")
                .map((q) => {
                  const shown = visible.has(q.id);
                  const text = formatAnswer(q, d.answers[q.id]);
                  const files = ready.filter((f) => f.questionId === q.id);
                  return (
                    <div key={q.id} className="p-4">
                      <p className="text-sm font-medium text-gray-600">{q.prompt}</p>
                      {!shown ? (
                        <p className="mt-1 text-sm text-gray-400 italic">No aplicaba según las respuestas anteriores</p>
                      ) : isFileType(q.type) ? (
                        files.length ? (
                          <AnswerFiles files={files} />
                        ) : (
                          <p className="mt-1 text-sm text-gray-400">Sin archivos</p>
                        )
                      ) : text ? (
                        <p className="mt-1 whitespace-pre-wrap text-gray-900">{text}</p>
                      ) : (
                        <p className="mt-1 text-sm text-gray-400">Sin respuesta</p>
                      )}
                    </div>
                  );
                })}
            </div>
          </section>
        ))}

      <Dialog open={dialog === "code"} onClose={() => setDialog(null)} title="Código y link" wide>
        {code ? (
          <ShareCode
            code={code.code}
            link={code.link}
            clientName={d.client.name}
            clientEmail={d.client.email}
            clientPhone={d.client.phone}
            title={t.title}
          />
        ) : (
          <div className="flex justify-center py-6">
            <Spinner />
          </div>
        )}
      </Dialog>

      <Dialog open={dialog === "expiry"} onClose={() => setDialog(null)} title="Cambiar vencimiento">
        <form
          className="space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const ok = await act("expiry", () =>
              api(`/api/admin/assignments/${id}/status`, {
                method: "POST",
                body: { action: "expiry", expiresAt: expiry || null },
              }),
            );
            if (ok) setDialog(null);
          }}
        >
          <Field label="Vence el" htmlFor="exp" hint="Dejalo vacío para que no venza.">
            <Input id="exp" type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} className="max-w-56" />
          </Field>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setDialog(null)}>
              Cancelar
            </Button>
            <Button type="submit" loading={busy === "expiry"}>
              Guardar
            </Button>
          </div>
        </form>
      </Dialog>

      <Dialog open={dialog === "delete"} onClose={() => setDialog(null)} title="Borrar los datos">
        <div className="space-y-4 text-sm">
          <p>
            Se borran para siempre las respuestas, las fotos, los audios y los videos de {d.client.name}. El código queda
            revocado. Si los vas a necesitar, descargá el PDF antes.
          </p>
          <Field label='Escribí "borrar" para confirmar' htmlFor="del">
            <Input id="del" value={confirmText} onChange={(e) => setConfirmText(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2">
            <Button variant="ghost" onClick={() => setDialog(null)}>
              Cancelar
            </Button>
            <Button
              variant="danger"
              disabled={confirmText.trim().toLowerCase() !== "borrar"}
              loading={busy === "delete"}
              onClick={async () => {
                if (await act("delete", () => api(`/api/admin/assignments/${id}`, { method: "DELETE" }))) setDialog(null);
              }}
            >
              Borrar para siempre
            </Button>
          </div>
        </div>
      </Dialog>
    </div>
  );
}

function AnswerFiles({ files }: { files: DetailFile[] }) {
  return (
    <div className={files[0].kind === "photo" ? "mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4" : "mt-2 space-y-2"}>
      {files.map((f) => {
        const src = `/api/admin/files/${f.id}`;
        return (
          <div key={f.id}>
            {f.kind === "photo" && (
              <a href={src} target="_blank" rel="noreferrer">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={src} alt="Foto del cliente" loading="lazy" className="aspect-square w-full rounded-lg object-cover" />
              </a>
            )}
            {f.kind === "audio" && <audio src={src} controls preload="none" className="w-full" />}
            {f.kind === "video" && <video src={src} controls playsInline preload="metadata" className="w-full max-w-md rounded-lg bg-black" />}
            <p className="mt-1 text-xs text-gray-500">
              {f.durationMs ? `${fmtDuration(f.durationMs)} · ` : ""}
              {fmtBytes(f.bytes)} ·{" "}
              <a href={`${src}?download=1`} className="text-mate-700 hover:underline">
                Descargar
              </a>
            </p>
          </div>
        );
      })}
    </div>
  );
}
