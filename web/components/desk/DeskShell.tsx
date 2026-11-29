"use client";

import { useEffect, useState } from "react";

import { useApprovals } from "@/lib/approvals";
import type { DeskModel } from "@/lib/desk";
import { useLang } from "@/lib/i18n";
import { useSession } from "@/lib/session";

import ApprovalsLog from "./ApprovalsLog";
import DropZone from "./DropZone";
import HsDecision from "./HsDecision";
import InputsTable from "./InputsTable";
import LangToggle from "./LangToggle";
import Sidebar, { type Step } from "./Sidebar";
import TodoList from "./TodoList";

interface DeskShellProps {
  model: DeskModel;
  parts: { part: string; slug: string }[];
  fileCount: number | null;
  /** The full field-by-field evidence list, rendered on the server. */
  children: React.ReactNode;
}

/** The officer's HS pick, kept per part in this browser only. */
function useHsChoice(part: string, valid: readonly string[]) {
  const key = `origin-desk:hs:${part}`;
  const [chosen, setChosen] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(key);
      setChosen(saved && valid.includes(saved) ? saved : null);
    } catch {
      setChosen(null);
    }
    // `valid` is derived from static data for this part.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  const choose = (code: string | null) => {
    setChosen(code);
    try {
      if (code) window.localStorage.setItem(key, code);
      else window.localStorage.removeItem(key);
    } catch {
      /* kept for this visit only */
    }
  };

  return [chosen, choose] as const;
}

export default function DeskShell({ model, parts, fileCount, children }: DeskShellProps) {
  const { t } = useLang();
  const { user, canApprove } = useSession();
  const { entries, record } = useApprovals(model.part);
  const [hsChosen, setHsChosen] = useHsChoice(
    model.part,
    model.hs?.options.map((option) => option.code) ?? [],
  );

  // Who made the standing HS choice: the latest HS entry, if it set this code.
  const lastHs = [...entries].reverse().find((entry) => entry.action === "hs_set" || entry.action === "hs_cleared");
  const hsChosenBy = lastHs && lastHs.action === "hs_set" && lastHs.code === hsChosen ? lastHs.name : null;

  const chooseHs = (code: string | null) => {
    // Read-only users cannot decide, even if a disabled button were bypassed.
    if (!canApprove || !user) return;
    if (code) record(user, "hs_set", code);
    else if (hsChosen) record(user, "hs_cleared", hsChosen);
    setHsChosen(code);
  };

  const total = model.inputs.length;
  const proven = model.inputs.filter((input) => input.proof === "proven").length;
  const needProof = total - proven;
  const hsOpen = model.hs !== null && hsChosen === null;
  const openTasks = model.supplierTasks.length + model.fieldTasks.length + (hsOpen ? 1 : 0);

  const steps: Step[] = [
    { label: fileCount !== null ? t.stepDocs(fileCount) : t.stepDocs(0), state: "done" },
    {
      label: t.stepInputs,
      sub: needProof > 0 ? t.needProof(needProof) : t.allProven,
      state: needProof > 0 ? "todo" : "done",
      href: "#inputs",
    },
    {
      label: t.stepHs,
      sub: !model.hs
        ? t.noConflict
        : hsChosen
          ? t.confirmedCode(hsChosen)
          : model.hs.suggested
            ? t.oneSuggestion
            : t.codesFound(model.hs.options.length),
      state: hsOpen ? "todo" : "done",
      href: model.hs ? "#hs" : undefined,
    },
    { label: t.stepSign, state: "todo" },
  ];
  const current = steps.findIndex((step) => step.state !== "done");
  if (current !== -1) steps[current] = { ...steps[current], state: "current" };

  const share = (count: number) => (total > 0 ? `${(count / total) * 100}%` : "0%");

  return (
    <div className="desk">
      <Sidebar parts={parts} part={model.part} description={model.description} steps={steps} />

      <main className="desk-main">
        <header className="desk-head">
          <h1 className="desk-title">{t.question(model.part)}</h1>
          <LangToggle />
        </header>

        <DropZone fileCount={fileCount} generatedAt={model.generatedAt} />

        <section className="answer" aria-label={t.answerLabel}>
          <div className="card card--pad stat">
            <span className="stat-label">{t.answerLabel}</span>
            <span className={openTasks > 0 ? "verdict verdict--no" : "verdict verdict--yes"}>
              {openTasks > 0 ? t.notYet : t.ready}
            </span>
            <span className="stat-caption">{openTasks > 0 ? t.fixN(openTasks) : t.readyText}</span>
          </div>

          <div className="card card--pad stat">
            <span className="stat-label">{t.inputsCard}</span>
            <span className="stat-number">
              {proven}
              <span className="stat-of"> / {total}</span>
            </span>
            <div className="bar" aria-hidden="true">
              <span className="bar-seg bar-seg--ok" style={{ width: share(proven) }} />
              <span className="bar-seg bar-seg--gap" style={{ width: share(needProof) }} />
            </div>
            <span className="stat-caption">{t.inputsCaption}</span>
          </div>

          <div className="card card--pad stat">
            <span className="stat-label">{t.fieldsCard}</span>
            <span className="stat-number">
              {model.summary.confirmed}
              <span className="stat-of"> / {model.summary.total}</span>
            </span>
            <span className="stat-caption">{t.fieldsCaption}</span>
          </div>
        </section>

        <TodoList
          part={model.part}
          supplierTasks={model.supplierTasks}
          fieldTasks={model.fieldTasks}
          hs={model.hs}
          hsChosen={hsChosen}
          hsChosenBy={hsChosenBy}
        />

        <InputsTable part={model.part} inputs={model.inputs} />

        {model.hs ? (
          <HsDecision
            hs={model.hs}
            chosen={hsChosen}
            chosenBy={hsChosenBy}
            canDecide={canApprove}
            onChoose={chooseHs}
          />
        ) : null}

        <ApprovalsLog entries={entries} />

        <section className="evidence" id="evidence" aria-labelledby="evidence-title">
          <div className="evidence-head">
            <h2 className="evidence-title" id="evidence-title">
              {t.evidenceTitle(model.summary.total)}
            </h2>
            <p className="evidence-desc">{t.evidenceDesc}</p>
            {t.evidenceNote ? <p className="evidence-note">{t.evidenceNote}</p> : null}
          </div>
          {children}
        </section>
      </main>
    </div>
  );
}
