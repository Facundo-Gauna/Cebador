"use client";

import { useMemo, useState } from "react";
import { visibleQuestionIds, type AnswerValue, type TemplateInput } from "@/lib/questions";
import { AnswerInput } from "../../answers";
import { ContentView } from "../../content-view";
import { Markdown } from "../../markdown";
import { QuestionBlock } from "../../question-block";
import { Button } from "../../ui";

const MEDIA = "/api/admin/media";

/** How the client sees the questionnaire. Nothing is saved; files are not uploaded. */
export function Preview({ template }: { template: TemplateInput }) {
  const [answers, setAnswers] = useState<Record<string, AnswerValue>>({});
  const [step, setStep] = useState(-1);
  const visible = useMemo(() => visibleQuestionIds(template, answers), [template, answers]);
  const sections = template.sections
    .map((s) => ({ ...s, questions: s.questions.filter((q) => visible.has(q.id)) }))
    .filter((s, i) => s.questions.length > 0 || template.sections[i].questions.length === 0);
  const cur = Math.min(step, sections.length - 1);

  return (
    <div className="mx-auto max-w-md rounded-2xl border-8 border-neutral-800 bg-cream-50">
      <div className="h-[70dvh] overflow-y-auto p-4">
        {cur < 0 ? (
          <>
            <h2 className="text-xl font-semibold text-mate-800">{template.title}</h2>
            {template.description && <Markdown text={template.description} className="mt-2 text-gray-700" />}
            <h3 className="mt-4 mb-1 font-semibold">Antes de empezar</h3>
            <div className="rounded-lg border border-cream-200 bg-surface p-3 text-sm">
              {template.consentText ? <Markdown text={template.consentText} /> : <p className="text-red-700">Falta el aviso de consentimiento.</p>}
            </div>
          </>
        ) : (
          <>
            <p className="text-sm text-gray-500">
              Parte {cur + 1} de {sections.length}
            </p>
            <h2 className="text-lg font-semibold">{sections[cur].title}</h2>
            {sections[cur].description && <Markdown text={sections[cur].description} className="mb-2 text-gray-700" />}
            <ContentView content={sections[cur].content} mediaBase={MEDIA} />
            <div className="mt-3 space-y-3">
              {sections[cur].questions.map((q) => (
                <QuestionBlock key={q.id} question={q} mediaBase={MEDIA}>
                  <AnswerInput
                    question={q}
                    value={answers[q.id] ?? null}
                    onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))}
                    files={[]}
                    queue={[]}
                    onAddFile={() => alert("En la vista previa no se suben archivos.")}
                  />
                </QuestionBlock>
              ))}
            </div>
          </>
        )}
      </div>
      <div className="flex gap-2 border-t border-cream-200 bg-surface p-3">
        <Button variant="outline" className="flex-1" disabled={cur < 0} onClick={() => setStep(cur - 1)}>
          Anterior
        </Button>
        <Button className="flex-[2]" disabled={cur >= sections.length - 1} onClick={() => setStep(cur + 1)}>
          {cur < 0 ? "Empezar" : "Siguiente"}
        </Button>
      </div>
    </div>
  );
}
