"use client";

import { useEffect, useId, useRef, useState } from "react";

import { useLang } from "@/lib/i18n";

import "./EmailDraft.css";

/**
 * The drafted supplier request, shown in a modal with "Copy email".
 * Replaces the old mailto: link, which does nothing on machines with no mail
 * app set up. Uses the native <dialog>, so Esc, the backdrop and focus
 * containment come from the browser.
 */

export interface Draft {
  supplier: string;
  subject: string;
  body: string;
}

export default function EmailDraft({ draft, onClose }: { draft: Draft | null; onClose: () => void }) {
  const { t } = useLang();
  const ref = useRef<HTMLDialogElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const copyRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (draft && !dialog.open) {
      setState("idle");
      dialog.showModal();
      // showModal focuses the first field; start on the main action instead.
      copyRef.current?.focus();
    } else if (!draft && dialog.open) {
      dialog.close();
    }
  }, [draft]);

  const copy = async () => {
    if (!draft) return;
    const text = `${t.draft.subject}: ${draft.subject}\n\n${draft.body}`;
    try {
      await navigator.clipboard.writeText(text);
      setState("copied");
    } catch {
      // Clipboard API blocked (e.g. not a secure context): fall back to selecting the text.
      const area = bodyRef.current;
      area?.focus();
      area?.select();
      setState(document.execCommand?.("copy") ? "copied" : "failed");
    }
  };

  return (
    <dialog
      ref={ref}
      className="draft"
      aria-labelledby={titleId}
      onClose={onClose}
      onClick={(event) => {
        // A click on the backdrop lands on the <dialog> itself.
        if (event.target === event.currentTarget) onClose();
      }}
    >
      {draft ? (
        <div className="draft-card">
          <h2 className="draft-title" id={titleId}>
            {t.draft.title(draft.supplier)}
          </h2>
          <p className="draft-hint">{t.draft.hint}</p>

          <label className="draft-label">
            {t.draft.subject}
            <input className="draft-field" type="text" readOnly value={draft.subject} />
          </label>
          <label className="draft-label">
            {t.draft.message}
            <textarea ref={bodyRef} className="draft-field draft-body" readOnly rows={12} value={draft.body} />
          </label>

          <p className={state === "failed" ? "draft-status draft-status--failed" : "draft-status"} role="status">
            {state === "copied" ? t.draft.copied : state === "failed" ? t.draft.copyFailed : ""}
          </p>

          <div className="draft-actions">
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              {t.draft.close}
            </button>
            <button ref={copyRef} type="button" className="btn btn--primary" onClick={copy}>
              {state === "copied" ? `✓ ${t.draft.copied}` : t.draft.copy}
            </button>
          </div>
        </div>
      ) : null}
    </dialog>
  );
}
