"use client";

import { useEffect, useId, useRef, useState } from "react";

import SourceDetail from "@/components/SourceDetail";
import type { FieldTask } from "@/lib/desk";
import { missingItems, useLang } from "@/lib/i18n";
import type { PassportMaterial, PassportModel } from "@/lib/passport";

/**
 * Full-screen evidence on phones (under 700px). Opened from a to-do "Review"
 * or an input row instead of jumping down the long page. The HS sheet follows
 * the "Mobile — Evidence sheet" design: one tab per answer, the source page,
 * Accept / Reject.
 */

export type Sheet =
  | { kind: "hs" }
  | { kind: "field"; task: FieldTask }
  | { kind: "input"; material: PassportMaterial; anchor: string };

interface EvidenceSheetProps {
  sheet: Sheet;
  evidence: PassportModel;
  canDecide: boolean;
  hsChosen: string | null;
  hsChosenBy: string | null;
  onAccept: (code: string) => void;
  onUndo: () => void;
  onReject: (code: string) => void;
  onClose: () => void;
  /** Close the sheet and show this anchor in the full field list. */
  onOpenInList: (anchor: string) => void;
  hsAnchor: string | null;
}

export default function EvidenceSheet(props: EvidenceSheetProps) {
  const { sheet, evidence, canDecide, hsChosen, hsChosenBy, onAccept, onUndo, onReject, onClose, onOpenInList, hsAnchor } =
    props;
  const { t, lang } = useLang();
  const titleId = useId();
  const backRef = useRef<HTMLButtonElement>(null);

  // Default tab: the chosen code, else the one most documents use.
  const ranked = [...evidence.hsOptions].sort((a, b) => b.sources.length - a.sources.length);
  const [tab, setTab] = useState<string | null>(hsChosen ?? ranked[0]?.code ?? null);

  // Modal behaviour: lock page scroll, focus the back button, Esc closes, focus returns.
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    backRef.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = overflow;
      window.removeEventListener("keydown", onKey);
      opener?.focus?.({ preventScroll: true });
    };
  }, [onClose]);

  let title: string;
  let chip: { text: string; tone: "bad" | "warn" | "ok" } | null = null;
  let note: string | null = null;
  let noteTitle = t.pp.whyVerifying;
  let body: React.ReactNode;
  let footer: React.ReactNode;

  if (sheet.kind === "hs") {
    title = t.stepHs;
    chip = hsChosen ? { text: t.confirmedCode(hsChosen), tone: "ok" } : { text: t.mobile.conflict, tone: "bad" };
    const active = evidence.hsOptions.find((option) => option.code === tab) ?? ranked[0];
    const lock = canDecide ? {} : { disabled: true, "aria-describedby": "sheet-readonly" };
    body = (
      <>
        <div className="esheet-tabs" role="tablist" aria-label={t.mobile.answers}>
          {evidence.hsOptions.map((option) => (
            <button
              key={option.code}
              type="button"
              role="tab"
              id={`tab-${option.code}`}
              aria-selected={option.code === active?.code}
              aria-controls="sheet-tabpanel"
              className="esheet-tab"
              onClick={() => setTab(option.code)}
            >
              {option.code} · {option.sources.length}
            </button>
          ))}
        </div>
        <div className="esheet-card" role="tabpanel" id="sheet-tabpanel" aria-labelledby={active ? `tab-${active.code}` : undefined}>
          <SourceDetail sources={active?.sources ?? []} />
        </div>
      </>
    );
    footer = (
      <>
        {!canDecide ? (
          <p className="readonly-note" id="sheet-readonly">
            {t.readOnly}
          </p>
        ) : null}
        {hsChosen ? (
          <>
            <p className="esheet-status">{t.chosen(hsChosen, hsChosenBy)}</p>
            <button type="button" className="esheet-secondary" onClick={onUndo} {...lock}>
              {t.undo}
            </button>
          </>
        ) : active ? (
          <>
            <button type="button" className="esheet-primary" onClick={() => onAccept(active.code)} {...lock}>
              {t.mobile.accept(active.code)}
            </button>
            <button type="button" className="esheet-reject" onClick={() => onReject(active.code)} {...lock}>
              {t.mobile.reject}
            </button>
          </>
        ) : null}
        {hsAnchor ? (
          <button type="button" className="esheet-link" onClick={() => onOpenInList(hsAnchor)}>
            {t.mobile.openInList}
          </button>
        ) : null}
      </>
    );
  } else if (sheet.kind === "field") {
    const copy = t.fieldTask[sheet.task.fieldId];
    title = copy ? copy.title : t.fieldTaskFallback(sheet.task.label);
    chip =
      sheet.task.status === "conflicting"
        ? { text: t.mobile.conflict, tone: "bad" }
        : { text: t.mobile.inferred, tone: "warn" };
    note = sheet.task.note;
    noteTitle = chip.text;
    body = <SourceDetail sources={sheet.task.sources} />;
    footer = (
      <button type="button" className="esheet-link" onClick={() => onOpenInList(sheet.task.anchor)}>
        {t.mobile.openInList}
      </button>
    );
  } else {
    const m = sheet.material;
    title = m.name;
    chip = m.proven ? { text: t.proof.proven, tone: "ok" } : { text: t.pp.beingVerified, tone: "bad" };
    note = m.proven ? null : (m.originNote ?? t.pp.missingProof(missingItems(m.missing, lang)));
    body = <SourceDetail sources={m.sources} />;
    footer = (
      <button type="button" className="esheet-link" onClick={() => onOpenInList(sheet.anchor)}>
        {t.mobile.openInList}
      </button>
    );
  }

  return (
    <div className="esheet" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <header className="esheet-head">
        <button ref={backRef} type="button" className="esheet-back" aria-label={t.mobile.back} onClick={onClose}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
            <path d="M15 18l-6-6 6-6" />
          </svg>
        </button>
        <h2 className="esheet-title" id={titleId}>
          {title}
        </h2>
        {chip ? <span className={`esheet-chip esheet-chip--${chip.tone}`}>{chip.text}</span> : null}
      </header>
      <div className="esheet-body">
        {note ? (
          <p className="pp-note">
            <span className="pp-note-title">{noteTitle}</span>
            {note}
          </p>
        ) : null}
        {body}
      </div>
      <footer className="esheet-foot">{footer}</footer>
    </div>
  );
}
