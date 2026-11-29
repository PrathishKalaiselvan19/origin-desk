"use client";

import { useEffect, useState } from "react";

import type { DemoUser, Role } from "./session";

/**
 * A browser-local record of who decided what, per part. Entries are append-only:
 * undoing a decision adds an entry rather than deleting the earlier one.
 */

export type ApprovalAction = "hs_set" | "hs_cleared";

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
    (v.action === "hs_set" || v.action === "hs_cleared")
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
