"use client";

import { useState } from "react";

import type { FieldTask, HsChoice, SupplierTask } from "@/lib/desk";
import { missingItems, useLang } from "@/lib/i18n";

import EmailDraft, { type Draft } from "./EmailDraft";

interface TodoListProps {
  part: string;
  supplierTasks: SupplierTask[];
  fieldTasks: FieldTask[];
  hs: HsChoice | null;
  hsChosen: string | null;
  hsChosenBy: string | null;
  /** Phone hooks: open the evidence full-screen instead of following the link. */
  onReviewHs?: (event: React.MouseEvent) => void;
  onReviewField?: (task: FieldTask) => (event: React.MouseEvent) => void;
}

export default function TodoList({
  part,
  supplierTasks,
  fieldTasks,
  hs,
  hsChosen,
  hsChosenBy,
  onReviewHs,
  onReviewField,
}: TodoListProps) {
  const { t, lang } = useLang();
  const [draft, setDraft] = useState<Draft | null>(null);
  const open = supplierTasks.length + fieldTasks.length + (hs && !hsChosen ? 1 : 0);
  let first = true;
  const lead = () => {
    const isFirst = first;
    first = false;
    return isFirst ? " todo-item--lead" : "";
  };

  return (
    <section className="card" id="todo" aria-labelledby="todo-title">
      <h2 className="card-title" id="todo-title">
        {t.todoTitle(open)}
      </h2>

      {open === 0 && !hs ? <p className="todo-empty">{t.allDone}</p> : null}

      <ul className="todo">
        {supplierTasks.map((task) => {
          const names = task.inputs.map((input) => input.description).join(" · ");
          const items = missingItems(task.inputs.flatMap((input) => input.missing), lang);
          const lines = task.inputs
            .map((input) => `- ${input.key} — ${input.description}: ${missingItems(input.missing, lang)}`)
            .join("\n");
          return (
            <li key={task.supplier} className={`todo-item${lead()}`}>
              <span className="todo-text">
                <span className="todo-title">{t.supplierTitle(task.supplier)}</span>
                <span className="todo-detail">{t.supplierDetail(names, items)}</span>
              </span>
              <button
                type="button"
                className="btn btn--primary"
                aria-haspopup="dialog"
                onClick={() =>
                  setDraft({
                    supplier: task.supplier,
                    subject: t.email.subject(part),
                    body: t.email.body(task.supplier, part, lines),
                  })
                }
              >
                {t.draftEmail}
              </button>
            </li>
          );
        })}

        {hs ? (
          <li id="todo-hs" className={`todo-item${hsChosen ? " todo-item--done" : lead()}`}>
            <span className="todo-text">
              <span className="todo-title">{t.hsTaskTitle}</span>
              <span className="todo-detail">
                {hsChosen
                  ? t.hsTaskDone(hsChosen, hsChosenBy)
                  : t.hsTaskDetail(hs.options.map((option) => option.code).join(", "))}
              </span>
            </span>
            {hsChosen ? (
              <span className="done-tag">{t.done}</span>
            ) : (
              <a className="btn btn--ghost" href="#hs" onClick={onReviewHs}>
                {t.review}
              </a>
            )}
          </li>
        ) : null}

        {fieldTasks.map((task) => {
          const copy = t.fieldTask[task.fieldId];
          return (
            <li key={task.anchor} className={`todo-item${lead()}`}>
              <span className="todo-text">
                <span className="todo-title">{copy ? copy.title : t.fieldTaskFallback(task.label)}</span>
                <span className="todo-detail">{copy && task.value ? copy.detail(task.value) : task.note}</span>
              </span>
              <a className="btn btn--ghost" href={`#${task.anchor}`} onClick={onReviewField?.(task)}>
                {t.review}
              </a>
            </li>
          );
        })}
      </ul>

      <EmailDraft draft={draft} onClose={() => setDraft(null)} />
    </section>
  );
}
