import { describe, expect, it } from "vitest";
import {
  checkComplete,
  defaultConfig,
  parseYoutubeId,
  templateInputSchema,
  validateAnswer,
  normalizeCondition,
  visibleQuestionIds,
  visibleSectionIds,
  type Condition,
  type Question,
  type Rule,
  type Section,
} from "@/lib/questions";

const when = (questionId: string, op: Rule["op"], value: Rule["value"]): Condition => ({
  match: "all",
  rules: [{ questionId, op, value }],
});

function sec(id: string, questions: Question[], condition: Condition | null = null): Section {
  return { id, title: "", description: "", content: null, condition, questions };
}

function q(partial: Partial<Question> & Pick<Question, "id" | "type">): Question {
  return {
    prompt: "",
    help: "",
    required: false,
    content: null,
    condition: null,
    config: defaultConfig(partial.type),
    ...partial,
  } as Question;
}

describe("template validation", () => {
  const base = {
    title: "Librería",
    consentText: "Acepto",
    sections: [
      {
        id: "s1",
        questions: [
          { id: "q1", type: "yes_no", config: {} },
          { id: "q2", type: "short_text", config: {}, condition: { questionId: "q1", op: "eq", value: true } },
        ],
      },
    ],
  };

  it("accepts a valid template and fills defaults", () => {
    const t = templateInputSchema.parse(base);
    expect(t.sections[0].questions[0].config).toEqual({ yesLabel: "Sí", noLabel: "No" });
    expect(t.sections[0].questions[1].config).toMatchObject({ maxLength: 200 });
  });

  it("rejects conditions that look forward", () => {
    const bad = structuredClone(base);
    bad.sections[0].questions[0] = { ...bad.sections[0].questions[0], condition: { questionId: "q2", op: "eq", value: "x" } } as never;
    expect(templateInputSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects operators that do not fit the source type", () => {
    const bad = structuredClone(base);
    (bad.sections[0].questions[1] as { condition: unknown }).condition = { questionId: "q1", op: "gt", value: 3 };
    expect(templateInputSchema.safeParse(bad).success).toBe(false);
  });

  it("rejects invalid config", () => {
    const bad = { ...base, sections: [{ id: "s1", questions: [{ id: "q1", type: "slider", config: { min: 5, max: 1 } }] }] };
    const r = templateInputSchema.safeParse(bad);
    expect(r.success).toBe(false);
  });

  it("forces info questions to be optional", () => {
    const t = templateInputSchema.parse({
      title: "x",
      sections: [{ id: "s", questions: [{ id: "i", type: "info", required: true, config: {} }] }],
    });
    expect(t.sections[0].questions[0].required).toBe(false);
  });
});

describe("answers", () => {
  it("validates numbers with limits", () => {
    const n = q({ id: "n", type: "number", config: { min: 0, max: 10, unit: "", integer: true } });
    expect(validateAnswer(n, "5")).toEqual({ ok: true, value: 5 });
    expect(validateAnswer(n, "3,5").ok).toBe(false);
    expect(validateAnswer(n, 11).ok).toBe(false);
  });

  it("validates choices and other", () => {
    const s = q({ id: "s", type: "single_choice", config: { options: [{ id: "a", label: "A" }], allowOther: true } });
    expect(validateAnswer(s, { option: "a" })).toEqual({ ok: true, value: { option: "a" } });
    expect(validateAnswer(s, { option: "zz" }).ok).toBe(false);
    expect(validateAnswer(s, { option: "__other", other: "B" })).toEqual({ ok: true, value: { option: "__other", other: "B" } });
    const m = q({
      id: "m",
      type: "multiple_choice",
      config: { options: [{ id: "a", label: "A" }, { id: "b", label: "B" }], allowOther: false, minSelected: 2, maxSelected: 2 },
    });
    expect(validateAnswer(m, { options: ["a", "b", "a"] })).toEqual({ ok: true, value: { options: ["a", "b"] } });
    expect(checkComplete(m, { options: ["a"] }, 0)).toMatch(/al menos 2/);
  });

  it("validates ranking as a permutation", () => {
    const r = q({ id: "r", type: "ranking" });
    expect(validateAnswer(r, ["i2", "i1"]).ok).toBe(true);
    expect(validateAnswer(r, ["i1", "i1"]).ok).toBe(false);
    expect(validateAnswer(r, ["i1"]).ok).toBe(false);
  });

  it("checks required file questions by file count", () => {
    const p = q({ id: "p", type: "photo", required: true });
    expect(checkComplete(p, null, 0)).toBe("Falta responder");
    expect(checkComplete(p, null, 1)).toBeNull();
  });

  it("validates dates within the range", () => {
    const d = q({ id: "d", type: "date", config: { minDate: "2026-01-01", maxDate: "2026-12-31" } });
    expect(validateAnswer(d, "2026-05-01").ok).toBe(true);
    expect(validateAnswer(d, "2025-05-01").ok).toBe(false);
  });
});

describe("conditional visibility", () => {
  const t = {
    sections: [
      sec("s", [
        q({ id: "a", type: "yes_no" }),
        q({ id: "b", type: "number", condition: when("a", "eq", true) }),
        q({ id: "c", type: "short_text", condition: when("b", "gt", 10) }),
        q({
          id: "d",
          type: "multiple_choice",
          config: { options: [{ id: "x", label: "X" }, { id: "y", label: "Y" }], allowOther: false, minSelected: null, maxSelected: null },
        }),
        q({ id: "e", type: "short_text", condition: when("d", "contains", "x") }),
      ]),
    ],
  };

  it("hides chains whose source is hidden", () => {
    expect([...visibleQuestionIds(t, {})]).toEqual(["a", "d"]);
    expect([...visibleQuestionIds(t, { a: true, b: 20 })]).toEqual(["a", "b", "c", "d"]);
    // b keeps an old value but a is now "no": c must hide too.
    expect([...visibleQuestionIds(t, { a: false, b: 20 })]).toEqual(["a", "d"]);
    expect(visibleQuestionIds(t, { d: { options: ["x"] } }).has("e")).toBe(true);
  });

  it("joins several rules with all or any", () => {
    const rules: Rule[] = [
      { questionId: "a", op: "eq", value: true },
      { questionId: "d", op: "contains", value: "y" },
    ];
    const build = (match: Condition["match"]) => ({
      sections: [sec("s", [...t.sections[0].questions, q({ id: "f", type: "short_text", condition: { match, rules } })])],
    });
    const onlyA = { a: true, d: { options: ["x"] } };
    const both = { a: true, d: { options: ["y"] } };
    expect(visibleQuestionIds(build("all"), onlyA).has("f")).toBe(false);
    expect(visibleQuestionIds(build("all"), both).has("f")).toBe(true);
    expect(visibleQuestionIds(build("any"), onlyA).has("f")).toBe(true);
    expect(visibleQuestionIds(build("any"), { a: false }).has("f")).toBe(false);
  });

  it("skips a whole part when its condition doesn't match", () => {
    const parts = {
      sections: [
        sec("intro", [q({ id: "a", type: "yes_no" })]),
        sec("pagos", [q({ id: "p1", type: "short_text" }), q({ id: "p2", type: "yes_no" })], when("a", "eq", true)),
        sec("cierre", [q({ id: "z", type: "short_text" }), q({ id: "z2", type: "short_text", condition: when("p2", "eq", true) })]),
      ],
    };
    expect([...visibleQuestionIds(parts, { a: false, p2: true })]).toEqual(["a", "z"]);
    expect([...visibleSectionIds(parts, { a: false })]).toEqual(["intro", "cierre"]);
    expect([...visibleQuestionIds(parts, { a: true, p2: true })]).toEqual(["a", "p1", "p2", "z", "z2"]);
  });

  it("reads conditions saved with a single rule", () => {
    const legacy = { questionId: "a", op: "eq", value: true };
    expect(normalizeCondition(legacy)).toEqual(when("a", "eq", true));
    const old = { sections: [sec("s", [q({ id: "a", type: "yes_no" }), q({ id: "b", type: "short_text", condition: legacy as never })])] };
    expect(visibleQuestionIds(old, { a: true }).has("b")).toBe(true);
    const parsed = templateInputSchema.parse({ title: "x", sections: old.sections });
    expect(parsed.sections[0].questions[1].condition).toEqual(when("a", "eq", true));
  });

  it("only lets a part depend on earlier parts", () => {
    const bad = templateInputSchema.safeParse({
      title: "x",
      sections: [sec("s1", [q({ id: "a", type: "yes_no" })], when("a", "eq", true))],
    });
    expect(bad.success).toBe(false);
  });
});

describe("youtube links", () => {
  it("extracts ids", () => {
    expect(parseYoutubeId("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=1")).toBe("dQw4w9WgXcQ");
    expect(parseYoutubeId("https://youtu.be/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(parseYoutubeId("https://youtube.com/shorts/dQw4w9WgXcQ")).toBe("dQw4w9WgXcQ");
    expect(parseYoutubeId("https://evil.com/watch?v=dQw4w9WgXcQ")).toBeNull();
  });
});
