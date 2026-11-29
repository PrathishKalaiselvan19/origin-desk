"use client";

import type { HsChoice } from "@/lib/desk";
import { hsHeading, useLang } from "@/lib/i18n";

interface HsDecisionProps {
  hs: HsChoice;
  chosen: string | null;
  /** Who made the current choice, from the approvals log. */
  chosenBy: string | null;
  /** False for the read-only viewer: every decision button is disabled. */
  canDecide: boolean;
  onChoose: (code: string | null) => void;
}

export default function HsDecision({ hs, chosen, chosenBy, canDecide, onChoose }: HsDecisionProps) {
  const { t, lang } = useLang();
  const readOnlyId = "hs-readonly";
  const lockProps = canDecide ? {} : { disabled: true, "aria-describedby": readOnlyId };
  const totalDocs = hs.options.reduce((sum, option) => sum + option.docs.length, 0);
  // Suggested code first, so the primary button sits on the left.
  const ordered = [...hs.options].sort(
    (a, b) => Number(b.code === hs.suggested) - Number(a.code === hs.suggested),
  );

  return (
    <section className="card card--pad" id="hs" aria-labelledby="hs-title">
      <div className="hs-head">
        <h2 className="card-title card-title--flush" id="hs-title">
          {t.hsTitle}
        </h2>
        <span className="muted-sm">{t.hsChecked(hs.sourceCount)}</span>
      </div>

      <div className="hs-grid">
        {ordered.map((option) => {
          const isSuggested = option.code === hs.suggested;
          const isChosen = option.code === chosen;
          const heading = hsHeading(option.code, lang);
          return (
            <div
              key={option.code}
              className={["hs-option", isSuggested ? "hs-option--suggested" : "", isChosen ? "hs-option--chosen" : ""]
                .filter(Boolean)
                .join(" ")}
            >
              <span className="hs-top">
                <span className="hs-code">{option.code}</span>
                {isChosen ? (
                  <span className="hs-badge hs-badge--chosen">✓</span>
                ) : isSuggested ? (
                  <span className="hs-badge">{t.suggested}</span>
                ) : null}
              </span>
              {heading ? <span className="hs-heading">{heading}</span> : null}
              {isSuggested ? (
                <span className="hs-why">{t.suggestedWhy(option.docs.length, totalDocs)}</span>
              ) : null}
              <span className="hs-found">{t.foundIn}</span>
              <ul className="hs-docs">
                {option.docs.map((doc, index) => (
                  <li key={`${doc.file}-${index}`}>
                    <span className="hs-doctype">{doc.docType}</span> {doc.file}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </div>

      {!canDecide ? (
        <p className="readonly-note" id={readOnlyId}>
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <rect x="5" y="11" width="14" height="10" rx="1" />
            <path d="M8 11V7a4 4 0 0 1 8 0v4" />
          </svg>
          {t.readOnly}
        </p>
      ) : null}

      {chosen ? (
        <div className="hs-actions">
          <span className="hs-chosen">{t.chosen(chosen, chosenBy)}</span>
          <button type="button" className="btn btn--ghost" onClick={() => onChoose(null)} {...lockProps}>
            {t.undo}
          </button>
          <a className="link-sm" href={`#${hs.anchor}`}>
            {t.seeSources(hs.sourceCount)}
          </a>
        </div>
      ) : (
        <div className="hs-actions">
          {ordered.map((option, index) => (
            <button
              key={option.code}
              type="button"
              className={index === 0 && hs.suggested ? "btn btn--primary btn--lg" : "btn btn--ghost btn--lg"}
              onClick={() => onChoose(option.code)}
              {...lockProps}
            >
              {option.code === hs.suggested ? t.confirm(option.code) : t.use(option.code)}
            </button>
          ))}
          <span className="muted-sm">{t.disclaimer}</span>
          <a className="link-sm" href={`#${hs.anchor}`}>
            {t.seeSources(hs.sourceCount)}
          </a>
        </div>
      )}
    </section>
  );
}
