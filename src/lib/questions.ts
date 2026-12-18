import { z } from "zod";

/* ------------------------------------------------------------------ */
/* Limits (shared by editor, portal and API)                          */
/* ------------------------------------------------------------------ */

export const LIMITS = {
  photo: { maxSide: 2048, quality: 0.8, maxPerQuestion: 10, maxBytes: 8 * 1024 * 1024 },
  audio: { maxDurationSec: 300, maxPerQuestion: 3, bitrate: 32_000, maxBytes: 15 * 1024 * 1024 },
  video: {
    maxDurationSec: 60,
    maxPerQuestionnaire: 2,
    maxGalleryBytes: 40 * 1024 * 1024,
    maxBytes: 40 * 1024 * 1024,
    bitrate: 1_500_000,
    width: 1280,
    height: 720,
  },
  questionnaireBytes: 100 * 1024 * 1024,
  adminImage: { maxSide: 2048, maxBytes: 10 * 1024 * 1024 },
  adminVideoBytes: 50 * 1024 * 1024,
  adminReservedBytes: 1024 * 1024 * 1024,
  r2FreeBytes: 10 * 1024 * 1024 * 1024,
  /** Multipart part size for videos (R2 requires >= 5 MiB except the last). */
  partSize: 5 * 1024 * 1024,
} as const;

/* ------------------------------------------------------------------ */
/* Question types                                                     */
/* ------------------------------------------------------------------ */

export const QUESTION_TYPES = [
  "short_text",
  "long_text",
  "number",
  "single_choice",
  "multiple_choice",
  "yes_no",
  "slider",
  "ranking",
  "date",
  "audio",
  "photo",
  "video",
  "info",
] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const QUESTION_TYPE_LABELS: Record<QuestionType, string> = {
  short_text: "Texto corto",
  long_text: "Texto largo",
  number: "Número",
  single_choice: "Opción única",
  multiple_choice: "Opción múltiple",
  yes_no: "Sí o no",
  slider: "Deslizador",
  ranking: "Ordenar",
  date: "Fecha",
  audio: "Audio",
  photo: "Fotos",
  video: "Video",
  info: "Solo contenido",
};

export const FILE_TYPES = ["audio", "photo", "video"] as const;
export type FileQuestionType = (typeof FILE_TYPES)[number];
export function isFileType(t: string): t is FileQuestionType {
  return (FILE_TYPES as readonly string[]).includes(t);
}

const id = z.string().min(1).max(64);
const dateStr = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Fecha inválida");
const option = z.object({ id, label: z.string().trim().min(1, "Opción vacía").max(300) });

export const configSchemas = {
  short_text: z.object({
    maxLength: z.number().int().min(1).max(1000).default(200),
    placeholder: z.string().max(200).default(""),
  }),
  long_text: z.object({
    maxLength: z.number().int().min(1).max(20000).default(3000),
    placeholder: z.string().max(200).default(""),
  }),
  number: z
    .object({
      min: z.number().nullable().default(null),
      max: z.number().nullable().default(null),
      unit: z.string().max(40).default(""),
      integer: z.boolean().default(false),
    })
    .refine((c) => c.min === null || c.max === null || c.min <= c.max, {
      message: "El mínimo no puede ser mayor que el máximo",
    }),
  single_choice: z.object({
    options: z.array(option).min(1, "Agregá al menos una opción").max(50),
    allowOther: z.boolean().default(false),
  }),
  multiple_choice: z
    .object({
      options: z.array(option).min(1, "Agregá al menos una opción").max(50),
      allowOther: z.boolean().default(false),
      minSelected: z.number().int().min(0).nullable().default(null),
      maxSelected: z.number().int().min(1).nullable().default(null),
    })
    .refine(
      (c) =>
        c.minSelected === null || c.maxSelected === null || c.minSelected <= c.maxSelected,
      { message: "El mínimo a elegir no puede ser mayor que el máximo" },
    ),
  yes_no: z.object({
    yesLabel: z.string().trim().min(1).max(40).default("Sí"),
    noLabel: z.string().trim().min(1).max(40).default("No"),
  }),
  slider: z
    .object({
      min: z.number().default(0),
      max: z.number().default(10),
      step: z.number().positive().default(1),
      minLabel: z.string().max(60).default(""),
      maxLabel: z.string().max(60).default(""),
    })
    .refine((c) => c.min < c.max, { message: "El mínimo tiene que ser menor que el máximo" }),
  ranking: z.object({
    items: z.array(option).min(2, "Agregá al menos dos elementos").max(30),
  }),
  date: z
    .object({
      minDate: dateStr.nullable().default(null),
      maxDate: dateStr.nullable().default(null),
    })
    .refine((c) => !c.minDate || !c.maxDate || c.minDate <= c.maxDate, {
      message: "La fecha mínima no puede ser posterior a la máxima",
    }),
  audio: z.object({
    maxDurationSec: z.number().int().min(5).max(LIMITS.audio.maxDurationSec).default(300),
    maxFiles: z.number().int().min(1).max(LIMITS.audio.maxPerQuestion).default(1),
  }),
  photo: z.object({
    maxFiles: z.number().int().min(1).max(LIMITS.photo.maxPerQuestion).default(5),
    forceCamera: z.boolean().default(false),
  }),
  video: z.object({
    maxDurationSec: z.number().int().min(5).max(LIMITS.video.maxDurationSec).default(60),
    maxFiles: z.number().int().min(1).max(LIMITS.video.maxPerQuestionnaire).default(1),
  }),
  info: z.object({}),
} satisfies Record<QuestionType, z.ZodType>;

export type QuestionConfig<T extends QuestionType = QuestionType> = z.output<
  (typeof configSchemas)[T]
>;

export function defaultConfig(type: QuestionType): QuestionConfig {
  const base: Partial<Record<QuestionType, unknown>> = {
    single_choice: { options: [{ id: "o1", label: "Opción 1" }] },
    multiple_choice: { options: [{ id: "o1", label: "Opción 1" }] },
    ranking: {
      items: [
        { id: "i1", label: "Elemento 1" },
        { id: "i2", label: "Elemento 2" },
      ],
    },
  };
  return configSchemas[type].parse(base[type] ?? {}) as QuestionConfig;
}

/* ------------------------------------------------------------------ */
/* Content attached to questions and sections                         */
/* ------------------------------------------------------------------ */

export const youtubeIdSchema = z.string().regex(/^[A-Za-z0-9_-]{11}$/, "Link de YouTube inválido");

export const attachmentSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("image"), mediaId: id, alt: z.string().max(300).default("") }),
  z.object({ type: z.literal("video"), mediaId: id }),
  z.object({ type: z.literal("youtube"), videoId: youtubeIdSchema }),
]);
export type Attachment = z.output<typeof attachmentSchema>;

export const contentSchema = z.object({
  /** Basic formatting: **bold**, lists with "- " and [links](https://...). */
  text: z.string().max(20000).default(""),
  attachments: z.array(attachmentSchema).max(20).default([]),
});
export type Content = z.output<typeof contentSchema>;

/** Accepts youtube.com/watch?v=, youtu.be/, /shorts/, /embed/ links or a bare id. */
export function parseYoutubeId(input: string): string | null {
  const s = input.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  let url: URL;
  try {
    url = new URL(s);
  } catch {
    return null;
  }
  const host = url.hostname.replace(/^www\.|^m\./, "");
  let candidate: string | null = null;
  if (host === "youtu.be") candidate = url.pathname.slice(1).split("/")[0];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (url.pathname === "/watch") candidate = url.searchParams.get("v");
    else {
      const m = url.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/?#]+)/);
      candidate = m?.[1] ?? null;
    }
  }
  return candidate && /^[A-Za-z0-9_-]{11}$/.test(candidate) ? candidate : null;
}

/* ------------------------------------------------------------------ */
/* Conditions                                                         */
/* ------------------------------------------------------------------ */

export const CONDITION_OPS = ["eq", "neq", "contains", "gt", "lt"] as const;
export type ConditionOp = (typeof CONDITION_OPS)[number];
export const CONDITION_OP_LABELS: Record<ConditionOp, string> = {
  eq: "es igual a",
  neq: "no es igual a",
  contains: "contiene",
  gt: "es mayor que",
  lt: "es menor que",
};

export const conditionSchema = z.object({
  questionId: id,
  op: z.enum(CONDITION_OPS),
  value: z.union([z.string().max(500), z.number(), z.boolean()]),
});
export type Condition = z.output<typeof conditionSchema>;

/** Which operators make sense for each source question type. */
export function opsForType(type: QuestionType): ConditionOp[] {
  switch (type) {
    case "short_text":
    case "long_text":
      return ["eq", "neq", "contains"];
    case "number":
    case "slider":
    case "date":
      return ["eq", "neq", "gt", "lt"];
    case "single_choice":
    case "yes_no":
      return ["eq", "neq"];
    case "multiple_choice":
      return ["contains"];
    default:
      return [];
  }
}

/* ------------------------------------------------------------------ */
/* Template structure                                                 */
/* ------------------------------------------------------------------ */

export const questionInputSchema = z
  .object({
    id,
    type: z.enum(QUESTION_TYPES),
    prompt: z.string().max(2000).default(""),
    help: z.string().max(4000).default(""),
    required: z.boolean().default(false),
    config: z.unknown(),
    content: contentSchema.nullable().default(null),
    condition: conditionSchema.nullable().default(null),
  })
  .transform((q, ctx) => {
    const parsed = configSchemas[q.type].safeParse(q.config ?? {});
    if (!parsed.success) {
      for (const issue of parsed.error.issues) {
        ctx.addIssue({ code: "custom", message: issue.message, path: ["config", ...issue.path] });
      }
      return z.NEVER;
    }
    return { ...q, required: q.type === "info" ? false : q.required, config: parsed.data as QuestionConfig };
  });
export type Question = z.output<typeof questionInputSchema>;

export const sectionInputSchema = z.object({
  id,
  title: z.string().max(300).default(""),
  description: z.string().max(4000).default(""),
  content: contentSchema.nullable().default(null),
  questions: z.array(questionInputSchema).max(200),
});
export type Section = z.output<typeof sectionInputSchema>;

export const templateInputSchema = z
  .object({
    title: z.string().trim().min(1, "Poné un título").max(300),
    description: z.string().max(4000).default(""),
    consentText: z.string().max(20000).default(""),
    sections: z.array(sectionInputSchema).max(50),
  })
  .superRefine((t, ctx) => {
    const seen = new Map<string, Question>();
    const sectionIds = new Set<string>();
    t.sections.forEach((s, si) => {
      if (sectionIds.has(s.id)) {
        ctx.addIssue({ code: "custom", message: "Sección repetida", path: ["sections", si, "id"] });
      }
      sectionIds.add(s.id);
      s.questions.forEach((q, qi) => {
        const path = ["sections", si, "questions", qi];
        if (seen.has(q.id)) {
          ctx.addIssue({ code: "custom", message: "Pregunta repetida", path: [...path, "id"] });
        }
        if (q.condition) {
          const src = seen.get(q.condition.questionId);
          if (!src) {
            ctx.addIssue({
              code: "custom",
              message: "La condición tiene que depender de una pregunta anterior",
              path: [...path, "condition"],
            });
          } else if (!opsForType(src.type).includes(q.condition.op)) {
            ctx.addIssue({
              code: "custom",
              message: "Esa condición no sirve para ese tipo de pregunta",
              path: [...path, "condition"],
            });
          }
        }
        seen.set(q.id, q);
      });
    });
  });
export type TemplateInput = z.output<typeof templateInputSchema>;

/** Frozen copy stored in each assignment. */
export type TemplateSnapshot = TemplateInput & {
  templateId: string;
  version: number;
};

export function allQuestions(t: { sections: Section[] }): Question[] {
  return t.sections.flatMap((s) => s.questions);
}

/* ------------------------------------------------------------------ */
/* Answers                                                            */
/* ------------------------------------------------------------------ */

export type AnswerValue =
  | string
  | number
  | boolean
  | string[]
  | { option: string; other?: string }
  | { options: string[]; other?: string }
  | null;

type Result = { ok: true; value: AnswerValue } | { ok: false; error: string };

const fail = (error: string): Result => ({ ok: false, error });

/**
 * Validates and normalizes an answer value for a question. `null` always
 * means "not answered" and is accepted (required is checked on submit).
 */
export function validateAnswer(q: Question, raw: unknown): Result {
  if (raw === null || raw === undefined || raw === "") return { ok: true, value: null };
  switch (q.type) {
    case "short_text":
    case "long_text": {
      const c = q.config as QuestionConfig<"short_text">;
      if (typeof raw !== "string") return fail("Respuesta inválida");
      if (raw.length > c.maxLength) return fail(`Máximo ${c.maxLength} caracteres`);
      return { ok: true, value: raw };
    }
    case "number": {
      const c = q.config as QuestionConfig<"number">;
      const n = typeof raw === "number" ? raw : Number(String(raw).replace(",", "."));
      if (!Number.isFinite(n)) return fail("Tiene que ser un número");
      if (c.integer && !Number.isInteger(n)) return fail("Tiene que ser un número entero");
      if (c.min !== null && n < c.min) return fail(`El mínimo es ${c.min}`);
      if (c.max !== null && n > c.max) return fail(`El máximo es ${c.max}`);
      return { ok: true, value: n };
    }
    case "single_choice": {
      const c = q.config as QuestionConfig<"single_choice">;
      const v = raw as { option?: unknown; other?: unknown };
      if (typeof v !== "object" || typeof v.option !== "string") return fail("Respuesta inválida");
      if (v.option === "__other") {
        if (!c.allowOther) return fail("Opción inválida");
        const other = typeof v.other === "string" ? v.other.slice(0, 500) : "";
        return { ok: true, value: { option: "__other", other } };
      }
      if (!c.options.some((o) => o.id === v.option)) return fail("Opción inválida");
      return { ok: true, value: { option: v.option } };
    }
    case "multiple_choice": {
      const c = q.config as QuestionConfig<"multiple_choice">;
      const v = raw as { options?: unknown; other?: unknown };
      if (typeof v !== "object" || !Array.isArray(v.options)) return fail("Respuesta inválida");
      const valid = new Set(c.options.map((o) => o.id));
      if (c.allowOther) valid.add("__other");
      const picked = [...new Set(v.options.filter((x): x is string => typeof x === "string"))];
      if (picked.some((p) => !valid.has(p))) return fail("Opción inválida");
      if (picked.length === 0) return { ok: true, value: null };
      if (c.maxSelected !== null && picked.length > c.maxSelected)
        return fail(`Podés elegir hasta ${c.maxSelected}`);
      const value: { options: string[]; other?: string } = { options: picked };
      if (picked.includes("__other") && typeof v.other === "string") value.other = v.other.slice(0, 500);
      return { ok: true, value };
    }
    case "yes_no":
      if (typeof raw !== "boolean") return fail("Respuesta inválida");
      return { ok: true, value: raw };
    case "slider": {
      const c = q.config as QuestionConfig<"slider">;
      const n = Number(raw);
      if (!Number.isFinite(n) || n < c.min || n > c.max) return fail("Valor fuera de la escala");
      return { ok: true, value: n };
    }
    case "ranking": {
      const c = q.config as QuestionConfig<"ranking">;
      if (!Array.isArray(raw) || raw.some((x) => typeof x !== "string")) return fail("Respuesta inválida");
      const ids = c.items.map((i) => i.id);
      const arr = raw as string[];
      if (arr.length !== ids.length || new Set(arr).size !== ids.length || arr.some((x) => !ids.includes(x)))
        return fail("Orden inválido");
      return { ok: true, value: arr };
    }
    case "date": {
      const c = q.config as QuestionConfig<"date">;
      if (typeof raw !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(raw)) return fail("Fecha inválida");
      if (c.minDate && raw < c.minDate) return fail("La fecha es anterior a la permitida");
      if (c.maxDate && raw > c.maxDate) return fail("La fecha es posterior a la permitida");
      return { ok: true, value: raw };
    }
    case "audio":
    case "photo":
    case "video":
    case "info":
      return fail("Esta pregunta no guarda un valor");
  }
}

/** The minimum selection of a multiple choice is checked on submit. */
export function checkComplete(q: Question, value: AnswerValue, fileCount: number): string | null {
  if (isFileType(q.type)) {
    return q.required && fileCount === 0 ? "Falta responder" : null;
  }
  if (q.type === "info") return null;
  const empty =
    value === null ||
    (typeof value === "string" && value.trim() === "") ||
    (q.type === "single_choice" &&
      (value as { option: string }).option === "__other" &&
      !(value as { other?: string }).other?.trim());
  if (empty) return q.required ? "Falta responder" : null;
  if (q.type === "multiple_choice") {
    const c = q.config as QuestionConfig<"multiple_choice">;
    const n = (value as { options: string[] }).options.length;
    if (c.minSelected !== null && n < c.minSelected) return `Elegí al menos ${c.minSelected}`;
  }
  return null;
}

/* ------------------------------------------------------------------ */
/* Visibility (conditional logic)                                     */
/* ------------------------------------------------------------------ */

function compare(src: Question, value: AnswerValue, c: Condition): boolean {
  if (value === null || value === undefined) return false;
  const norm = (s: unknown) => String(s).trim().toLocaleLowerCase("es");
  switch (src.type) {
    case "short_text":
    case "long_text": {
      const v = norm(value);
      const target = norm(c.value);
      if (c.op === "eq") return v === target;
      if (c.op === "neq") return v !== target;
      if (c.op === "contains") return v.includes(target);
      return false;
    }
    case "number":
    case "slider": {
      const v = Number(value);
      const target = Number(c.value);
      if (!Number.isFinite(target)) return false;
      if (c.op === "eq") return v === target;
      if (c.op === "neq") return v !== target;
      if (c.op === "gt") return v > target;
      if (c.op === "lt") return v < target;
      return false;
    }
    case "date": {
      const v = String(value);
      const target = String(c.value);
      if (c.op === "eq") return v === target;
      if (c.op === "neq") return v !== target;
      if (c.op === "gt") return v > target;
      if (c.op === "lt") return v < target;
      return false;
    }
    case "single_choice": {
      const v = (value as { option: string }).option;
      if (c.op === "eq") return v === c.value;
      if (c.op === "neq") return v !== c.value;
      return false;
    }
    case "yes_no": {
      const target = c.value === true || c.value === "true";
      if (c.op === "eq") return value === target;
      if (c.op === "neq") return value !== target;
      return false;
    }
    case "multiple_choice":
      return c.op === "contains" && (value as { options: string[] }).options.includes(String(c.value));
    default:
      return false;
  }
}

/**
 * Returns the ids of the questions that are visible given the answers.
 * A question whose condition depends on a hidden question is hidden too.
 */
export function visibleQuestionIds(
  t: { sections: Section[] },
  answers: Record<string, AnswerValue | undefined>,
): Set<string> {
  const visible = new Set<string>();
  const byId = new Map<string, Question>();
  for (const q of allQuestions(t)) {
    byId.set(q.id, q);
    if (!q.condition) {
      visible.add(q.id);
      continue;
    }
    const src = byId.get(q.condition.questionId);
    if (src && visible.has(src.id) && compare(src, answers[src.id] ?? null, q.condition)) {
      visible.add(q.id);
    }
  }
  return visible;
}
