import { formatAnswer } from "./answer-format";
import { isFileType, shownSections, type AnswerValue, type TemplateSnapshot } from "./questions";

export type MarkdownInput = {
  snapshot: TemplateSnapshot;
  answers: Record<string, AnswerValue | undefined>;
  client: { name: string; company?: string | null };
  submittedAt?: string | Date | null;
  /** Number of ready files per question id. Files can't travel in text, so only their count goes in. */
  fileCounts?: Record<string, number>;
};

const KIND_WORD: Record<string, [string, string]> = {
  photo: ["foto", "fotos"],
  audio: ["audio", "audios"],
  video: ["video", "videos"],
};

/**
 * The client's answers as Markdown, to paste into a proposal or hand to an AI.
 * Only what applied: parts and questions that the conditions hid are left out.
 */
export function answersToMarkdown({ snapshot: t, answers, client, submittedAt, fileCounts = {} }: MarkdownInput): string {
  const out: string[] = [`# ${t.title}`, ""];
  out.push(`- **Cliente:** ${client.name}${client.company ? ` (${client.company})` : ""}`);
  if (submittedAt) {
    const day = new Date(submittedAt).toLocaleDateString("es-AR", { timeZone: "America/Argentina/Cordoba" });
    out.push(`- **Enviado:** ${day}`);
  }
  out.push("");
  for (const s of shownSections(t, answers)) {
    const qs = s.questions.filter((q) => q.type !== "info");
    if (!qs.length) continue;
    if (s.title) out.push(`## ${s.title}`, "");
    for (const q of qs) {
      out.push(`### ${q.prompt.trim() || "Pregunta sin texto"}`, "");
      let text: string;
      if (isFileType(q.type)) {
        const n = fileCounts[q.id] ?? 0;
        const [one, many] = KIND_WORD[q.type] ?? ["archivo", "archivos"];
        text = n ? `_${n} ${n === 1 ? one : many} (ver en el panel)_` : "_Sin archivos_";
      } else {
        text = formatAnswer(q, answers[q.id]) || "_Sin respuesta_";
      }
      out.push(text, "");
    }
  }
  return `${out.join("\n").trimEnd()}\n`;
}
