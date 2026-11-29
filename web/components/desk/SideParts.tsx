"use client";

import { useLang } from "@/lib/i18n";
import { initials, useSession } from "@/lib/session";

/** Sidebar pieces shared by the desk and the Admin page. */

export type NavId = "review" | "passports" | "admin";

/** Review / Passports / Admin. `slug` picks which part Review and Passports open. */
const LIVE_INGEST_URL = "http://localhost:8877";

export function SideNav({ current, slug }: { current: NavId; slug: string }) {
  const { t, lang } = useLang();
  const items: { id: NavId; href: string; label: string }[] = [
    { id: "review", href: `/${slug}`, label: t.nav.review },
    { id: "passports", href: `/passport/${slug}`, label: t.nav.passports },
    { id: "admin", href: "/admin", label: t.nav.admin },
  ];
  return (
    <nav className="side-nav" aria-label={t.nav.label}>
      {items.map((item) => (
        <a
          key={item.id}
          className="side-nav-link"
          href={item.href}
          aria-current={item.id === current ? "page" : undefined}
        >
          {item.label}
        </a>
      ))}
      {/* The teammate's Flask app (backend/app.py), run locally on port 8877. */}
      <a className="side-nav-link" href={LIVE_INGEST_URL} target="_blank" rel="noreferrer">
        {lang === "fr" ? "Ingestion en direct (IA)" : "Live ingest (AI)"}{" "}
        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden="true">
          <path d="M14 4h6v6M20 4l-9 9M18 14v6H4V6h6" />
        </svg>
        <span className="sr-only">{lang === "fr" ? "(s’ouvre dans un nouvel onglet)" : "(opens in a new tab)"}</span>
      </a>
    </nav>
  );
}

/** Avatar, name, role and Sign out. */
export function SideUser() {
  const { t } = useLang();
  const { user, signOut } = useSession();
  if (!user) return null;
  const isApprover = user.role === "approver";
  return (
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
  );
}
