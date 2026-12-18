"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { api, ApiError } from "@/lib/api";
import { fmtDateTime } from "@/lib/format";
import {
  checkComplete,
  isFileType,
  validateAnswer,
  shownSections,
  type AnswerValue,
  type Question,
  type TemplateSnapshot,
} from "@/lib/questions";
import { UploadQueue, type QueueItem } from "@/lib/upload-client";
import { AnswerInput, type NewFile, type ServerFile } from "../answers";
import { ContentView } from "../content-view";
import { Markdown } from "../markdown";
import { QuestionBlock } from "../question-block";
import { ThemeToggle } from "../theme";
import { Alert, Button, Checkbox, cn, Spinner } from "../ui";
import { BrandLogo } from "./brand";
import { CodeEntry } from "./code-entry";

type Status = "pending" | "in_progress" | "submitted" | "reopened" | "revoked" | "expired";

type PortalState = {
  status: Status;
  ref: string;
  key: string;
  clientName: string;
  submittedAt: string | null;
  consentAcceptedAt: string | null;
  questionnaire: TemplateSnapshot;
  answers: Record<string, AnswerValue>;
  files: ServerFile[];
};

type Phase =
  | { kind: "loading" }
  | { kind: "code"; initial: string }
  | { kind: "blocked"; message: string }
  | { kind: "ready"; state: PortalState };

const MEDIA = "/api/portal/media";
const FILES = "/api/portal/files";
const EMPTY: QueueItem[] = [];

function codeFromHash(): string {
  if (typeof window === "undefined") return "";
  return decodeURIComponent(window.location.hash.slice(1)).toUpperCase().replace(/[^0-9A-Z]/g, "");
}

function clearHash() {
  if (window.location.hash) history.replaceState(null, "", window.location.pathname);
}

export function Portal() {
  const [phase, setPhase] = useState<Phase>({ kind: "loading" });

  const load = useCallback(async () => {
    const hash = codeFromHash();
    try {
      const state = await api<PortalState>("/api/portal/state");
      // A link to another questionnaire than the one open on this phone.
      if (hash.length === 12 && !hash.endsWith(state.ref)) {
        setPhase({ kind: "code", initial: hash });
        return;
      }
      clearHash();
      setPhase({ kind: "ready", state });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401) setPhase({ kind: "code", initial: hash });
      else if (e instanceof ApiError && e.status === 403) setPhase({ kind: "blocked", message: e.message });
      else setPhase({ kind: "blocked", message: (e as Error).message || "No se pudo cargar el cuestionario." });
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const logout = async () => {
    await api("/api/portal/logout", { method: "POST" }).catch(() => {});
    clearHash();
    setPhase({ kind: "code", initial: "" });
  };

  if (phase.kind === "loading")
    return (
      <div className="flex min-h-dvh items-center justify-center text-mate-700">
        <Spinner className="size-8" />
      </div>
    );
  if (phase.kind === "code")
    return (
      <CodeEntry
        key={phase.initial}
        initial={phase.initial}
        onDone={() => {
          clearHash();
          setPhase({ kind: "loading" });
          void load();
        }}
      />
    );
  if (phase.kind === "blocked")
    return (
      <Centered>
        <Alert tone="error">{phase.message}</Alert>
        <div className="mt-4 flex gap-2">
          <Button variant="outline" onClick={() => void load()}>
            Reintentar
          </Button>
          <Button variant="ghost" onClick={logout}>
            Usar otro código
          </Button>
        </div>
      </Centered>
    );

  const s = phase.state;
  if (s.status === "submitted")
    return (
      <Centered>
        <div className="text-center">
          <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-full bg-mate-100 text-3xl text-mate-700">
            ✓
          </div>
          <h1 className="text-2xl font-semibold text-mate-800">¡Listo{s.clientName ? `, ${s.clientName}` : ""}!</h1>
          <p className="mt-2 text-gray-700">
            Recibimos tus respuestas{s.submittedAt ? ` el ${fmtDateTime(s.submittedAt)}` : ""}. Gracias por tomarte el
            tiempo.
          </p>
          <p className="mt-4 text-sm text-gray-500">
            Si necesitás cambiar algo, avisale a quien te mandó el código y te lo vuelve a habilitar.
          </p>
          <Button variant="ghost" className="mt-6" onClick={logout}>
            Salir
          </Button>
        </div>
      </Centered>
    );
  if (s.status === "expired")
    return (
      <Centered>
        <Alert tone="warning">Este código venció. Pedile a quien te lo mandó que lo extienda.</Alert>
        <Button variant="ghost" className="mt-4" onClick={logout}>
          Usar otro código
        </Button>
      </Centered>
    );
  if (!s.consentAcceptedAt) return <Consent state={s} onAccepted={load} onLogout={logout} />;
  return <Questionnaire key={s.ref} initial={s} onSubmitted={load} onLogout={logout} />;
}

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-5 py-10">
      <BrandLogo className="mx-auto mb-6 size-12" />
      {children}
    </main>
  );
}

/* ------------------------------------------------------------------ */

function Consent({ state, onAccepted, onLogout }: { state: PortalState; onAccepted: () => void; onLogout: () => void }) {
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const t = state.questionnaire;
  return (
    <main className="mx-auto max-w-xl px-5 py-8">
      <div className="mb-6 flex items-center gap-3">
        <BrandLogo className="size-10" />
        <div>
          <p className="text-sm text-gray-600">Hola{state.clientName ? `, ${state.clientName}` : ""}</p>
          <h1 className="text-xl font-semibold text-mate-800">{t.title}</h1>
        </div>
      </div>
      {t.description && <Markdown text={t.description} className="mb-6 text-gray-700" />}
      <h2 className="mb-2 font-semibold">Antes de empezar</h2>
      <div className="max-h-[50dvh] overflow-y-auto rounded-xl border border-cream-200 bg-surface p-4">
        <Markdown text={t.consentText} className="text-gray-700" />
      </div>
      <div className="mt-4">
        <Checkbox checked={ok} onChange={setOk} label="Leí el aviso y estoy de acuerdo" />
      </div>
      {error && (
        <Alert tone="error" className="mt-3">
          {error}
        </Alert>
      )}
      <Button
        size="lg"
        className="mt-4 w-full"
        disabled={!ok}
        loading={busy}
        onClick={async () => {
          setBusy(true);
          setError(null);
          try {
            await api("/api/portal/consent", { method: "POST" });
            onAccepted();
          } catch (e) {
            setError((e as Error).message);
            setBusy(false);
          }
        }}
      >
        Empezar
      </Button>
      <button type="button" onClick={onLogout} className="mt-6 block w-full text-center text-sm text-gray-500 underline">
        Salir
      </button>
    </main>
  );
}

/* ------------------------------------------------------------------ */

type SaveState = "idle" | "saving" | "saved" | "offline" | "lost";

/**
 * Saves answers a moment after the client stops typing. Until the server has
 * them, unsaved answers are also kept in this phone's storage, so a closed tab,
 * a dead battery or an expired session does not lose what was written.
 */
function useAnswerSaver(
  draftKey: string,
  onFieldError: (qid: string, msg: string | null) => void,
  onSessionLost: (msg: string) => void,
) {
  const pending = useRef(new Map<string, AnswerValue>());
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const [saveState, setSaveState] = useState<SaveState>("idle");

  const keepDraft = useCallback(() => {
    try {
      if (pending.current.size) localStorage.setItem(draftKey, JSON.stringify(Object.fromEntries(pending.current)));
      else localStorage.removeItem(draftKey);
    } catch {
      /* storage full or blocked: the answer is still saved online */
    }
  }, [draftKey]);

  const flush = useCallback(
    async (qid: string) => {
      clearTimeout(timers.current.get(qid));
      if (!pending.current.has(qid)) return;
      const value = pending.current.get(qid)!;
      setSaveState("saving");
      try {
        await api("/api/portal/answers", { method: "PUT", body: { questionId: qid, value } });
        if (pending.current.get(qid) === value) pending.current.delete(qid);
        keepDraft();
        onFieldError(qid, null);
        setSaveState(pending.current.size ? "saving" : "saved");
      } catch (e) {
        const err = e as ApiError;
        if (err.status === 401 || err.status === 403) {
          // The answer stays in this phone until the client is back in.
          setSaveState("lost");
          onSessionLost(err.message);
        } else if (err.status && err.status >= 400 && err.status < 500) {
          pending.current.delete(qid);
          keepDraft();
          onFieldError(qid, err.message);
          setSaveState(pending.current.size ? "saving" : "idle");
        } else {
          setSaveState("offline");
        }
      }
    },
    [onFieldError, onSessionLost, keepDraft],
  );

  const flushAll = useCallback(async () => {
    await Promise.all([...pending.current.keys()].map((qid) => flush(qid)));
    return pending.current.size === 0;
  }, [flush]);

  const save = useCallback(
    (qid: string, value: AnswerValue, delay: number) => {
      pending.current.set(qid, value);
      keepDraft();
      clearTimeout(timers.current.get(qid));
      timers.current.set(
        qid,
        setTimeout(() => void flush(qid), delay),
      );
    },
    [flush, keepDraft],
  );

  const clearDraft = useCallback(() => {
    pending.current.clear();
    keepDraft();
  }, [keepDraft]);

  useEffect(() => {
    const onHide = () => document.visibilityState === "hidden" && void flushAll();
    const onOnline = () => void flushAll();
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("online", onOnline);
    // While offline, try again every 15 seconds.
    const t = setInterval(() => pending.current.size && void flushAll(), 15000);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("online", onOnline);
      clearInterval(t);
    };
  }, [flushAll]);

  return { save, flushAll, clearDraft, saveState, hasPending: () => pending.current.size > 0 };
}

/** Answers written on this phone that the server did not get yet. */
function readDraft(key: string, t: TemplateSnapshot): Record<string, AnswerValue> {
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "{}") as Record<string, AnswerValue>;
    const ids = new Set(t.sections.flatMap((s) => s.questions.map((q) => q.id)));
    return Object.fromEntries(Object.entries(raw).filter(([qid]) => ids.has(qid)));
  } catch {
    return {};
  }
}

function Questionnaire({
  initial,
  onSubmitted,
  onLogout,
}: {
  initial: PortalState;
  onSubmitted: () => void;
  onLogout: () => void;
}) {
  const t = initial.questionnaire;
  const draftKey = `cebador-draft-${initial.key}`;
  const [draft] = useState(() => (typeof window === "undefined" ? {} : readDraft(draftKey, t)));
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>(() => ({ ...initial.answers, ...draft }));
  const [files, setFiles] = useState<ServerFile[]>(initial.files);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [sessionLost, setSessionLost] = useState<string | null>(null);
  const stepKey = `cebador-step-${initial.key}`;
  const [step, setStep] = useState(() => {
    if (typeof window === "undefined") return 0;
    return Number(localStorage.getItem(stepKey) ?? 0) || 0;
  });
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const setFieldError = useCallback((qid: string, msg: string | null) => {
    setErrors((e) => {
      if (!msg) {
        if (!(qid in e)) return e;
        const rest = { ...e };
        delete rest[qid];
        return rest;
      }
      return { ...e, [qid]: msg };
    });
  }, []);
  const saver = useAnswerSaver(draftKey, setFieldError, setSessionLost);

  // Answers left on this phone last time go up again.
  const { save: saveAnswer } = saver;
  useEffect(() => {
    for (const [qid, value] of Object.entries(draft)) saveAnswer(qid, value, 300);
  }, [draft, saveAnswer]);

  // Upload queue kept in this phone's storage.
  const queue = useMemo(() => new UploadQueue(initial.key), [initial.key]);
  const queued = useSyncExternalStore(queue.subscribe, queue.getSnapshot, () => EMPTY);
  const refreshFiles = useCallback(async () => {
    try {
      const s = await api<PortalState>("/api/portal/state");
      setFiles(s.files);
    } catch {
      /* shown on next action */
    }
  }, []);
  useEffect(() => {
    queue.setOnUploaded(() => void refreshFiles());
    void queue.load();
    const onOnline = () => queue.retryAll();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [queue, refreshFiles]);

  const sections = useMemo(() => shownSections(t, answers), [t, answers]);
  const reviewStep = sections.length;
  const current = Math.min(step, reviewStep);

  useEffect(() => {
    localStorage.setItem(stepKey, String(current));
    window.scrollTo({ top: 0 });
  }, [current, stepKey]);

  // History mirrors the parts: one entry per part, so the phone's back button
  // goes to the previous part instead of leaving the questionnaire.
  const go = useCallback(
    (n: number) => {
      if (n > current) {
        history.pushState({ cebadorStep: n }, "");
        setStep(n);
      } else if (n < current) {
        history.go(n - current); // popstate sets the step
      }
    },
    [current],
  );
  useEffect(() => {
    const start = Math.min(step, sections.length);
    history.replaceState({ cebadorStep: 0 }, "");
    for (let k = 1; k <= start; k++) history.pushState({ cebadorStep: k }, "");
    const onPop = (e: PopStateEvent) => {
      const n = (e.state as { cebadorStep?: unknown } | null)?.cebadorStep;
      if (typeof n === "number") setStep(n);
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
    // Only once, when the questionnaire opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Warns before closing the tab while something is still on its way.
  const uploading = queued.length;
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (saver.hasPending() || uploading) e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [saver, uploading]);

  const leave = async () => {
    if (uploading && !confirm("Todavía se están subiendo archivos. Si salís ahora, siguen la próxima vez que entres. ¿Salir?"))
      return;
    await saver.flushAll();
    onLogout();
  };

  const readyFiles = (qid: string) => files.filter((f) => f.questionId === qid && f.status === "ready");
  const queuedFor = (qid: string) => queued.filter((i) => i.questionId === qid);
  const videos =
    files.filter((f) => f.kind === "video" && f.status === "ready").length + queued.filter((i) => i.kind === "video").length;

  const problemFor = (q: Question): string | null => {
    if (q.type === "info") return null;
    if (queuedFor(q.id).length) return "Esperá a que termine de subir el archivo.";
    if (errors[q.id]) return errors[q.id];
    return checkComplete(q, answers[q.id] ?? null, readyFiles(q.id).length);
  };

  const change = (q: Question, value: AnswerValue) => {
    setAnswers((a) => ({ ...a, [q.id]: value }));
    const r = validateAnswer(q, value);
    if (!r.ok) {
      setFieldError(q.id, r.error);
      return;
    }
    setFieldError(q.id, null);
    const typing = q.type === "short_text" || q.type === "long_text" || q.type === "number";
    saver.save(q.id, r.value, typing ? 800 : 150);
  };

  const addFile = async (q: Question, f: NewFile) => {
    await queue.add({ questionId: q.id, kind: f.kind, mime: f.mime, bytes: f.blob.size, durationMs: f.durationMs, blob: f.blob });
  };

  const removeFile = async (id: string) => {
    if (!confirm("¿Quitar este archivo?")) return;
    try {
      await api(`/api/portal/uploads/${id}`, { method: "DELETE" });
      setFiles((fs) => fs.filter((f) => f.id !== id));
    } catch (e) {
      alert((e as Error).message);
    }
  };

  const goNext = () => {
    const sec = sections[current];
    const found: Record<string, string> = {};
    for (const q of sec.questions) {
      const p = problemFor(q);
      if (p) found[q.id] = p;
    }
    if (Object.keys(found).length) {
      setErrors((e) => ({ ...e, ...found }));
      const first = sec.questions.find((q) => found[q.id]);
      document.getElementById(`question-${first?.id}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    void saver.flushAll();
    go(current + 1);
  };

  const submit = async () => {
    setSubmitError(null);
    if (queued.length) {
      setSubmitError("Todavía hay archivos subiéndose. Esperá a que terminen y volvé a tocar Enviar.");
      return;
    }
    setSubmitting(true);
    try {
      if (!(await saver.flushAll())) throw new Error("Algunas respuestas no se guardaron. Revisá la conexión.");
      await api("/api/portal/submit", { method: "POST" });
      localStorage.removeItem(stepKey);
      saver.clearDraft();
      onSubmitted();
    } catch (e) {
      const err = e as ApiError;
      const missing = (err.data as { missing?: { questionId: string; error: string }[] } | undefined)?.missing;
      if (missing?.length) {
        setErrors((x) => ({ ...x, ...Object.fromEntries(missing.map((m) => [m.questionId, m.error])) }));
        setSubmitError("Faltan algunas respuestas. Están marcadas abajo.");
      } else setSubmitError(err.message);
      setSubmitting(false);
    }
  };

  const progress = Math.round(((current + (current === reviewStep ? 1 : 0)) / (reviewStep + 1)) * 100);

  return (
    <div className="min-h-dvh pb-28">
      <header className="sticky top-0 z-20 border-b border-cream-200 bg-cream-50/95 backdrop-blur">
        <div className="mx-auto flex max-w-2xl items-center gap-3 px-4 py-2">
          <BrandLogo className="size-8 shrink-0" />
          <p className="line-clamp-2 min-w-0 flex-1 text-sm leading-tight font-medium text-mate-800 sm:text-base" title={t.title}>
            {t.title}
          </p>
          <SaveBadge state={saver.saveState} uploading={queued.length} />
          <ThemeToggle className="-mx-1 shrink-0" />
          <button type="button" onClick={() => void leave()} className="min-h-11 px-2 text-sm text-gray-600">
            Salir
          </button>
        </div>
        <div
          className="h-1.5 bg-cream-200"
          role="progressbar"
          aria-valuenow={progress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Avance"
        >
          <div className="h-full bg-primary transition-all" style={{ width: `${progress}%` }} />
        </div>
      </header>

      <main className="mx-auto max-w-2xl px-4 py-5">
        {sessionLost && (
          <Alert tone="warning" className="mb-4">
            <p>{sessionLost}</p>
            <p className="mt-1">Lo que escribiste quedó guardado en este celular y se sube cuando vuelvas a entrar.</p>
            <Button size="sm" variant="outline" className="mt-2" onClick={onLogout}>
              Volver a entrar
            </Button>
          </Alert>
        )}
        {initial.status === "reopened" && current === 0 && (
          <Alert tone="info" className="mb-4">
            Te habilitaron el cuestionario para que corrijas o completes respuestas. Cuando termines, volvé a enviarlo.
          </Alert>
        )}
        {current < reviewStep ? (
          <>
            <p className="text-sm text-gray-500">
              Parte {current + 1} de {sections.length}
            </p>
            <h1 className="mb-1 text-xl font-semibold text-gray-900">{sections[current].title}</h1>
            {sections[current].description && (
              <Markdown text={sections[current].description} className="mb-3 text-gray-700" />
            )}
            <ContentView content={sections[current].content} mediaBase={MEDIA} />
            <div className="mt-4 space-y-4">
              {sections[current].questions.map((q) => (
                <QuestionBlock key={q.id} question={q} mediaBase={MEDIA} error={errors[q.id]}>
                  <AnswerInput
                    question={q}
                    value={answers[q.id] ?? null}
                    onChange={(v) => change(q, v)}
                    files={isFileType(q.type) ? readyFiles(q.id) : undefined}
                    queue={isFileType(q.type) ? queuedFor(q.id) : undefined}
                    fileBase={FILES}
                    onAddFile={(f) => addFile(q, f)}
                    onRemoveFile={removeFile}
                    onRemoveQueued={(id) => void queue.remove(id)}
                    onRetryQueued={() => queue.retryAll()}
                    videosInQuestionnaire={videos}
                  />
                </QuestionBlock>
              ))}
            </div>
          </>
        ) : (
          <Review
            sections={sections}
            problemFor={problemFor}
            goTo={go}
            submitError={submitError}
            uploading={queued.length}
          />
        )}
      </main>

      <nav className="fixed inset-x-0 bottom-0 z-20 border-t border-cream-200 bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur">
        <div className="mx-auto flex max-w-2xl gap-3 px-4 py-3">
          <Button
            variant="outline"
            size="lg"
            className="flex-1"
            disabled={current === 0}
            onClick={() => go(current - 1)}
          >
            Anterior
          </Button>
          {current < reviewStep ? (
            <Button size="lg" className="flex-[2]" onClick={goNext}>
              {current === reviewStep - 1 ? "Revisar y enviar" : "Siguiente"}
            </Button>
          ) : (
            <Button size="lg" className="flex-[2]" loading={submitting} onClick={submit}>
              Enviar respuestas
            </Button>
          )}
        </div>
      </nav>
    </div>
  );
}

function SaveBadge({ state, uploading }: { state: SaveState; uploading: number }) {
  const text =
    state === "lost"
      ? "Sin guardar"
      : state === "offline"
      ? "Sin conexión"
      : uploading
        ? `Subiendo ${uploading}…`
        : state === "saving"
          ? "Guardando…"
          : state === "saved"
            ? "Guardado ✓"
            : "";
  if (!text) return null;
  return (
    <span
      aria-live="polite"
      className={cn("shrink-0 text-xs", state === "offline" || state === "lost" ? "font-medium text-amber-700" : "text-gray-500")}
    >
      {text}
    </span>
  );
}

function Review({
  sections,
  problemFor,
  goTo,
  submitError,
  uploading,
}: {
  sections: TemplateSnapshot["sections"];
  problemFor: (q: Question) => string | null;
  goTo: (i: number) => void;
  submitError: string | null;
  uploading: number;
}) {
  const rows = sections.map((s, i) => {
    const qs = s.questions.filter((q) => q.type !== "info");
    const missing = qs.filter((q) => problemFor(q));
    return { s, i, total: qs.length, missing };
  });
  const allOk = rows.every((r) => r.missing.length === 0);
  return (
    <div>
      <h1 className="text-xl font-semibold text-gray-900">Revisá antes de enviar</h1>
      <p className="mt-1 text-gray-600">
        Cuando envíes, ya no vas a poder cambiar las respuestas salvo que te lo vuelvan a habilitar.
      </p>
      <ul className="mt-4 space-y-2">
        {rows.map(({ s, i, total, missing }) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => goTo(i)}
              className="flex min-h-14 w-full items-center justify-between gap-3 rounded-lg border border-cream-200 bg-surface px-4 py-2 text-left hover:bg-cream-50"
            >
              <span>
                <span className="font-medium">{s.title || `Parte ${i + 1}`}</span>
                {missing.length > 0 && (
                  <span className="block text-sm text-red-700">
                    {missing.length === 1 ? "Falta 1 respuesta" : `Faltan ${missing.length} respuestas`}
                  </span>
                )}
              </span>
              <span className={missing.length ? "text-red-700" : "text-mate-700"} aria-hidden>
                {missing.length ? "!" : total ? "✓" : ""}
              </span>
            </button>
          </li>
        ))}
      </ul>
      {uploading > 0 && (
        <Alert tone="info" className="mt-4">
          Se están subiendo {uploading === 1 ? "1 archivo" : `${uploading} archivos`}. Podés enviar cuando terminen.
        </Alert>
      )}
      {!allOk && !submitError && (
        <Alert tone="warning" className="mt-4">
          Tocá cada parte marcada para completar lo que falta.
        </Alert>
      )}
      {submitError && (
        <Alert tone="error" className="mt-4">
          {submitError}
        </Alert>
      )}
    </div>
  );
}
