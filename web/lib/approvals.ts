"use client";

import { useEffect, useState } from "react";

import type { DemoUser, Role } from "./session";

/**
 * A browser-local record of who decided what, per part. Entries are append-only:
 * undoing a decision adds an entry rather than deleting the earlier one.
 */

/** hs_ruling: the approver rejected a code and asked for a customs ruling instead. */
export type ApprovalAction = "hs_set" | "hs_cleared" | "hs_ruling";

const ACTIONS: readonly ApprovalAction[] = ["hs_set", "hs_cleared", "hs_ruling"];

export interface ApprovalEntry {
  /** ISO timestamp, taken when the button was pressed. */
  at: string;
  userId: string;
  /** Name and role as they were at the time of the decision. */
  name: string;
  role: Role;
  action: ApprovalAction;
  /** The HS code chosen or cleared. */
  code: string;
}

const keyFor = (part: string) => `origin-desk:approvals:${part}`;

function isEntry(value: unknown): value is ApprovalEntry {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return (
    typeof v.at === "string" &&
    typeof v.name === "string" &&
    typeof v.code === "string" &&
    ACTIONS.includes(v.action as ApprovalAction)
  );
}

function read(part: string): ApprovalEntry[] {
  try {
    const parsed: unknown = JSON.parse(window.localStorage.getItem(keyFor(part)) ?? "[]");
    return Array.isArray(parsed) ? parsed.filter(isEntry) : [];
  } catch {
    return [];
  }
}

/**
 * The approver's standing HS pick for a part, kept in this browser only.
 * Read by the desk (to decide) and by the passport (to display).
 */
export function useHsChoice(part: string, valid: readonly string[]) {
  const key = `origin-desk:hs:${part}`;
  const validKey = valid.join("|");
  const [chosen, setChosen] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(key);
      setChosen(saved && validKey.split("|").includes(saved) ? saved : null);
    } catch {
      setChosen(null);
    }
  }, [key, validKey]);

  const choose = (code: string | null) => {
    setChosen(code);
    try {
      if (code) window.localStorage.setItem(key, code);
      else window.localStorage.removeItem(key);
    } catch {
      /* kept for this visit only */
    }
  };

  return [chosen, choose] as const;
}

/** Who made the standing HS choice: the latest HS entry, if it set this code. */
export function chosenBy(entries: readonly ApprovalEntry[], code: string | null): ApprovalEntry | null {
  const last = [...entries].reverse().find((entry) => entry.action === "hs_set" || entry.action === "hs_cleared");
  return last && last.action === "hs_set" && last.code === code ? last : null;
}

export interface PartApproval extends ApprovalEntry {
  part: string;
}

/** Every part's log merged, newest first — for the Admin page. */
export function useAllApprovals(parts: readonly string[]) {
  const partsKey = parts.join("|");
  const [entries, setEntries] = useState<PartApproval[]>([]);

  useEffect(() => {
    const merged = partsKey
      .split("|")
      .filter(Boolean)
      .flatMap((part) => read(part).map((entry) => ({ ...entry, part })));
    merged.sort((a, b) => b.at.localeCompare(a.at));
    setEntries(merged);
  }, [partsKey]);

  return entries;
}

export function useApprovals(part: string) {
  const [entries, setEntries] = useState<ApprovalEntry[]>([]);

  useEffect(() => {
    setEntries(read(part));
  }, [part]);

  const record = (user: DemoUser, action: ApprovalAction, code: string) => {
    const entry: ApprovalEntry = {
      at: new Date().toISOString(),
      userId: user.id,
      name: user.name,
      role: user.role,
      action,
      code,
    };
    const next = [...read(part), entry];
    setEntries(next);
    try {
      window.localStorage.setItem(keyFor(part), JSON.stringify(next));
    } catch {
      /* kept for this visit only */
    }
  };

  return { entries, record };
}
