import { describe, expect, it } from "vitest";
import { answersToMarkdown } from "@/lib/answers-markdown";
import { templateInputSchema, type TemplateSnapshot } from "@/lib/questions";

const snapshot = {
  ...templateInputSchema.parse({
    title: "Proyecto a medida",
    consentText: "Acepto",
    sections: [
      {
        id: "s1",
        title: "El negocio",
        questions: [
          { id: "q1", type: "short_text", prompt: "¿Cómo se llama?", config: {} },
          { id: "q2", type: "yes_no", prompt: "¿Ya tenés web?", config: {} },
          {
            id: "q3",
            type: "short_text",
            prompt: "¿Cuál es?",
            config: {},
            condition: { questionId: "q2", op: "eq", value: true },
          },
          { id: "q4", type: "photo", prompt: "Fotos del local", config: {} },
        ],
      },
      {
        id: "s2",
        title: "Solo si tiene web",
        condition: { match: "all", rules: [{ questionId: "q2", op: "eq", value: true }] },
        questions: [{ id: "q5", type: "long_text", prompt: "¿Qué le falta?", config: {} }],
      },
    ],
  }),
  templateId: "t1",
  version: 1,
} as TemplateSnapshot;

describe("answers as Markdown", () => {
  it("leaves out what didn't apply and counts files", () => {
    const md = answersToMarkdown({
      snapshot,
      answers: { q1: "La Yerbera", q2: false },
      client: { name: "Martín", company: "La Yerbera SRL" },
      fileCounts: { q4: 2 },
    });
    expect(md).toContain("# Proyecto a medida");
    expect(md).toContain("- **Cliente:** Martín (La Yerbera SRL)");
    expect(md).toContain("### ¿Cómo se llama?\n\nLa Yerbera");
    expect(md).toContain("### ¿Ya tenés web?\n\nNo");
    expect(md).toContain("_2 fotos (ver en el panel)_");
    expect(md).not.toContain("¿Cuál es?");
    expect(md).not.toContain("Solo si tiene web");
  });

  it("includes the conditional part when it applies", () => {
    const md = answersToMarkdown({
      snapshot,
      answers: { q1: "La Yerbera", q2: true, q3: "layerbera.com" },
      client: { name: "Martín" },
    });
    expect(md).toContain("### ¿Cuál es?\n\nlayerbera.com");
    expect(md).toContain("## Solo si tiene web");
    expect(md).toContain("### ¿Qué le falta?\n\n_Sin respuesta_");
    expect(md).toContain("_Sin archivos_");
  });
});

describe("photo hint", () => {
  it("changes as photos are added instead of repeating the limit", async () => {
    const { photoHint } = await import("@/components/answers");
    expect(photoHint(5, 0)).toBe("Hasta 5 fotos. Se achican antes de subir para que pesen poco.");
    expect(photoHint(1, 0)).toBe("Una sola foto. Se achican antes de subir para que pesen poco.");
    expect(photoHint(5, 2)).toBe("Podés agregar 3 más.");
    expect(photoHint(5, 4)).toBe("Podés agregar 1 más.");
    expect(photoHint(5, 5)).toBe("Llegaste al máximo de 5 fotos.");
    expect(photoHint(1, 1)).toBe("");
  });
});
