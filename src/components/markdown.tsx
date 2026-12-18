import { Fragment, type ReactNode } from "react";
import { inlineTokens } from "@/lib/inline-markdown";

/**
 * Tiny, safe renderer for the basic formatting admins can use:
 * **bold**, *italic*, [links](https://...), lists with "- " or "1. ",
 * and paragraphs. No HTML is ever injected.
 */
export function Markdown({ text, className }: { text: string; className?: string }) {
  if (!text.trim()) return null;
  const blocks: ReactNode[] = [];
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  let i = 0;
  let key = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) {
      i++;
      continue;
    }
    const ul = /^\s*[-*•]\s+/;
    const ol = /^\s*\d+[.)]\s+/;
    if (ul.test(line) || ol.test(line)) {
      const ordered = ol.test(line);
      const re = ordered ? ol : ul;
      const items: string[] = [];
      while (i < lines.length && re.test(lines[i])) items.push(lines[i++].replace(re, ""));
      const List = ordered ? "ol" : "ul";
      blocks.push(
        <List key={key++}>
          {items.map((it, j) => (
            <li key={j}>{inline(it)}</li>
          ))}
        </List>,
      );
      continue;
    }
    const para: string[] = [];
    while (i < lines.length && lines[i].trim() && !ul.test(lines[i]) && !ol.test(lines[i])) para.push(lines[i++]);
    blocks.push(
      <p key={key++}>
        {para.map((p, j) => (
          <Fragment key={j}>
            {j > 0 && <br />}
            {inline(p)}
          </Fragment>
        ))}
      </p>,
    );
  }
  return <div className={`prose-lite ${className ?? ""}`}>{blocks}</div>;
}

function inline(s: string): ReactNode[] {
  return inlineTokens(s).map((t, k) => {
    if (t.kind === "strong") return <strong key={k}>{t.text}</strong>;
    if (t.kind === "em") return <em key={k}>{t.text}</em>;
    if (t.kind === "link")
      return (
        <a key={k} href={t.href} target="_blank" rel="noopener noreferrer nofollow">
          {t.text}
        </a>
      );
    return t.text;
  });
}
