import { describe, expect, it } from "vitest";
import { inlineTokens, type InlineToken } from "@/lib/inline-markdown";

// The regular expression this scanner replaced, kept here to prove both read text the same way.
function oldTokens(s: string): InlineToken[] {
  const out: InlineToken[] = [];
  const re = /\*\*([^*\n]+)\*\*|\*([^*\n]+)\*|\[([^\]]+)\]\((https?:\/\/[^\s)]+|mailto:[^\s)]+)\)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m.index > last) out.push({ kind: "text", text: s.slice(last, m.index) });
    if (m[1] !== undefined) out.push({ kind: "strong", text: m[1] });
    else if (m[2] !== undefined) out.push({ kind: "em", text: m[2] });
    else out.push({ kind: "link", text: m[3], href: m[4] });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ kind: "text", text: s.slice(last) });
  return out;
}

describe("inline Markdown", () => {
  it("reads bold, italic and links", () => {
    expect(inlineTokens("Hola **mundo**, *che* y [Cebador](https://example.com)!")).toEqual([
      { kind: "text", text: "Hola " },
      { kind: "strong", text: "mundo" },
      { kind: "text", text: ", " },
      { kind: "em", text: "che" },
      { kind: "text", text: " y " },
      { kind: "link", text: "Cebador", href: "https://example.com" },
      { kind: "text", text: "!" },
    ]);
  });

  it("leaves unsafe or broken links as text", () => {
    expect(inlineTokens("[x](javascript:alert(1))")).toEqual([{ kind: "text", text: "[x](javascript:alert(1))" }]);
    expect(inlineTokens("[x](https://a b)")).toEqual([{ kind: "text", text: "[x](https://a b)" }]);
    expect(inlineTokens("** sin cierre")).toEqual([{ kind: "text", text: "** sin cierre" }]);
  });

  it("matches the old regular expression on many random lines", () => {
    const parts = ["*", "**", "[", "]", "(", ")", "](", "https://", "mailto:", "a", "b c", "\n", " ", "x)", "[[", "]]"];
    let seed = 7;
    const rand = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
    for (let n = 0; n < 20000; n++) {
      let s = "";
      const len = 1 + Math.floor(rand() * 12);
      for (let j = 0; j < len; j++) s += parts[Math.floor(rand() * parts.length)];
      expect(inlineTokens(s), JSON.stringify(s)).toEqual(oldTokens(s));
    }
  });

  it("stays fast on long hostile input", () => {
    const s = "*".repeat(20000) + "[".repeat(20000) + "](https://" + "a".repeat(20000);
    const t = performance.now();
    inlineTokens(s);
    expect(performance.now() - t).toBeLessThan(200);
  });
});
