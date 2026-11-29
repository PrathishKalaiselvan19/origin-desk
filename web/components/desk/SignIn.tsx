"use client";

import { useLang } from "@/lib/i18n";
import { DEMO_USERS, initials, useSession } from "@/lib/session";

import LangToggle from "./LangToggle";

/** "Sign in to Origin Desk": pick a demo user. No password, no server. */
function SignInScreen() {
  const { t } = useLang();
  const { signIn } = useSession();

  return (
    <div className="signin">
      <div className="signin-lang">
        <LangToggle tone="dark" />
      </div>

      <main className="signin-card">
        <div className="brand brand--dark">
          <span className="brand-mark" aria-hidden="true">
            OD.
          </span>
          <span className="brand-name">Origin Desk</span>
        </div>

        <div className="signin-head">
          <h1 className="signin-title">{t.signInTitle}</h1>
          <p className="signin-body">{t.signInBody}</p>
        </div>

        <ul className="who-list">
          {DEMO_USERS.map((user) => {
            const isApprover = user.role === "approver";
            const name = isApprover ? user.name : t.viewerName;
            return (
              <li key={user.id}>
                <button type="button" className="who" onClick={() => signIn(user.id)}>
                  <span className={isApprover ? "avatar" : "avatar avatar--viewer"} aria-hidden="true">
                    {isApprover ? (
                      initials(user.name)
                    ) : (
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z" />
                        <circle cx="12" cy="12" r="3" />
                      </svg>
                    )}
                  </span>
                  <span className="who-text">
                    <span className="who-name">{name}</span>
                    <span className="who-role">
                      {isApprover ? t.roleApprover : t.roleViewer}
                      {user.title ? ` · ${user.title}` : ""}
                    </span>
                    <span className="who-desc">{isApprover ? t.approverDesc : t.viewerDesc}</span>
                  </span>
                  <svg className="who-arrow" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
                    <path d="M9 6l6 6-6 6" />
                  </svg>
                </button>
              </li>
            );
          })}
        </ul>

        <p className="signin-note">{t.demoNote}</p>
      </main>
    </div>
  );
}

/**
 * Shows the desk only once someone has signed in. Used by the part pages only;
 * public pages (e.g. /passport) do not mount it.
 */
export default function SignInGate({ children }: { children: React.ReactNode }) {
  const { status } = useSession();
  if (status === "loading") return <div className="gate-wait" aria-busy="true" />;
  if (status === "signed-out") return <SignInScreen />;
  return <>{children}</>;
}
