import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { allQuestions, templateInputSchema, type TemplateInput } from "@/lib/questions";
import { dropMissingMedia, starterTree, withNewIds } from "@/server/templates";

const example = (name: string): TemplateInput =>
  templateInputSchema.parse(JSON.parse(readFileSync(`plantillas/${name}.json`, "utf8")));

describe("new templates", () => {
  it("start with one part and one empty question", () => {
    const t = starterTree("Relevamiento");
    expect(t.sections).toHaveLength(1);
    expect(t.sections[0].questions).toHaveLength(1);
    expect(t.sections[0].questions[0]).toMatchObject({ type: "short_text", prompt: "", required: true });
  });
});

describe("copies and imports", () => {
  it("get new ids and keep every condition pointing inside the copy", () => {
    const original = example("pedido-de-cambios");
    const copy = withNewIds(original);
    const oldIds = new Set(allQuestions(original).map((q) => q.id));
    const newIds = new Set(allQuestions(copy).map((q) => q.id));
    expect([...newIds].some((id) => oldIds.has(id))).toBe(false);
    const sources = [...copy.sections, ...allQuestions(copy)].flatMap((x) => x.condition?.rules.map((r) => r.questionId) ?? []);
    expect(sources.length).toBeGreaterThan(0);
    expect(sources.every((id) => newIds.has(id))).toBe(true);
    expect(templateInputSchema.safeParse(copy).success).toBe(true);
  });

  it("drop images from another install but keep YouTube links", () => {
    const t = starterTree("x");
    t.sections[0].content = {
      text: "",
      attachments: [
        { type: "image", mediaId: "here", alt: "" },
        { type: "image", mediaId: "elsewhere", alt: "" },
        { type: "youtube", videoId: "dQw4w9WgXcQ" },
      ],
    };
    expect(dropMissingMedia(t, new Set(["here"]))).toBe(1);
    expect(t.sections[0].content?.attachments.map((a) => a.type)).toEqual(["image", "youtube"]);
  });
});
