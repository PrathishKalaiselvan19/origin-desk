"use client";

import { useCallback, useEffect, useState } from "react";

import { chosenBy, useApprovals, useHsChoice } from "@/lib/approvals";
import type { DeskModel, FieldTask } from "@/lib/desk";
import { useLang } from "@/lib/i18n";
import type { PassportModel } from "@/lib/passport";
import { useSession } from "@/lib/session";

import ApprovalsLog from "./ApprovalsLog";
import DropZone from "./DropZone";
import EvidenceSheet, { type Sheet } from "./EvidenceSheet";
import HsDecision from "./HsDecision";
import InputsTable from "./InputsTable";
import LangToggle from "./LangToggle";
import { MobileBar, MobileFooter } from "./MobileParts";
import Onboarding, { type TipId, tipsSeen } from "./Onboarding";
import Sidebar, { type Step } from "./Sidebar";
import TodoList from "./TodoList";

interface DeskShellProps {
  model: DeskModel;
  parts: { part: string; slug: string }[];
  fileCount: number | null;
  /** Sources per HS option and per input, for the phone evidence sheets. */
  evidence: PassportModel;
  /** The full field-by-field evidence list, rendered on the server. */
  children: React.ReactNode;
  /** Optional card shown right after the to-do list (e.g. discrepancies). */
  belowTodo?: React.ReactNode;
}

/** Phones (under 700px) open evidence full-screen instead of jumping down the page. */
const PHONE = "(max-width: 699px)";
const isPhone = () => window.matchMedia(PHONE).matches;

export default function DeskShell({ model, parts, fileCount, evidence, children, belowTodo }: DeskShellProps) {
  const { t } = useLang();
  const { user, canApprove } = useSession();
  const { entries, record } = useApprovals(model.part);
  const [hsChosen, setHsChosen] = useHsChoice(
    model.part,
    model.hs?.options.map((option) => option.code) ?? [],
  );

  const hsChosenBy = chosenBy(entries, hsChosen)?.name ?? null;

  // Onboarding: the desk only renders once someone is signed in, so this runs
  // right after sign-in. Shown once per browser; the sidebar link replays it.
  const tipSteps: TipId[] = model.hs ? ["verdict", "todo", "hs"] : ["verdict", "todo"];
  const [tipStep, setTipStep] = useState<number | null>(null);
  useEffect(() => {
    if (tipsSeen()) return;
    // Let fonts and layout settle so the first bubble lands on its target.
    const timer = window.setTimeout(() => setTipStep(0), 400);
    return () => window.clearTimeout(timer);
  }, []);

  const chooseHs = (code: string | null) => {
    // Read-only users cannot decide, even if a disabled button were bypassed.
    if (!canApprove || !user) return;
    if (code) record(user, "hs_set", code);
    else if (hsChosen) record(user, "hs_cleared", hsChosen);
    setHsChosen(code);
  };

  const rejectHs = (code: string) => {
    if (!canApprove || !user) return;
    record(user, "hs_ruling", code);
  };

  // Phone evidence: one full-screen sheet at a time, or the full field list.
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [allOpen, setAllOpen] = useState(false);
  const closeSheet = useCallback(() => setSheet(null), []);

  /** Link handler: on phones, open the sheet instead of following the anchor. */
  const onPhone = (next: Sheet) => (event: React.MouseEvent) => {
    if (!isPhone()) return;
    event.preventDefault();
    setSheet(next);
  };

  const openInList = (anchor: string) => {
    setSheet(null);
    setAllOpen(true);
    // After the list is visible, let the existing hash handling open and scroll to the row.
    window.setTimeout(() => {
      if (window.location.hash === `#${anchor}`) window.location.hash = "";
      window.location.hash = anchor;
    }, 60);
  };

  useEffect(() => {
    if (!allOpen) return;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setAllOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
    };
  }, [allOpen]);

  const slug = parts.find((entry) => entry.part === model.part)?.slug ?? model.part.toLowerCase();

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
      <MobileBar parts={parts} part={model.part} steps={steps} />
      <Sidebar
        parts={parts}
        part={model.part}
        description={model.description}
        steps={steps}
        onShowTips={() => setTipStep(0)}
      />
      <Onboarding part={model.part} steps={tipSteps} step={tipStep} onStep={setTipStep} />

      <main className="desk-main">
        <header className="desk-head">
          <h1 className="desk-title">{t.question(model.part)}</h1>
          <LangToggle />
        </header>

        <DropZone fileCount={fileCount} generatedAt={model.generatedAt} />

        <section className="answer" aria-label={t.answerLabel}>
          <div className="card card--pad stat" id="verdict">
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
          onReviewHs={onPhone({ kind: "hs" })}
          onReviewField={(task: FieldTask) => onPhone({ kind: "field", task })}
        />

        {belowTodo}

        <InputsTable
          part={model.part}
          inputs={model.inputs}
          onOpenInput={(key, anchor) => {
            const material = evidence.materials.find((entry) => entry.key === key);
            return material ? onPhone({ kind: "input", material, anchor }) : undefined;
          }}
        />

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

        <button type="button" className="mobile-all" onClick={() => setAllOpen(true)}>
          {t.mobile.allFields(model.summary.total)}
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
            <path d="M9 6l6 6-6 6" />
          </svg>
        </button>

        <section
          className={allOpen ? "evidence evidence--open" : "evidence"}
          id="evidence"
          aria-labelledby="evidence-title"
          {...(allOpen ? { role: "dialog", "aria-modal": true } : {})}
        >
          {allOpen ? (
            <div className="evidence-bar">
              <button type="button" className="esheet-back" aria-label={t.mobile.close} onClick={() => setAllOpen(false)}>
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                  <path d="M15 18l-6-6 6-6" />
                </svg>
              </button>
              <span className="esheet-title">{t.mobile.allFields(model.summary.total)}</span>
            </div>
          ) : null}
          <div className="evidence-head">
            <h2 className="evidence-title" id="evidence-title">
              {t.evidenceTitle(model.summary.total)}
            </h2>
            <p className="evidence-desc">{t.evidenceDesc}</p>
            {t.evidenceNote ? <p className="evidence-note">{t.evidenceNote}</p> : null}
          </div>
          {children}
        </section>

        <MobileFooter slug={slug} onShowTips={() => setTipStep(0)} />
      </main>

      {sheet ? (
        <EvidenceSheet
          sheet={sheet}
          evidence={evidence}
          canDecide={canApprove}
          hsChosen={hsChosen}
          hsChosenBy={hsChosenBy}
          onAccept={(code) => chooseHs(code)}
          onUndo={() => chooseHs(null)}
          onReject={rejectHs}
          onClose={closeSheet}
          onOpenInList={openInList}
          hsAnchor={model.hs?.anchor ?? null}
        />
      ) : null}
    </div>
  );
}
