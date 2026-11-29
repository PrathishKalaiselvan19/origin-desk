"use client";

import { useRouter } from "next/navigation";

import { useLang } from "@/lib/i18n";
import { useSession } from "@/lib/session";

import type { Step } from "./Sidebar";

/**
 * Phone-only chrome (under 700px), following the "Mobile — Needs a decision"
 * design: a violet bar with the part switcher and the step dots up top, and the
 * signed-in user, tips and passport link at the bottom. The sidebar is hidden
 * at that width; these are hidden above it.
 */

export function MobileBar({
  parts,
  part,
  steps,
}: {
  parts: { part: string; slug: string }[];
  part: string;
  steps: Step[];
}) {
  const router = useRouter();
  const { t } = useLang();

  return (
    <header className="mbar">
      <div className="mbar-top">
        <span className="brand-mark brand-mark--sm" aria-hidden="true">
          OD.
        </span>
        <span className="mbar-name">Origin Desk</span>
        <select
          className="mbar-part"
          aria-label={t.product}
          value={part}
          onChange={(event) => {
            const next = parts.find((entry) => entry.part === event.target.value);
            if (next) router.push(`/${next.slug}`);
          }}
        >
          {parts.map((entry) => (
            <option key={entry.part} value={entry.part}>
              {entry.part}
            </option>
          ))}
        </select>
      </div>
      <ol className="mbar-steps">
        {steps.map((step, index) => (
          <li
            key={step.label}
            className={`mstep mstep--${step.state}`}
            aria-current={step.state === "current" ? "step" : undefined}
          >
            <span className="mstep-dot" aria-hidden="true">
              {step.state === "done" ? (
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3">
                  <path d="M5 12l5 5 9-10" />
                </svg>
              ) : (
                index + 1
              )}
            </span>
            <span className="sr-only">
              {step.label}
              {step.sub ? ` · ${step.sub}` : ""}
            </span>
          </li>
        ))}
      </ol>
    </header>
  );
}

export function MobileFooter({ slug, onShowTips }: { slug: string; onShowTips: () => void }) {
  const { t } = useLang();
  const { user, signOut } = useSession();
  const isApprover = user?.role === "approver";

  return (
    <footer className="mfoot">
      {user ? (
        <span className="mfoot-user">
          {t.admin.signedInAs} <b>{isApprover ? user.name : t.viewerName}</b> ·{" "}
          {isApprover ? t.roleApprover : t.roleViewer}
        </span>
      ) : null}
      <span className="mfoot-links">
        <a href={`/passport/${slug}`}>{t.mobile.passport}</a>
        <a href="/admin">{t.nav.admin}</a>
        <button type="button" onClick={onShowTips}>
          {t.tips.replay}
        </button>
        <button type="button" onClick={signOut}>
          {t.signOut}
        </button>
      </span>
    </footer>
  );
}
