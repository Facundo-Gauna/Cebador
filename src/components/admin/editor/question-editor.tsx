"use client";

import { randomId } from "@/lib/codes";
import {
  CONDITION_OP_LABELS,
  defaultConfig,
  LIMITS,
  opsForType,
  QUESTION_TYPE_LABELS,
  QUESTION_TYPES,
  type Condition,
  type Question,
  type Rule,
  type QuestionConfig,
  type QuestionType,
} from "@/lib/questions";
import { Button, Checkbox, cn, Field, Input, Select, Textarea } from "../../ui";
import { ContentEditor } from "./content-editor";

export type EditorQuestion = Omit<Question, "config"> & { config: Record<string, unknown> };

export const newQuestion = (type: QuestionType = "short_text"): EditorQuestion => ({
  id: randomId(9),
  type,
  prompt: "",
  help: "",
  required: type !== "info",
  config: defaultConfig(type) as Record<string, unknown>,
  content: null,
  condition: null,
});

type Opt = { id: string; label: string };

function OptionsEditor({ items, onChange, noun }: { items: Opt[]; onChange: (o: Opt[]) => void; noun: string }) {
  const move = (i: number, d: -1 | 1) => {
    const xs = [...items];
    const j = i + d;
    if (j < 0 || j >= xs.length) return;
    [xs[i], xs[j]] = [xs[j], xs[i]];
    onChange(xs);
  };
  return (
    <div className="space-y-2">
      {items.map((o, i) => (
        <div key={o.id} className="flex items-center gap-1">
          <Input
            value={o.label}
            placeholder={`${noun} ${i + 1}`}
            onChange={(e) => onChange(items.map((x) => (x.id === o.id ? { ...x, label: e.target.value } : x)))}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onChange([...items.slice(0, i + 1), { id: randomId(6), label: "" }, ...items.slice(i + 1)]);
              }
            }}
          />
          <button type="button" className="size-9 shrink-0 text-gray-500 disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Subir">
            ↑
          </button>
          <button type="button" className="size-9 shrink-0 text-gray-500 disabled:opacity-30" disabled={i === items.length - 1} onClick={() => move(i, 1)} aria-label="Bajar">
            ↓
          </button>
          <button type="button" className="size-9 shrink-0 text-red-700" onClick={() => onChange(items.filter((x) => x.id !== o.id))} aria-label="Quitar">
            ✕
          </button>
        </div>
      ))}
      <Button type="button" size="sm" variant="ghost" onClick={() => onChange([...items, { id: randomId(6), label: "" }])}>
        + Agregar {noun.toLowerCase()}
      </Button>
    </div>
  );
}

const num = (v: string): number | null => (v.trim() === "" ? null : Number(v.replace(",", ".")));

function ConfigEditor({ q, set }: { q: EditorQuestion; set: (c: Record<string, unknown>) => void }) {
  const c = q.config as Record<string, unknown>;
  const upd = (patch: Record<string, unknown>) => set({ ...c, ...patch });
  switch (q.type) {
    case "short_text":
    case "long_text": {
      const x = c as QuestionConfig<"short_text">;
      return (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Texto de ejemplo">
            <Input value={x.placeholder} onChange={(e) => upd({ placeholder: e.target.value })} />
          </Field>
          <Field label="Largo máximo (caracteres)">
            <Input type="number" min={1} value={x.maxLength} onChange={(e) => upd({ maxLength: Number(e.target.value) || 1 })} />
          </Field>
        </div>
      );
    }
    case "number": {
      const x = c as QuestionConfig<"number">;
      return (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="Mínimo">
            <Input inputMode="decimal" value={x.min ?? ""} onChange={(e) => upd({ min: num(e.target.value) })} />
          </Field>
          <Field label="Máximo">
            <Input inputMode="decimal" value={x.max ?? ""} onChange={(e) => upd({ max: num(e.target.value) })} />
          </Field>
          <Field label="Unidad">
            <Input value={x.unit} placeholder="m², $, kg…" onChange={(e) => upd({ unit: e.target.value })} />
          </Field>
          <div className="flex items-end">
            <Checkbox checked={x.integer} onChange={(v) => upd({ integer: v })} label="Sin decimales" />
          </div>
        </div>
      );
    }
    case "single_choice":
    case "multiple_choice": {
      const x = c as QuestionConfig<"multiple_choice">;
      return (
        <div className="space-y-3">
          <OptionsEditor items={x.options} onChange={(options) => upd({ options })} noun="Opción" />
          <Checkbox checked={x.allowOther} onChange={(v) => upd({ allowOther: v })} label="Agregar “Otro” con texto libre" />
          {q.type === "multiple_choice" && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="Elegir como mínimo">
                <Input type="number" min={0} value={x.minSelected ?? ""} onChange={(e) => upd({ minSelected: num(e.target.value) })} />
              </Field>
              <Field label="Elegir como máximo">
                <Input type="number" min={1} value={x.maxSelected ?? ""} onChange={(e) => upd({ maxSelected: num(e.target.value) })} />
              </Field>
            </div>
          )}
        </div>
      );
    }
    case "yes_no": {
      const x = c as QuestionConfig<"yes_no">;
      return (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Botón del sí">
            <Input value={x.yesLabel} onChange={(e) => upd({ yesLabel: e.target.value })} />
          </Field>
          <Field label="Botón del no">
            <Input value={x.noLabel} onChange={(e) => upd({ noLabel: e.target.value })} />
          </Field>
        </div>
      );
    }
    case "slider": {
      const x = c as QuestionConfig<"slider">;
      return (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field label="Desde">
            <Input inputMode="decimal" value={x.min} onChange={(e) => upd({ min: num(e.target.value) ?? 0 })} />
          </Field>
          <Field label="Hasta">
            <Input inputMode="decimal" value={x.max} onChange={(e) => upd({ max: num(e.target.value) ?? 0 })} />
          </Field>
          <Field label="De a">
            <Input inputMode="decimal" value={x.step} onChange={(e) => upd({ step: num(e.target.value) ?? 1 })} />
          </Field>
          <Field label="Texto del mínimo">
            <Input value={x.minLabel} placeholder="Nada" onChange={(e) => upd({ minLabel: e.target.value })} />
          </Field>
          <Field label="Texto del máximo">
            <Input value={x.maxLabel} placeholder="Mucho" onChange={(e) => upd({ maxLabel: e.target.value })} />
          </Field>
        </div>
      );
    }
    case "ranking": {
      const x = c as QuestionConfig<"ranking">;
      return <OptionsEditor items={x.items} onChange={(items) => upd({ items })} noun="Elemento" />;
    }
    case "date": {
      const x = c as QuestionConfig<"date">;
      return (
        <div className="grid grid-cols-2 gap-3">
          <Field label="Desde (opcional)">
            <Input type="date" value={x.minDate ?? ""} onChange={(e) => upd({ minDate: e.target.value || null })} />
          </Field>
          <Field label="Hasta (opcional)">
            <Input type="date" value={x.maxDate ?? ""} onChange={(e) => upd({ maxDate: e.target.value || null })} />
          </Field>
        </div>
      );
    }
    case "audio":
    case "video": {
      const x = c as QuestionConfig<"audio">;
      const lim = q.type === "audio" ? LIMITS.audio : LIMITS.video;
      const maxFiles = q.type === "audio" ? LIMITS.audio.maxPerQuestion : LIMITS.video.maxPerQuestionnaire;
      return (
        <div className="grid grid-cols-2 gap-3">
          <Field label={`Duración máxima (segundos, hasta ${lim.maxDurationSec})`}>
            <Input
              type="number"
              min={5}
              max={lim.maxDurationSec}
              value={x.maxDurationSec}
              onChange={(e) => upd({ maxDurationSec: Math.min(lim.maxDurationSec, Number(e.target.value) || 5) })}
            />
          </Field>
          <Field label={`Cantidad (hasta ${maxFiles})`}>
            <Input type="number" min={1} max={maxFiles} value={x.maxFiles} onChange={(e) => upd({ maxFiles: Math.min(maxFiles, Number(e.target.value) || 1) })} />
          </Field>
        </div>
      );
    }
    case "photo": {
      const x = c as QuestionConfig<"photo">;
      return (
        <div className="grid grid-cols-2 items-end gap-3">
          <Field label={`Cantidad de fotos (hasta ${LIMITS.photo.maxPerQuestion})`}>
            <Input
              type="number"
              min={1}
              max={LIMITS.photo.maxPerQuestion}
              value={x.maxFiles}
              onChange={(e) => upd({ maxFiles: Math.min(LIMITS.photo.maxPerQuestion, Number(e.target.value) || 1) })}
            />
          </Field>
          <Checkbox checked={x.forceCamera} onChange={(v) => upd({ forceCamera: v })} label="Abrir directo la cámara" />
        </div>
      );
    }
    default:
      return null;
  }
}

/** Value input for a rule, depending on the source question type. */
function RuleValue({ src, rule, set }: { src: EditorQuestion; rule: Rule; set: (r: Rule) => void }) {
  const c = src.config as Record<string, unknown>;
  if (src.type === "yes_no") {
    const x = c as QuestionConfig<"yes_no">;
    return (
      <Select aria-label="Valor" value={String(rule.value)} onChange={(e) => set({ ...rule, value: e.target.value === "true" })}>
        <option value="true">{x.yesLabel}</option>
        <option value="false">{x.noLabel}</option>
      </Select>
    );
  }
  if (src.type === "single_choice" || src.type === "multiple_choice") {
    const x = c as QuestionConfig<"single_choice">;
    return (
      <Select aria-label="Valor" value={String(rule.value)} onChange={(e) => set({ ...rule, value: e.target.value })}>
        <option value="">Elegí una opción…</option>
        {x.options.map((o) => (
          <option key={o.id} value={o.id}>
            {o.label || "(sin texto)"}
          </option>
        ))}
        {x.allowOther && <option value="__other">Otro</option>}
      </Select>
    );
  }
  if (src.type === "date")
    return <Input aria-label="Valor" type="date" value={String(rule.value)} onChange={(e) => set({ ...rule, value: e.target.value })} />;
  if (src.type === "number" || src.type === "slider")
    return (
      <Input aria-label="Valor" inputMode="decimal" value={String(rule.value)} onChange={(e) => set({ ...rule, value: num(e.target.value) ?? 0 })} />
    );
  return <Input aria-label="Valor" value={String(rule.value)} onChange={(e) => set({ ...rule, value: e.target.value })} />;
}

const ruleFor = (src: EditorQuestion): Rule => ({
  questionId: src.id,
  op: opsForType(src.type)[0],
  value: src.type === "yes_no" ? true : "",
});

/**
 * Editor for "show only if…": one or more rules on earlier questions, joined
 * by "all" or "any". Used by questions and by whole parts.
 */
export function ConditionEditor({
  condition,
  earlier,
  set,
  noun,
}: {
  condition: Condition | null;
  earlier: EditorQuestion[];
  set: (c: Condition | null) => void;
  /** "esta pregunta" or "esta parte". */
  noun: string;
}) {
  const sources = earlier.filter((x) => opsForType(x.type).length > 0);
  if (!condition)
    return sources.length ? (
      <Button type="button" size="sm" variant="ghost" onClick={() => set({ match: "all", rules: [ruleFor(sources[sources.length - 1])] })}>
        + Mostrar {noun} solo si…
      </Button>
    ) : null;

  const setRule = (i: number, r: Rule) => set({ ...condition, rules: condition.rules.map((x, j) => (j === i ? r : x)) });
  const removeRule = (i: number) => {
    const rules = condition.rules.filter((_, j) => j !== i);
    set(rules.length ? { ...condition, rules } : null);
  };
  const many = condition.rules.length > 1;
  return (
    <div className="space-y-2 rounded-lg border border-sky-200 bg-sky-50 p-3">
      <div className="flex flex-wrap items-center gap-2 text-sm font-medium text-sky-900">
        <span>Mostrar {noun} solo si</span>
        {many && (
          <>
            <span>se cumple</span>
            <Select
              aria-label="Cuántas reglas tienen que cumplirse"
              className="min-h-9 w-auto! py-1"
              value={condition.match}
              onChange={(e) => set({ ...condition, match: e.target.value as Condition["match"] })}
            >
              <option value="all">todo esto</option>
              <option value="any">alguna de estas</option>
            </Select>
          </>
        )}
      </div>
      {condition.rules.map((rule, i) => {
        const src = earlier.find((x) => x.id === rule.questionId);
        return (
          <div key={i} className="grid gap-2 sm:grid-cols-[2fr_1fr_1.5fr_auto]">
            <Select
              aria-label="Pregunta"
              value={rule.questionId}
              onChange={(e) => setRule(i, ruleFor(sources.find((x) => x.id === e.target.value)!))}
            >
              {!src && <option value={rule.questionId}>(pregunta que ya no está antes)</option>}
              {sources.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.prompt || "(pregunta sin texto)"}
                </option>
              ))}
            </Select>
            <Select aria-label="Comparación" value={rule.op} onChange={(e) => setRule(i, { ...rule, op: e.target.value as Rule["op"] })}>
              {(src ? opsForType(src.type) : [rule.op]).map((op) => (
                <option key={op} value={op}>
                  {src?.type === "multiple_choice" && op === "contains" ? "incluye" : CONDITION_OP_LABELS[op]}
                </option>
              ))}
            </Select>
            {src ? <RuleValue src={src} rule={rule} set={(r) => setRule(i, r)} /> : <span />}
            <Button type="button" size="sm" variant="ghost" onClick={() => removeRule(i)} aria-label="Quitar esta regla">
              ✕
            </Button>
          </div>
        );
      })}
      {condition.rules.length < 10 && sources.length > 0 && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          onClick={() => set({ ...condition, rules: [...condition.rules, ruleFor(sources[sources.length - 1])] })}
        >
          + Agregar otra regla
        </Button>
      )}
    </div>
  );
}

export function QuestionEditor({
  q,
  index,
  open,
  toggle,
  onChange,
  onRemove,
  onDuplicate,
  earlier,
  error,
  dragHandle,
  moveTargets,
  onMoveTo,
}: {
  q: EditorQuestion;
  index: number;
  open: boolean;
  toggle: () => void;
  onChange: (q: EditorQuestion) => void;
  onRemove: () => void;
  onDuplicate: () => void;
  earlier: EditorQuestion[];
  error?: string;
  dragHandle?: React.ReactNode;
  moveTargets: { id: string; title: string }[];
  onMoveTo: (sectionId: string) => void;
}) {
  const patch = (p: Partial<EditorQuestion>) => onChange({ ...q, ...p });
  return (
    <div className={cn("rounded-xl border bg-surface", error ? "border-red-300" : "border-cream-200")}>
      <div className="flex items-center gap-2 px-2 py-2">
        {dragHandle}
        <button type="button" onClick={toggle} className="flex min-h-11 min-w-0 flex-1 items-center gap-2 text-left">
          <span className="shrink-0 rounded bg-cream-100 px-2 py-0.5 text-xs text-gray-700">{QUESTION_TYPE_LABELS[q.type]}</span>
          <span className={cn("truncate", !q.prompt && "text-gray-400")}>
            {index + 1}. {q.prompt || "Pregunta sin texto"}
          </span>
          {q.required && q.type !== "info" && <span className="text-red-700">*</span>}
          {q.condition && <span className="shrink-0 text-xs text-sky-700">condicional</span>}
        </button>
        <span className="text-gray-400" aria-hidden>
          {open ? "▾" : "▸"}
        </span>
      </div>
      {error && <p className="px-4 pb-2 text-sm text-red-700">{error}</p>}
      {open && (
        <div className="space-y-4 border-t border-cream-100 p-4">
          <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
            <Field label="Pregunta">
              <Textarea rows={2} value={q.prompt} onChange={(e) => patch({ prompt: e.target.value })} autoFocus={!q.prompt} />
            </Field>
            <Field label="Tipo">
              <Select
                value={q.type}
                onChange={(e) => {
                  const type = e.target.value as QuestionType;
                  patch({ type, config: defaultConfig(type) as Record<string, unknown>, required: type === "info" ? false : q.required });
                }}
              >
                {QUESTION_TYPES.map((t) => (
                  <option key={t} value={t}>
                    {QUESTION_TYPE_LABELS[t]}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <Field label="Ayuda (opcional)">
            <Input value={q.help} onChange={(e) => patch({ help: e.target.value })} placeholder="Una aclaración corta debajo de la pregunta" />
          </Field>
          <ConfigEditor q={q} set={(config) => patch({ config })} />
          <details className="rounded-lg border border-cream-200 p-3" open={Boolean(q.content)}>
            <summary className="cursor-pointer text-sm font-medium">Texto, imágenes o video de apoyo</summary>
            <div className="mt-3">
              <ContentEditor value={q.content} onChange={(content) => patch({ content })} />
            </div>
          </details>
          <ConditionEditor condition={q.condition} earlier={earlier} noun="esta pregunta" set={(condition) => patch({ condition })} />
          <div className="flex flex-wrap items-center gap-2 border-t border-cream-100 pt-3">
            {q.type !== "info" && <Checkbox checked={q.required} onChange={(v) => patch({ required: v })} label="Obligatoria" />}
            <span className="flex-1" />
            {moveTargets.length > 0 && (
              <Select className="min-h-9 w-auto py-1 text-sm" value="" onChange={(e) => e.target.value && onMoveTo(e.target.value)}>
                <option value="">Mover a…</option>
                {moveTargets.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </Select>
            )}
            <Button type="button" size="sm" variant="ghost" onClick={onDuplicate}>
              Duplicar
            </Button>
            <Button type="button" size="sm" variant="ghost" className="text-red-700" onClick={onRemove}>
              Borrar
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
