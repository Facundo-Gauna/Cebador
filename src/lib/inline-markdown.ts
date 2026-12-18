/** One piece of a line of light Markdown: plain text, **bold**, *italic* or [a link](https://…). */
export type InlineToken =
  | { kind: "text"; text: string }
  | { kind: "strong"; text: string }
  | { kind: "em"; text: string }
  | { kind: "link"; text: string; href: string };

const LINK_PREFIXES = ["https://", "http://", "mailto:"];

function emphasis(s: string, i: number, marker: string): string | null {
  const start = i + marker.length;
  const end = s.indexOf(marker, start);
  if (end <= start) return null;
  const text = s.slice(start, end);
  return text.includes("*") || text.includes("\n") ? null : text;
}

type Target = { mid: number; href: string | null; end: number; lastBracket: number };

/** The "](…)" part after position i. Many "[" in a row share it, so it is looked up once. */
function target(s: string, from: number, last: Target | null): Target {
  if (last && (last.mid < 0 || last.mid >= from)) return last;
  const mid = s.indexOf("](", from);
  if (mid < 0) return { mid, href: null, end: -1, lastBracket: -1 };
  const close = s.indexOf(")", mid + 2);
  const href = close < 0 ? "" : s.slice(mid + 2, close);
  const prefix = LINK_PREFIXES.find((p) => href.startsWith(p));
  const ok = prefix !== undefined && href.length > prefix.length && !/\s/.test(href);
  return { mid, href: ok ? href : null, end: close + 1, lastBracket: s.lastIndexOf("]", mid - 1) };
}

/**
 * Splits a line into tokens with a plain left-to-right scan instead of one big
 * regular expression, so the time it takes always grows in line with the text.
 */
export function inlineTokens(s: string): InlineToken[] {
  const out: InlineToken[] = [];
  let plain = "";
  const push = (t: InlineToken) => {
    if (plain) out.push({ kind: "text", text: plain });
    plain = "";
    out.push(t);
  };
  let next: Target | null = null;
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === "*" && s[i + 1] === "*") {
      const text = emphasis(s, i, "**");
      if (text !== null) {
        push({ kind: "strong", text });
        i += text.length + 4;
        continue;
      }
    }
    if (ch === "*") {
      const text = emphasis(s, i, "*");
      if (text !== null) {
        push({ kind: "em", text });
        i += text.length + 2;
        continue;
      }
    }
    if (ch === "[") {
      next = target(s, i + 1, next);
      // The link text runs to "](" and may not hold a "]" of its own.
      if (next.href !== null && next.mid > i + 1 && next.lastBracket <= i) {
        push({ kind: "link", text: s.slice(i + 1, next.mid), href: next.href });
        i = next.end;
        continue;
      }
    }
    plain += ch;
    i++;
  }
  if (plain) out.push({ kind: "text", text: plain });
  return out;
}
