"use client";

import {
  DndContext,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useEffect, useRef, useState } from "react";
import { fmtBytes, fmtDuration } from "@/lib/format";
import { compressImage, mediaDuration, micErrorMessage, Recorder } from "@/lib/media-client";
import { LIMITS, type AnswerValue, type Question, type QuestionConfig } from "@/lib/questions";
import type { QueueItem } from "@/lib/upload-client";
import { AudioPlayer } from "./audio-player";
import { useQuestionA11y } from "./question-block";
import { Alert, Button, cn, Input, Textarea } from "./ui";

export type ServerFile = {
  id: string;
  questionId: string;
  kind: string;
  mime: string;
  bytes: number;
  durationMs: number | null;
  status: string;
};

export type NewFile = { kind: "audio" | "photo" | "video"; mime: string; blob: Blob; durationMs: number | null };

export type AnswerProps = {
  question: Question;
  value: AnswerValue;
  onChange: (v: AnswerValue) => void;
  disabled?: boolean;
  files?: ServerFile[];
  queue?: QueueItem[];
  fileBase?: string;
  onAddFile?: (f: NewFile) => Promise<void> | void;
  onRemoveFile?: (id: string) => void;
  onRemoveQueued?: (localId: string) => void;
  onRetryQueued?: () => void;
  /** Videos already in the questionnaire (all questions), for the limit of 2. */
  videosInQuestionnaire?: number;
};

export function AnswerInput(p: AnswerProps) {
  const { question: q } = p;
  switch (q.type) {
    case "short_text":
    case "long_text":
      return <TextAnswer {...p} />;
    case "number":
      return <NumberAnswer {...p} />;
    case "single_choice":
      return <SingleChoice {...p} />;
    case "multiple_choice":
      return <MultipleChoice {...p} />;
    case "yes_no":
      return <YesNo {...p} />;
    case "slider":
      return <SliderAnswer {...p} />;
    case "ranking":
      return <RankingAnswer {...p} />;
    case "date":
      return <DateAnswer {...p} />;
    case "photo":
      return <PhotoAnswer {...p} />;
    case "audio":
      return <RecordAnswer {...p} kind="audio" />;
    case "video":
      return <RecordAnswer {...p} kind="video" />;
    case "info":
      return null;
  }
}

/* ------------------------------------------------------------------ */

function TextAnswer({ question: q, value, onChange, disabled }: AnswerProps) {
  const c = q.config as QuestionConfig<"short_text">;
  const v = typeof value === "string" ? value : "";
  const id = `q-${q.id}`;
  const a11y = useQuestionA11y();
  return (
    <div>
      {q.type === "short_text" ? (
        <Input
          id={id}
          {...a11y}
          value={v}
          maxLength={c.maxLength}
          placeholder={c.placeholder}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
      ) : (
        <Textarea
          id={id}
          {...a11y}
          value={v}
          rows={5}
          maxLength={c.maxLength}
          placeholder={c.placeholder}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
        />
      )}
      {v.length > c.maxLength * 0.8 && (
        <p className="mt-1 text-right text-xs text-gray-500">
          {v.length} / {c.maxLength}
        </p>
      )}
    </div>
  );
}

function NumberAnswer({ question: q, value, onChange, disabled }: AnswerProps) {
  const c = q.config as QuestionConfig<"number">;
  const [text, setText] = useState(value === null || value === undefined ? "" : String(value).replace(".", ","));
  const a11y = useQuestionA11y();
  return (
    <div className="flex items-center gap-2">
      <Input
        {...a11y}
        inputMode={c.integer ? "numeric" : "decimal"}
        value={text}
        disabled={disabled}
        className="max-w-48"
        onChange={(e) => {
          const t = e.target.value.replace(/[^\d,.\-]/g, "");
          setText(t);
          const n = Number(t.replace(",", "."));
          onChange(t.trim() === "" ? null : Number.isFinite(n) ? n : (t as unknown as number));
        }}
      />
      {c.unit && <span className="text-gray-600">{c.unit}</span>}
      {(c.min !== null || c.max !== null) && (
        <span className="text-xs text-gray-500">
          {c.min !== null && `mín. ${c.min}`} {c.max !== null && `máx. ${c.max}`}
        </span>
      )}
    </div>
  );
}

function OptionCard({
  selected,
  multi,
  label,
  onClick,
  disabled,
}: {
  selected: boolean;
  multi?: boolean;
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role={multi ? "checkbox" : "radio"}
      aria-checked={selected}
      disabled={disabled}
      onClick={onClick}
      className={cn(
        "flex min-h-12 w-full items-center gap-3 rounded-lg border px-4 py-2.5 text-left transition-colors",
        selected ? "border-primary bg-primary/5 ring-1 ring-primary" : "border-cream-300 bg-surface hover:bg-cream-50",
      )}
    >
      <span
        aria-hidden
        className={cn(
          "flex size-5 shrink-0 items-center justify-center border-2",
          multi ? "rounded" : "rounded-full",
          selected ? "border-primary bg-primary text-white" : "border-gray-400",
        )}
      >
        {selected && (multi ? "✓" : <span className="size-2 rounded-full bg-surface" />)}
      </span>
      <span>{label}</span>
    </button>
  );
}

function SingleChoice({ question: q, value, onChange, disabled }: AnswerProps) {
  const c = q.config as QuestionConfig<"single_choice">;
  const v = (value as { option: string; other?: string } | null) ?? null;
  const a11y = useQuestionA11y();
  return (
    <div role="radiogroup" {...a11y} className="space-y-2">
      {c.options.map((o) => (
        <OptionCard
          key={o.id}
          label={o.label}
          selected={v?.option === o.id}
          disabled={disabled}
          onClick={() => onChange({ option: o.id })}
        />
      ))}
      {c.allowOther && (
        <>
          <OptionCard
            label="Otro"
            selected={v?.option === "__other"}
            disabled={disabled}
            onClick={() => onChange({ option: "__other", other: v?.other ?? "" })}
          />
          {v?.option === "__other" && (
            <Input
              autoFocus
              aria-label="¿Cuál?"
              placeholder="¿Cuál?"
              value={v.other ?? ""}
              disabled={disabled}
              onChange={(e) => onChange({ option: "__other", other: e.target.value })}
            />
          )}
        </>
      )}
    </div>
  );
}

function MultipleChoice({ question: q, value, onChange, disabled }: AnswerProps) {
  const c = q.config as QuestionConfig<"multiple_choice">;
  const v = (value as { options: string[]; other?: string } | null) ?? { options: [] };
  const toggle = (id: string) => {
    const has = v.options.includes(id);
    if (!has && c.maxSelected !== null && v.options.length >= c.maxSelected) return;
    const options = has ? v.options.filter((x) => x !== id) : [...v.options, id];
    onChange(options.length ? { ...v, options } : null);
  };
  const a11y = useQuestionA11y();
  return (
    <div role="group" {...a11y} className="space-y-2">
      {(c.minSelected !== null || c.maxSelected !== null) && (
        <p className="text-sm text-gray-600">
          {c.minSelected !== null && c.maxSelected !== null
            ? c.minSelected === c.maxSelected
              ? `Elegí ${c.minSelected}`
              : `Elegí entre ${c.minSelected} y ${c.maxSelected}`
            : c.minSelected !== null
              ? `Elegí al menos ${c.minSelected}`
              : `Elegí hasta ${c.maxSelected}`}
        </p>
      )}
      {c.options.map((o) => (
        <OptionCard
          key={o.id}
          multi
          label={o.label}
          selected={v.options.includes(o.id)}
          disabled={disabled}
          onClick={() => toggle(o.id)}
        />
      ))}
      {c.allowOther && (
        <>
          <OptionCard multi label="Otro" selected={v.options.includes("__other")} disabled={disabled} onClick={() => toggle("__other")} />
          {v.options.includes("__other") && (
            <Input
              aria-label="¿Cuál?"
              placeholder="¿Cuál?"
              value={v.other ?? ""}
              disabled={disabled}
              onChange={(e) => onChange({ ...v, other: e.target.value })}
            />
          )}
        </>
      )}
    </div>
  );
}

function YesNo({ question: q, value, onChange, disabled }: AnswerProps) {
  const c = q.config as QuestionConfig<"yes_no">;
  const a11y = useQuestionA11y();
  return (
    <div role="radiogroup" {...a11y} className="grid grid-cols-2 gap-3">
      {[
        [true, c.yesLabel],
        [false, c.noLabel],
      ].map(([val, label]) => (
        <button
          key={String(val)}
          type="button"
          role="radio"
          aria-checked={value === val}
          disabled={disabled}
          onClick={() => onChange(val as boolean)}
          className={cn(
            "min-h-14 rounded-lg border text-lg font-medium transition-colors",
            value === val ? "border-primary bg-primary text-white" : "border-cream-300 bg-surface hover:bg-cream-50",
          )}
        >
          {label as string}
        </button>
      ))}
    </div>
  );
}

function SliderAnswer({ question: q, value, onChange, disabled }: AnswerProps) {
  const c = q.config as QuestionConfig<"slider">;
  const v = typeof value === "number" ? value : null;
  const shown = v ?? (c.min + c.max) / 2;
  const clamp = (n: number) => Math.min(c.max, Math.max(c.min, Math.round(n / c.step) * c.step));
  const fmt = (n: number) => String(Number(n.toFixed(6))).replace(".", ",");
  return (
    <div>
      <div className="mb-1 text-center text-3xl font-semibold text-mate-700" aria-live="polite">
        {v === null ? <span className="text-base font-normal text-gray-500">Mové el control para elegir</span> : fmt(v)}
      </div>
      <div className="flex items-center gap-3">
        <Button
          type="button"
          variant="outline"
          className="size-11 shrink-0 text-xl"
          disabled={disabled}
          aria-label="Menos"
          onClick={() => onChange(clamp(shown - c.step))}
        >
          −
        </Button>
        <input
          type="range"
          className="slider"
          min={c.min}
          max={c.max}
          step={c.step}
          value={shown}
          disabled={disabled}
          aria-label={q.prompt}
          onChange={(e) => onChange(clamp(Number(e.target.value)))}
        />
        <Button
          type="button"
          variant="outline"
          className="size-11 shrink-0 text-xl"
          disabled={disabled}
          aria-label="Más"
          onClick={() => onChange(clamp(shown + c.step))}
        >
          +
        </Button>
      </div>
      <div className="mt-1 flex justify-between px-14 text-sm text-gray-600">
        <span>{c.minLabel || fmt(c.min)}</span>
        <span>{c.maxLabel || fmt(c.max)}</span>
      </div>
    </div>
  );
}

function SortableRow({
  id,
  label,
  index,
  count,
  move,
  disabled,
}: {
  id: string;
  label: string;
  index: number;
  count: number;
  move: (from: number, to: number) => void;
  disabled?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id, disabled });
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "flex min-h-12 items-center gap-2 rounded-lg border border-cream-300 bg-surface pl-3",
        isDragging && "z-10 shadow-lg ring-2 ring-mate-400",
      )}
    >
      <span className="w-6 text-center font-semibold text-mate-700">{index + 1}</span>
      <span
        {...attributes}
        {...listeners}
        className="flex flex-1 cursor-grab touch-manipulation items-center gap-2 py-2.5 select-none"
        aria-label={`${label}. Mantené presionado para arrastrar`}
      >
        <span aria-hidden className="text-gray-400">⠿</span>
        {label}
      </span>
      <div className="flex">
        <button
          type="button"
          className="size-11 rounded-lg text-lg text-gray-600 hover:bg-cream-50 disabled:opacity-30"
          disabled={disabled || index === 0}
          aria-label={`Subir ${label}`}
          onClick={() => move(index, index - 1)}
        >
          ↑
        </button>
        <button
          type="button"
          className="size-11 rounded-lg text-lg text-gray-600 hover:bg-cream-50 disabled:opacity-30"
          disabled={disabled || index === count - 1}
          aria-label={`Bajar ${label}`}
          onClick={() => move(index, index + 1)}
        >
          ↓
        </button>
      </div>
    </li>
  );
}

function RankingAnswer({ question: q, value, onChange, disabled }: AnswerProps) {
  const c = q.config as QuestionConfig<"ranking">;
  const ids = Array.isArray(value) && value.length === c.items.length ? (value as string[]) : c.items.map((i) => i.id);
  const label = (id: string) => c.items.find((i) => i.id === id)?.label ?? id;
  // On phones dragging starts with a long press so it doesn't fight with scrolling.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const move = (from: number, to: number) => onChange(arrayMove(ids, from, to));
  const onDragEnd = (e: DragEndEvent) => {
    if (!e.over || e.active.id === e.over.id) return;
    move(ids.indexOf(String(e.active.id)), ids.indexOf(String(e.over.id)));
  };
  return (
    <div>
      <p className="mb-2 text-sm text-gray-600">Arrastrá (en el celular, mantené presionado) o usá las flechas. Arriba va lo más importante.</p>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
        <SortableContext items={ids} strategy={verticalListSortingStrategy}>
          <ol className="space-y-2">
            {ids.map((id, i) => (
              <SortableRow key={id} id={id} label={label(id)} index={i} count={ids.length} move={move} disabled={disabled} />
            ))}
          </ol>
        </SortableContext>
      </DndContext>
      {!Array.isArray(value) && !disabled && (
        <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={() => onChange(ids)}>
          Dejar este orden
        </Button>
      )}
    </div>
  );
}

function DateAnswer({ question: q, value, onChange, disabled }: AnswerProps) {
  const c = q.config as QuestionConfig<"date">;
  const a11y = useQuestionA11y();
  return (
    <Input
      {...a11y}
      type="date"
      className="max-w-56"
      value={typeof value === "string" ? value : ""}
      min={c.minDate ?? undefined}
      max={c.maxDate ?? undefined}
      disabled={disabled}
      onChange={(e) => onChange(e.target.value || null)}
    />
  );
}

/* ------------------------------------------------------------------ */
/* Files                                                              */
/* ------------------------------------------------------------------ */

function FileList({
  kind,
  files,
  queue,
  fileBase,
  onRemoveFile,
  onRemoveQueued,
  onRetryQueued,
  disabled,
}: Pick<AnswerProps, "files" | "queue" | "fileBase" | "onRemoveFile" | "onRemoveQueued" | "onRetryQueued" | "disabled"> & {
  kind: "audio" | "photo" | "video";
}) {
  const ready = (files ?? []).filter((f) => f.status === "ready");
  if (!ready.length && !queue?.length) return null;
  return (
    <ul className={cn("mt-3 gap-2", kind === "photo" ? "grid grid-cols-2 sm:grid-cols-3" : "space-y-2")}>
      {ready.map((f) => (
        <li key={f.id} className="relative rounded-lg border border-cream-200 bg-surface p-2">
          {kind === "photo" && fileBase && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={`${fileBase}/${f.id}`} alt="Foto subida" className="aspect-square w-full rounded object-cover" loading="lazy" />
          )}
          {kind === "audio" && fileBase && <AudioPlayer src={`${fileBase}/${f.id}`} durationMs={f.durationMs} />}
          {kind === "video" && fileBase && (
            <video src={`${fileBase}/${f.id}`} controls playsInline preload="metadata" className="w-full rounded bg-black" />
          )}
          <div className="mt-1 flex items-center justify-between gap-2 text-xs text-gray-500">
            <span>
              ✓ Guardado {f.durationMs ? `· ${fmtDuration(f.durationMs)}` : ""} · {fmtBytes(f.bytes)}
            </span>
            {!disabled && onRemoveFile && (
              <button type="button" className="min-h-9 px-2 text-red-700" onClick={() => onRemoveFile(f.id)}>
                Quitar
              </button>
            )}
          </div>
        </li>
      ))}
      {queue?.map((it) => (
        <li key={it.localId} className="rounded-lg border border-dashed border-cream-300 bg-cream-50 p-2 text-sm">
          <div className="flex items-center justify-between gap-2">
            <span>
              {it.status === "error" ? "⚠ No se pudo subir" : it.status === "uploading" ? "Subiendo…" : "En espera"} ·{" "}
              {fmtBytes(it.bytes)}
            </span>
            {it.status === "error" && (
              <span className="flex gap-1">
                {onRetryQueued && (
                  <button type="button" className="min-h-9 px-2 text-mate-700" onClick={onRetryQueued}>
                    Reintentar
                  </button>
                )}
                {onRemoveQueued && (
                  <button type="button" className="min-h-9 px-2 text-red-700" onClick={() => onRemoveQueued(it.localId)}>
                    Quitar
                  </button>
                )}
              </span>
            )}
          </div>
          <div className="mt-1 h-2 overflow-hidden rounded-full bg-cream-200">
            <div className="h-full bg-primary transition-all" style={{ width: `${Math.round(it.progress * 100)}%` }} />
          </div>
          {it.error && <p className="mt-1 text-xs text-red-700">{it.error}</p>}
        </li>
      ))}
    </ul>
  );
}

/** One line under the photo button that changes as photos are added, instead of repeating the same limit. */
export function photoHint(max: number, count: number): string {
  if (count === 0) {
    return `${max === 1 ? "Una sola foto" : `Hasta ${max} fotos`}. Se achican antes de subir para que pesen poco.`;
  }
  const left = max - count;
  if (left <= 0) return max === 1 ? "" : `Llegaste al máximo de ${max} fotos.`;
  return left === 1 ? "Podés agregar 1 más." : `Podés agregar ${left} más.`;
}

function PhotoAnswer(p: AnswerProps) {
  const c = p.question.config as QuestionConfig<"photo">;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const count = (p.files?.filter((f) => f.status === "ready").length ?? 0) + (p.queue?.length ?? 0);
  const left = c.maxFiles - count;
  const onFiles = async (list: FileList | null) => {
    if (!list?.length || !p.onAddFile) return;
    setError(null);
    setBusy(true);
    try {
      for (const file of [...list].slice(0, left)) {
        const { blob } = await compressImage(file);
        await p.onAddFile({ kind: "photo", mime: blob.type, blob, durationMs: null });
      }
      if (list.length > left) setError(`Elegiste ${list.length} y entraban ${left}: se agregaron las primeras.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div>
      {!p.disabled && left > 0 && (
        <label
          className={cn(
            "flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-lg border-2 border-dashed border-mate-300 bg-mate-50 px-4 text-mate-800",
            busy && "pointer-events-none opacity-60",
          )}
        >
          <span aria-hidden>📷</span>
          {busy ? "Preparando foto…" : count ? "Agregar otra foto" : "Sacar o elegir una foto"}
          <input
            type="file"
            accept="image/*"
            multiple={left > 1}
            {...(c.forceCamera ? { capture: "environment" as const } : {})}
            className="sr-only"
            onChange={(e) => {
              void onFiles(e.target.files);
              e.target.value = "";
            }}
          />
        </label>
      )}
      <p className="mt-1 text-xs text-gray-500">{photoHint(c.maxFiles, count)}</p>
      {error && <p className="mt-1 text-sm text-red-700">{error}</p>}
      <FileList kind="photo" {...p} />
    </div>
  );
}

function RecordAnswer(p: AnswerProps & { kind: "audio" | "video" }) {
  const { kind } = p;
  const c = p.question.config as QuestionConfig<"audio" | "video">;
  const maxSec = c.maxDurationSec;
  const [recording, setRecording] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const recRef = useRef<Recorder | null>(null);
  const previewRef = useRef<HTMLVideoElement>(null);
  const count = (p.files?.filter((f) => f.status === "ready").length ?? 0) + (p.queue?.length ?? 0);
  let left = c.maxFiles - count;
  if (kind === "video") {
    left = Math.min(left, LIMITS.video.maxPerQuestionnaire - (p.videosInQuestionnaire ?? 0));
  }
  const canRecord = typeof window !== "undefined" && Recorder.supported(kind);

  useEffect(() => {
    if (!recording) return;
    const t = setInterval(() => setElapsed(recRef.current?.elapsedMs() ?? 0), 250);
    return () => clearInterval(t);
  }, [recording]);
  useEffect(() => () => recRef.current?.cancel(), []);

  const start = async () => {
    setError(null);
    const rec = new Recorder(kind, maxSec, async (r) => {
      setRecording(false);
      if (previewRef.current) previewRef.current.srcObject = null;
      if (r.blob.size === 0) return setError("La grabación quedó vacía. Probá de nuevo.");
      try {
        await p.onAddFile?.({ kind, mime: r.mime, blob: r.blob, durationMs: Math.min(r.durationMs, maxSec * 1000) });
      } catch (e) {
        setError((e as Error).message);
      }
    });
    try {
      const stream = await rec.start();
      recRef.current = rec;
      setElapsed(0);
      setRecording(true);
      if (kind === "video" && previewRef.current) {
        previewRef.current.srcObject = stream;
        void previewRef.current.play().catch(() => {});
      }
    } catch (e) {
      rec.cancel();
      setError(micErrorMessage(e));
    }
  };

  const pick = async (file: File | undefined) => {
    if (!file || !p.onAddFile) return;
    setError(null);
    const maxBytes = kind === "audio" ? LIMITS.audio.maxBytes : LIMITS.video.maxGalleryBytes;
    if (file.size > maxBytes) return setError(`El archivo pesa ${fmtBytes(file.size)}. El máximo es ${fmtBytes(maxBytes)}.`);
    const d = await mediaDuration(file, kind);
    if (d === null) return setError("No pude leer ese archivo. Probá con otro.");
    if (d > maxSec * 1000 + 1000)
      return setError(`Dura ${fmtDuration(d)}. El máximo es ${fmtDuration(maxSec * 1000)}: elegí uno más corto.`);
    const mime = file.type || (kind === "audio" ? "audio/mp4" : "video/mp4");
    try {
      await p.onAddFile({ kind, mime, blob: file, durationMs: d });
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const label = kind === "audio" ? "audio" : "video";
  return (
    <div>
      {kind === "video" && (
        <video
          ref={previewRef}
          muted
          playsInline
          className={cn("mb-2 w-full rounded-lg bg-black", !recording && "hidden")}
        />
      )}
      {!p.disabled && left > 0 && (
        <div className="space-y-2">
          {canRecord &&
            (recording ? (
              <Button type="button" variant="danger" size="lg" className="w-full" onClick={() => recRef.current?.stop()}>
                <span className="size-3 animate-pulse rounded-full bg-surface" /> Detener · {fmtDuration(elapsed)} /{" "}
                {fmtDuration(maxSec * 1000)}
              </Button>
            ) : (
              <Button type="button" size="lg" className="w-full" onClick={start}>
                {kind === "audio" ? "🎙 Grabar audio" : "🎥 Grabar video"}
              </Button>
            ))}
          {!recording && (
            <label className="flex min-h-11 cursor-pointer items-center justify-center rounded-lg border border-cream-300 bg-surface px-4 text-sm text-mate-800 hover:bg-cream-50">
              {kind === "audio" ? "Subir un audio grabado con otra app" : "Elegir un video de la galería"}
              <input
                type="file"
                accept={kind === "audio" ? "audio/*" : "video/*"}
                className="sr-only"
                onChange={(e) => {
                  void pick(e.target.files?.[0]);
                  e.target.value = "";
                }}
              />
            </label>
          )}
        </div>
      )}
      <p className="mt-1 text-xs text-gray-500">
        Hasta {c.maxFiles} {label}
        {c.maxFiles > 1 ? "s" : ""} de {fmtDuration(maxSec * 1000)} como máximo.
        {kind === "video" && ` En todo el cuestionario podés subir hasta ${LIMITS.video.maxPerQuestionnaire} videos.`}
      </p>
      {kind === "video" && left <= 0 && count < c.maxFiles && !p.disabled && (
        <Alert tone="info">Ya subiste los {LIMITS.video.maxPerQuestionnaire} videos que permite el cuestionario.</Alert>
      )}
      {error && <p className="mt-1 text-sm text-red-700">{error}</p>}
      <FileList {...p} kind={kind} />
    </div>
  );
}
