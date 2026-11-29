"use client";

import { useLang } from "@/lib/i18n";
import { initials, useSession } from "@/lib/session";

/** Sidebar pieces shared by the desk and the Admin page. */

export type NavId = "review" | "passports" | "admin";

/** Review / Passports / Admin. `slug` picks which part Review and Passports open. */
export function SideNav({ current, slug }: { current: NavId; slug: string }) {
  const { t } = useLang();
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
