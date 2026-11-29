"use client";

import { useRouter } from "next/navigation";

import QrCode from "@/components/QrCode";
import { useLang } from "@/lib/i18n";
import { initials, useSession } from "@/lib/session";

export type StepState = "done" | "current" | "todo";

export interface Step {
  label: string;
  sub?: string;
  state: StepState;
  href?: string;
}

interface SidebarProps {
  parts: { part: string; slug: string }[];
  part: string;
  description: string | null;
  steps: Step[];
  /** Replays the onboarding tips. */
  onShowTips: () => void;
}

function CheckIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" aria-hidden="true">
      <path d="M5 12l5 5 9-10" />
    </svg>
  );
}

function StepBody({ step, index }: { step: Step; index: number }) {
  return (
    <>
      <span className="step-dot" aria-hidden="true">
        {step.state === "done" ? <CheckIcon /> : index + 1}
      </span>
      <span className="step-text">
        <span className="step-label">{step.label}</span>
        {step.sub ? <span className="step-sub">{step.sub}</span> : null}
      </span>
    </>
  );
}

export default function Sidebar({ parts, part, description, steps, onShowTips }: SidebarProps) {
  const router = useRouter();
  const { t } = useLang();
  const { user, signOut } = useSession();
  const isApprover = user?.role === "approver";
  const slug = parts.find((entry) => entry.part === part)?.slug;
  const passportPath = slug ? `/passport/${slug}` : null;

  return (
    <aside className="side">
      <div className="brand">
        <span className="brand-mark" aria-hidden="true">
          OD.
        </span>
        <span className="brand-name">Origin Desk</span>
      </div>

      <label className="side-field">
        {t.product}
        <select
          className="side-select"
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
        {description ? <span className="side-desc">{description}</span> : null}
      </label>

      <ol className="steps">
        {steps.map((step, index) => (
          <li key={step.label} className={`step step--${step.state}`}>
            {step.href ? (
              <a className="step-link" href={step.href} aria-current={step.state === "current" ? "step" : undefined}>
                <StepBody step={step} index={index} />
              </a>
            ) : (
              <span className="step-link" aria-current={step.state === "current" ? "step" : undefined}>
                <StepBody step={step} index={index} />
              </span>
            )}
          </li>
        ))}
      </ol>

      {passportPath ? (
        <div className="side-passport">
          <a className="side-passport-link" href={passportPath} target="_blank" rel="noreferrer">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
              <rect x="3" y="3" width="7" height="7" />
              <rect x="14" y="3" width="7" height="7" />
              <rect x="3" y="14" width="7" height="7" />
              <path d="M14 14h3v3h-3zM20 14v7h-6" />
            </svg>
            <span className="side-passport-text">
              {t.passport}
              <span className="side-passport-sub">{t.scanPassport}</span>
            </span>
          </a>
          <QrCode path={passportPath} label={t.qrLabel} size={72} />
        </div>
      ) : null}

      <button type="button" className="side-tips" onClick={onShowTips}>
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6" />
          <path d="M12 17h.01" />
        </svg>
        {t.tips.replay}
      </button>

      {user ? (
        <div className="side-user">
          <span className={isApprover ? "avatar avatar--side" : "avatar avatar--side avatar--viewer"} aria-hidden="true">
            {initials(isApprover ? user.name : t.viewerName)}
          </span>
          <span className="side-user-text">
            <span className="side-user-name">{isApprover ? user.name : t.viewerName}</span>
            <span className="side-user-role">{isApprover ? t.roleApprover : t.roleViewer}</span>
          </span>
          <button type="button" className="side-signout" onClick={signOut}>
            {t.signOut}
          </button>
        </div>
      ) : null}
    </aside>
  );
}
