"use client";

import {
  closestCenter,
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "@/lib/api";
import { randomId } from "@/lib/codes";
import { fmtDateTime } from "@/lib/format";
import { conditionSources, templateInputSchema, type Condition, type Content, type TemplateInput } from "@/lib/questions";
import { Markdown } from "../../markdown";
import { DEFAULT_CONSENT } from "@/lib/consent";
import { Alert, Badge, Button, Card, Checkbox, Dialog, Field, Input, Spinner, Textarea } from "../../ui";
import { PageHeader } from "../shell";
import { ContentEditor } from "./content-editor";
import { Preview } from "./preview";
import { ConditionEditor, newQuestion, QuestionEditor, type EditorQuestion } from "./question-editor";

type EditorSection = {
  id: string;
  title: string;
  description: string;
  content: Content | null;
  condition: Condition | null;
  questions: EditorQuestion[];
};
type Tree = { title: string; description: string; consentText: string; aiConsent: boolean; sections: EditorSection[] };
type Meta = { status: "draft" | "published"; version: number; archived: boolean; updatedBy: string | null; updatedAt: string };


const newSection = (n: number): EditorSection => ({
  id: randomId(9),
  title: `Parte ${n}`,
  description: "",
  content: null,
  condition: null,
  questions: [newQuestion()],
});

/** File name for an exported template: "relevamiento-web.cebador.json". */
function exportName(title: string) {
  const slug = title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);
  return `${slug || "plantilla"}.cebador.json`;
}

type SaveState = "saved" | "dirty" | "saving" | "invalid" | "error";

function Sortable({ id, children }: { id: string; children: (handle: React.ReactNode) => React.ReactNode }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id });
  const handle = (
    <span
      {...attributes}
      {...listeners}
      className="flex size-9 shrink-0 cursor-grab touch-none items-center justify-center rounded text-gray-400 hover:bg-cream-100"
      aria-label="Arrastrar para ordenar"
    >
      ⠿
    </span>
  );
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={isDragging ? "relative z-10 opacity-80 shadow-lg" : undefined}>
      {children(handle)}
    </div>
  );
}

function issuesToMessages(tree: Tree) {
  const r = templateInputSchema.safeParse(tree);
  if (r.success)
    return { ok: true as const, byQuestion: {} as Record<string, string>, bySection: {} as Record<string, string>, general: [] as string[] };
  const byQuestion: Record<string, string> = {};
  const bySection: Record<string, string> = {};
  const general: string[] = [];
  for (const i of r.error.issues) {
    const [k, si, k2, qi] = i.path as (string | number)[];
    if (k === "sections" && k2 === "questions" && typeof si === "number" && typeof qi === "number") {
      const q = tree.sections[si]?.questions[qi];
      if (q && !byQuestion[q.id]) byQuestion[q.id] = i.message;
    } else if (k === "sections" && k2 === "condition" && typeof si === "number") {
      const sec = tree.sections[si];
      if (sec && !bySection[sec.id]) bySection[sec.id] = i.message;
    } else general.push(i.message);
  }
  return { ok: false as const, byQuestion, bySection, general };
}

export function TemplateEditor({ id }: { id: string }) {
  const router = useRouter();
  const [tree, setTree] = useState<Tree | null>(null);
  const [meta, setMeta] = useState<Meta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [save, setSave] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [preview, setPreview] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latest = useRef<Tree | null>(null);

  useEffect(() => {
    api<{ template: Meta & Tree }>(`/api/admin/templates/${id}`).then(
      ({ template: t }) => {
        setTree({
          title: t.title,
          description: t.description,
          consentText: t.consentText || DEFAULT_CONSENT,
          // The default text already mentions AI.
          aiConsent: t.consentText ? t.aiConsent : true,
          sections: t.sections as EditorSection[],
        });
        setMeta({ status: t.status, version: t.version, archived: t.archived, updatedBy: t.updatedBy, updatedAt: t.updatedAt });
        if (!t.consentText) setSave("dirty");
        const imported = new URLSearchParams(window.location.search).get("importada");
        if (imported !== null) {
          const n = Number(imported);
          setNotice(
            n > 0
              ? `Plantilla importada como borrador. Quité ${n === 1 ? "1 imagen o video" : `${n} imágenes o videos`} que estaban en otro Cebador; podés subirlos de nuevo.`
              : "Plantilla importada como borrador. Revisala y publicala cuando esté lista.",
          );
          window.history.replaceState(null, "", window.location.pathname);
        }
      },
      (e) => setError((e as Error).message),
    );
  }, [id]);

  const validation = useMemo(() => (tree ? issuesToMessages(tree) : null), [tree]);

  const persist = useCallback(async () => {
    const t = latest.current;
    if (!t) return;
    if (!issuesToMessages(t).ok) {
      setSave("invalid");
      return;
    }
    setSave("saving");
    setSaveError(null);
    try {
      await api(`/api/admin/templates/${id}`, { method: "PUT", body: t });
      setMeta((m) => (m ? { ...m, status: "draft", updatedAt: new Date().toISOString() } : m));
      setSave(latest.current === t ? "saved" : "dirty");
    } catch (e) {
      setSave("error");
      setSaveError((e as Error).message);
    }
  }, [id]);

  const update = (fn: (t: Tree) => Tree) => {
    setTree((t) => {
      if (!t) return t;
      const next = fn(t);
      latest.current = next;
      return next;
    });
    setSave("dirty");
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void persist(), 1500);
  };

  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (save === "dirty" || save === "saving" || save === "invalid") e.preventDefault();
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [save]);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));

  if (error) return <Alert tone="error">{error}</Alert>;
  if (!tree || !meta)
    return (
      <div className="flex justify-center py-10 text-mate-700">
        <Spinner />
      </div>
    );

  const allQs = tree.sections.flatMap((s) => s.questions);
  const setSection = (sid: string, fn: (s: EditorSection) => EditorSection) =>
    update((t) => ({ ...t, sections: t.sections.map((s) => (s.id === sid ? fn(s) : s)) }));

  const onSectionDrag = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    update((t) => {
      const ids = t.sections.map((s) => s.id);
      return { ...t, sections: arrayMove(t.sections, ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over!.id))) };
    });
  };

  const publish = async () => {
    if (timer.current) clearTimeout(timer.current);
    setBusy("publish");
    setNotice(null);
    setSaveError(null);
    try {
      if (!issuesToMessages(tree).ok) throw new Error("Corregí lo marcado en rojo antes de publicar.");
      if (save !== "saved") {
        latest.current = tree;
        await api(`/api/admin/templates/${id}`, { method: "PUT", body: tree });
        setSave("saved");
      }
      const r = await api<{ version: number }>(`/api/admin/templates/${id}/publish`, { body: {} });
      setMeta((m) => (m ? { ...m, status: "published", version: r.version } : m));
      setNotice(`Publicada como versión ${r.version}. Ya podés mandarla a clientes.`);
    } catch (e) {
      setSaveError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const duplicate = async () => {
    setBusy("dup");
    try {
      const r = await api<{ id: string }>("/api/admin/templates", { body: { duplicateOf: id } });
      router.push(`/admin/plantillas/${r.id}`);
    } catch (e) {
      setSaveError((e as Error).message);
      setBusy(null);
    }
  };

  const exportJson = () => {
    const parsed = templateInputSchema.safeParse(tree);
    if (!parsed.success) {
      setSaveError("Corregí lo marcado en rojo antes de exportar.");
      return;
    }
    const blob = new Blob([JSON.stringify(parsed.data, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = exportName(tree.title);
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const removeTemplate = async () => {
    if (!confirm("Si ya se mandó a clientes se archiva (los cuestionarios siguen funcionando). Si no, se borra. ¿Seguir?")) return;
    try {
      await api(`/api/admin/templates/${id}`, { method: "DELETE" });
      router.replace("/admin/plantillas");
    } catch (e) {
      setSaveError((e as Error).message);
    }
  };

  const saveLabel: Record<SaveState, string> = {
    saved: "Guardado",
    dirty: "Cambios sin guardar…",
    saving: "Guardando…",
    invalid: "Hay cosas para corregir",
    error: "No se pudo guardar",
  };

  return (
    <div className="mx-auto max-w-3xl pb-10">
      <PageHeader title={tree.title || "Plantilla sin título"} back="/admin/plantillas">
        <Button variant="outline" onClick={() => setPreview(true)}>
          Vista previa
        </Button>
        <Button onClick={publish} loading={busy === "publish"} disabled={save === "invalid" || meta.archived || (meta.status === "published" && save === "saved")}>
          {meta.status === "published" ? "Publicada ✓" : "Publicar"}
        </Button>
      </PageHeader>

      <div className="sticky top-14 z-20 -mx-4 mb-4 flex flex-wrap items-center gap-2 border-b border-cream-200 bg-cream-50/95 px-4 py-2 text-sm backdrop-blur lg:top-0">
        {meta.archived ? (
          <Badge>Archivada</Badge>
        ) : meta.status === "published" ? (
          <Badge tone="green">Publicada · v{meta.version}</Badge>
        ) : (
          <Badge tone="yellow">{meta.version ? `Cambios sin publicar (última v${meta.version})` : "Borrador"}</Badge>
        )}
        <span className={save === "invalid" || save === "error" ? "text-red-700" : "text-gray-500"}>{saveLabel[save]}</span>
        <span className="flex-1" />
        <span className="hidden text-gray-500 sm:inline">
          {meta.updatedBy ? `${meta.updatedBy} · ` : ""}
          {fmtDateTime(meta.updatedAt)}
        </span>
      </div>

      {notice && (
        <Alert tone="success" className="mb-4">
          {notice}
        </Alert>
      )}
      {saveError && (
        <Alert tone="error" className="mb-4">
          {saveError}
        </Alert>
      )}
      {meta.status === "published" && meta.version > 0 && (
        <p className="mb-4 text-sm text-gray-600">
          Si cambiás algo, la plantilla vuelve a borrador hasta que la publiques de nuevo. Los cuestionarios ya mandados no
          cambian.
        </p>
      )}
      {validation && !validation.ok && validation.general.length > 0 && (
        <Alert tone="warning" className="mb-4">
          {validation.general.join(" · ")}
        </Alert>
      )}

      <Card className="mb-6 space-y-4 p-4">
        <Field label="Título">
          <Input value={tree.title} onChange={(e) => update((t) => ({ ...t, title: e.target.value }))} />
        </Field>
        <Field label="Presentación (la ve el cliente al entrar)">
          <Textarea rows={3} value={tree.description} onChange={(e) => update((t) => ({ ...t, description: e.target.value }))} />
        </Field>
        <details>
          <summary className="cursor-pointer text-sm font-medium">Aviso de consentimiento (obligatorio)</summary>
          <Textarea
            rows={8}
            className="mt-2"
            value={tree.consentText}
            onChange={(e) => update((t) => ({ ...t, consentText: e.target.value }))}
          />
          <Checkbox
            checked={tree.aiConsent}
            onChange={(v) => update((t) => ({ ...t, aiConsent: v }))}
            label="Este aviso incluye el uso de IA"
          />
          <p className="text-xs text-gray-500">
            Tildalo solo si el texto dice que las respuestas pueden procesarse con inteligencia artificial. Sin esto, un
            modelo conectado por MCP solo recibe el texto de las respuestas, sin fotos, audios ni videos.
          </p>
          <p className="mt-1 text-xs text-gray-500">
            Se guarda el texto exacto que aceptó cada cliente, con la fecha y el dispositivo. Revisalo con quien corresponda
            antes de usarlo.
          </p>
          <div className="mt-2 rounded-lg bg-cream-50 p-3 text-sm">
            <Markdown text={tree.consentText} />
          </div>
        </details>
      </Card>

      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onSectionDrag}>
        <SortableContext items={tree.sections.map((s) => s.id)} strategy={verticalListSortingStrategy}>
          <div className="space-y-6">
            {tree.sections.map((s, si) => (
              <Sortable key={s.id} id={s.id}>
                {(handle) => (
                  <SectionEditor
                    section={s}
                    index={si}
                    handle={handle}
                    allQs={allQs}
                    sections={tree.sections}
                    errors={validation && !validation.ok ? validation.byQuestion : {}}
                    sectionError={validation && !validation.ok ? validation.bySection[s.id] : undefined}
                    open={open}
                    setOpen={setOpen}
                    onChange={(fn) => setSection(s.id, fn)}
                    onRemove={() => {
                      const ids = new Set(s.questions.map((q) => q.id));
                      const deps = [...tree.sections.filter((x) => x.id !== s.id), ...allQs.filter((q) => !ids.has(q.id))].filter((x) =>
                        conditionSources(x.condition).some((src) => ids.has(src)),
                      ).length;
                      const msg = `¿Borrar "${s.title}" con sus ${s.questions.length} preguntas?${deps ? ` Hay ${deps} pregunta(s) o parte(s) que dependen de ellas.` : ""}`;
                      if (s.questions.length && !confirm(msg)) return;
                      update((t) => ({ ...t, sections: t.sections.filter((x) => x.id !== s.id) }));
                    }}
                    onMoveQuestion={(qid, target) =>
                      update((t) => {
                        const q = t.sections.flatMap((x) => x.questions).find((x) => x.id === qid)!;
                        return {
                          ...t,
                          sections: t.sections.map((x) =>
                            x.id === target
                              ? { ...x, questions: [...x.questions.filter((y) => y.id !== qid), q] }
                              : { ...x, questions: x.questions.filter((y) => y.id !== qid) },
                          ),
                        };
                      })
                    }
                  />
                )}
              </Sortable>
            ))}
          </div>
        </SortableContext>
      </DndContext>

      <Button
        variant="secondary"
        className="mt-6 w-full"
        onClick={() => update((t) => ({ ...t, sections: [...t.sections, newSection(t.sections.length + 1)] }))}
      >
        + Agregar parte
      </Button>

      <div className="mt-10 flex flex-wrap gap-2 border-t border-cream-200 pt-4">
        <Button variant="ghost" onClick={duplicate} loading={busy === "dup"}>
          Duplicar plantilla
        </Button>
        <Button variant="ghost" onClick={exportJson}>
          Exportar archivo
        </Button>
        <Button variant="ghost" className="text-red-700" onClick={removeTemplate}>
          Archivar o borrar
        </Button>
      </div>

      <Dialog open={preview} onClose={() => setPreview(false)} title="Vista previa" wide>
        {preview && validation?.ok ? (
          <Preview template={templateInputSchema.parse(tree) as TemplateInput} />
        ) : (
          <Alert tone="warning">Corregí lo marcado en rojo para ver la vista previa.</Alert>
        )}
      </Dialog>
    </div>
  );
}

function SectionEditor({
  section: s,
  index,
  handle,
  allQs,
  sections,
  errors,
  sectionError,
  open,
  setOpen,
  onChange,
  onRemove,
  onMoveQuestion,
}: {
  section: EditorSection;
  index: number;
  handle: React.ReactNode;
  allQs: EditorQuestion[];
  sections: EditorSection[];
  errors: Record<string, string>;
  sectionError?: string;
  open: string | null;
  setOpen: (id: string | null) => void;
  onChange: (fn: (s: EditorSection) => EditorSection) => void;
  onRemove: () => void;
  onMoveQuestion: (qid: string, sectionId: string) => void;
}) {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }), useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }));
  const onDrag = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    onChange((x) => {
      const ids = x.questions.map((q) => q.id);
      return { ...x, questions: arrayMove(x.questions, ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over!.id))) };
    });
  };
  const setQ = (q: EditorQuestion) => onChange((x) => ({ ...x, questions: x.questions.map((y) => (y.id === q.id ? q : y)) }));
  const add = () => {
    const q = newQuestion();
    onChange((x) => ({ ...x, questions: [...x.questions, q] }));
    setOpen(q.id);
  };
  return (
    <section className="rounded-2xl border border-cream-300 bg-cream-100/60 p-3 sm:p-4">
      <div className="mb-3 flex items-center gap-2">
        {handle}
        <span className="text-sm text-gray-500">Parte {index + 1}</span>
        <Input
          className="min-h-10 flex-1 font-semibold"
          value={s.title}
          placeholder="Título de la parte"
          onChange={(e) => onChange((x) => ({ ...x, title: e.target.value }))}
        />
        <button type="button" onClick={onRemove} className="size-10 rounded-lg text-red-700 hover:bg-red-50" aria-label="Borrar parte">
          ✕
        </button>
      </div>
      {s.condition && (
        <p className="-mt-1 mb-2 pl-12 text-xs text-sky-700">Esta parte es condicional: solo la ve quien cumple lo de abajo.</p>
      )}
      <details className="mb-3 rounded-lg bg-surface p-3" open={Boolean(s.description || s.content)}>
        <summary className="cursor-pointer text-sm font-medium">Introducción de esta parte</summary>
        <div className="mt-3 space-y-3">
          <Textarea
            rows={2}
            placeholder="Texto corto arriba de las preguntas (opcional)"
            value={s.description}
            onChange={(e) => onChange((x) => ({ ...x, description: e.target.value }))}
          />
          <ContentEditor value={s.content} onChange={(content) => onChange((x) => ({ ...x, content }))} textLabel="Más texto" />
        </div>
      </details>
      {index > 0 && (
        <div className="mb-3">
          <ConditionEditor
            condition={s.condition}
            earlier={sections.slice(0, index).flatMap((x) => x.questions)}
            noun="esta parte"
            set={(condition) => onChange((x) => ({ ...x, condition }))}
          />
          {sectionError && <p className="mt-1 text-sm text-red-700">{sectionError}</p>}
        </div>
      )}
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDrag}>
        <SortableContext items={s.questions.map((q) => q.id)} strategy={verticalListSortingStrategy}>
          <div className="space-y-2">
            {s.questions.map((q, qi) => {
              const pos = allQs.findIndex((x) => x.id === q.id);
              return (
                <Sortable key={q.id} id={q.id}>
                  {(qHandle) => (
                    <QuestionEditor
                      q={q}
                      index={qi}
                      open={open === q.id}
                      toggle={() => setOpen(open === q.id ? null : q.id)}
                      onChange={setQ}
                      onRemove={() => {
                        const deps = [...allQs, ...sections].filter((x) => conditionSources(x.condition).includes(q.id));
                        if (deps.length && !confirm(`Hay ${deps.length} pregunta(s) o parte(s) que dependen de esta. ¿Borrarla igual?`)) return;
                        onChange((x) => ({ ...x, questions: x.questions.filter((y) => y.id !== q.id) }));
                      }}
                      onDuplicate={() => {
                        const copy = { ...structuredClone(q), id: randomId(9) };
                        onChange((x) => ({ ...x, questions: [...x.questions.slice(0, qi + 1), copy, ...x.questions.slice(qi + 1)] }));
                        setOpen(copy.id);
                      }}
                      earlier={allQs.slice(0, pos)}
                      error={errors[q.id]}
                      dragHandle={qHandle}
                      moveTargets={sections.filter((x) => x.id !== s.id).map((x, i) => ({ id: x.id, title: x.title || `Parte ${i + 1}` }))}
                      onMoveTo={(target) => onMoveQuestion(q.id, target)}
                    />
                  )}
                </Sortable>
              );
            })}
          </div>
        </SortableContext>
      </DndContext>
      <Button variant="outline" size="sm" className="mt-3" onClick={add}>
        + Agregar pregunta
      </Button>
    </section>
  );
}
