import type { AnswerValue, Question, QuestionConfig } from "./questions";

/** Plain-text version of an answer, for the panel and the PDF. Empty string when unanswered. */
export function formatAnswer(q: Question, v: AnswerValue | undefined): string {
  if (v === null || v === undefined || v === "") return "";
  switch (q.type) {
    case "short_text":
    case "long_text":
      return String(v);
    case "number": {
      const c = q.config as QuestionConfig<"number">;
      return `${String(v).replace(".", ",")}${c.unit ? ` ${c.unit}` : ""}`;
    }
    case "slider": {
      // Show the scale too, so "8" reads as "8 (de 0 a 10)".
      const c = q.config as QuestionConfig<"slider">;
      const n = (x: number) => String(x).replace(".", ",");
      return `${n(v as number)} (de ${n(c.min)} a ${n(c.max)})`;
    }
    case "yes_no": {
      const c = q.config as QuestionConfig<"yes_no">;
      return v === true ? c.yesLabel : v === false ? c.noLabel : "";
    }
    case "single_choice": {
      const c = q.config as QuestionConfig<"single_choice">;
      const a = v as { option: string; other?: string };
      if (a.option === "__other") return `Otro: ${a.other ?? ""}`;
      return c.options.find((o) => o.id === a.option)?.label ?? "";
    }
    case "multiple_choice": {
      const c = q.config as QuestionConfig<"multiple_choice">;
      const a = v as { options: string[]; other?: string };
      return a.options
        .map((id) => (id === "__other" ? `Otro: ${a.other ?? ""}` : (c.options.find((o) => o.id === id)?.label ?? "")))
        .filter(Boolean)
        .join(" · ");
    }
    case "ranking": {
      const c = q.config as QuestionConfig<"ranking">;
      return (v as string[])
        .map((id, i) => `${i + 1}. ${c.items.find((x) => x.id === id)?.label ?? ""}`)
        .join("\n");
    }
    case "date": {
      const [y, m, d] = String(v).split("-");
      return d ? `${d}/${m}/${y}` : String(v);
    }
    default:
      return "";
  }
}
