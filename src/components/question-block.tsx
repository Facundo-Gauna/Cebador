"use client";

import { createContext, useContext, type ReactNode } from "react";
import type { Question } from "@/lib/questions";
import { ContentView } from "./content-view";
import { Markdown } from "./markdown";
import { cn } from "./ui";

type A11y = { "aria-labelledby"?: string; "aria-describedby"?: string; "aria-invalid"?: true };
const A11yContext = createContext<A11y>({});

/**
 * Props that tie an answer's input to its question: screen readers then read
 * the prompt, the help text and the error when the input gets focus.
 */
export function useQuestionA11y(): A11y {
  return useContext(A11yContext);
}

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
  const described = [q.help ? `q-${q.id}-help` : "", error ? `q-${q.id}-error` : ""].filter(Boolean).join(" ");
  const a11y: A11y = {
    "aria-labelledby": q.prompt ? `q-${q.id}-label` : undefined,
    "aria-describedby": described || undefined,
    "aria-invalid": error ? true : undefined,
  };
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
      {q.help && (
        <div id={`q-${q.id}-help`}>
          <Markdown text={q.help} className="mb-2 text-sm text-gray-600" />
        </div>
      )}
      {q.content && <ContentView content={q.content} mediaBase={mediaBase} />}
      {children && (
        <div className="mt-3">
          <A11yContext.Provider value={a11y}>{children}</A11yContext.Provider>
        </div>
      )}
      {error && (
        <p id={`q-${q.id}-error`} className="mt-2 text-sm font-medium text-red-700">
          {error}
        </p>
      )}
    </section>
  );
}
