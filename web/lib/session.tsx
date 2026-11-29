"use client";

import { createContext, useContext, useEffect, useState } from "react";

/**
 * Demo sign-in. There is no backend and no authentication: the visitor picks a
 * user, the choice is kept in localStorage, and the desk uses it to label
 * decisions and to make the viewer read-only.
 *
 * Only the desk (the part pages) asks for a sign-in — see SignInGate. Public
 * pages such as /passport never mount the gate.
 */

export type Role = "approver" | "viewer";

export interface DemoUser {
  id: "marcus" | "viewer";
  name: string;
  role: Role;
  /** From the issued certificate (APW-CUSMA-2026-01, certifier block). */
  title?: string;
}

export const DEMO_USERS: readonly DemoUser[] = [
  { id: "marcus", name: "Marcus Oyelaran", role: "approver", title: "Sales & Estimating Manager" },
  { id: "viewer", name: "Viewer", role: "viewer" },
];

type Status = "loading" | "signed-out" | "signed-in";

interface SessionState {
  status: Status;
  user: DemoUser | null;
  canApprove: boolean;
  signIn: (id: DemoUser["id"]) => void;
  signOut: () => void;
}

const STORAGE_KEY = "origin-desk:user";

const SessionContext = createContext<SessionState>({
  status: "loading",
  user: null,
  canApprove: false,
  signIn: () => {},
  signOut: () => {},
});

function readUser(): DemoUser | null {
  try {
    const id = window.localStorage.getItem(STORAGE_KEY);
    return DEMO_USERS.find((user) => user.id === id) ?? null;
  } catch {
    return null;
  }
}

export function SessionProvider({ children }: { children: React.ReactNode }) {
  // "loading" on the server and on the first client render, so hydration matches;
  // the stored choice is read right after.
  const [status, setStatus] = useState<Status>("loading");
  const [user, setUser] = useState<DemoUser | null>(null);

  useEffect(() => {
    const apply = () => {
      const stored = readUser();
      setUser(stored);
      setStatus(stored ? "signed-in" : "signed-out");
    };
    apply();
    // Signing in or out in another tab follows here too.
    const onStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY || event.key === null) apply();
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  const signIn = (id: DemoUser["id"]) => {
    const next = DEMO_USERS.find((candidate) => candidate.id === id) ?? null;
    if (!next) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, next.id);
    } catch {
      /* storage blocked: signed in for this visit only */
    }
    setUser(next);
    setStatus("signed-in");
  };

  const signOut = () => {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* nothing stored */
    }
    setUser(null);
    setStatus("signed-out");
  };

  return (
    <SessionContext.Provider
      value={{ status, user, canApprove: user?.role === "approver", signIn, signOut }}
    >
      {children}
    </SessionContext.Provider>
  );
}

export function useSession(): SessionState {
  return useContext(SessionContext);
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0]?.toUpperCase() ?? "")
    .join("");
}
