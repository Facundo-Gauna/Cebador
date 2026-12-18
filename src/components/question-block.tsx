"use client";

import type { ReactNode } from "react";
import type { Question } from "@/lib/questions";
import { ContentView } from "./content-view";
import { Markdown } from "./markdown";
import { cn } from "./ui";

/** Prompt, help text and attached content of a question, around its input. */
export function QuestionBlock({
  question: q,
  mediaBase,
  error,
  children,
  number,
}: {
  question: Question;
  mediaBase: string;
  error?: string | null;
  children?: ReactNode;
  number?: number;
}) {
  const info = q.type === "info";
  return (
    <section
      id={`question-${q.id}`}
      aria-labelledby={`q-${q.id}-label`}
      className={cn(
        "scroll-mt-20 rounded-xl border bg-surface p-4 sm:p-5",
        error ? "border-red-300 ring-1 ring-red-300" : "border-cream-200",
        info && "bg-cream-50",
      )}
    >
      {q.prompt && (
        <h3 id={`q-${q.id}-label`} className={cn("mb-1 font-semibold text-gray-900", info ? "text-lg" : "text-base")}>
          {number !== undefined && !info && <span className="mr-1 text-mate-700">{number}.</span>}
          {q.prompt}
          {q.required && !info && (
            <span className="ml-1 text-red-700" aria-label="obligatoria">
              *
            </span>
          )}
          {!q.required && !info && (
            <span className="ml-2 rounded-full bg-cream-100 px-2 py-0.5 align-middle text-xs font-normal text-gray-600">
              Opcional
            </span>
          )}
        </h3>
      )}
      {q.help && <Markdown text={q.help} className="mb-2 text-sm text-gray-600" />}
      {q.content && <ContentView content={q.content} mediaBase={mediaBase} />}
      {children && <div className="mt-3">{children}</div>}
      {error && <p className="mt-2 text-sm font-medium text-red-700">{error}</p>}
    </section>
  );
}
