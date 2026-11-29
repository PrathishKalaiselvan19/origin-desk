import "server-only";

import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Cross-document discrepancies found by the backend pipeline.
 *
 * Read from public/artifacts/discrepancies.json, a copy of the `discrepancies`
 * array in backend/demo/pipeline_report.json, so the site never reads backend/
 * at runtime.
 */

export type Severity = "high" | "medium" | "low";

export interface Discrepancy {
  id: string;
  title: string;
  severity: Severity;
  finding: string;
  /** Data-room paths, sometimes with a `#sheet` suffix. */
  sources: string[];
  /** True when the title, finding or a source names the part being reviewed. */
  mentionsPart: boolean;
}

interface RawDiscrepancy {
  id: string;
  title: string;
  severity: string;
  finding: string;
  sources?: string[];
}

const SEVERITIES: readonly Severity[] = ["high", "medium", "low"];

/** Findings that name `part` first, then the rest; source order kept within each group. */
export function getDiscrepancies(part: string): Discrepancy[] {
  let raw: RawDiscrepancy[];
  try {
    const file = path.join(process.cwd(), "public", "artifacts", "discrepancies.json");
    raw = (JSON.parse(readFileSync(file, "utf8")) as { discrepancies: RawDiscrepancy[] }).discrepancies;
  } catch {
    return [];
  }

  const needle = part.toUpperCase();
  const items = raw.map((entry) => ({
    id: entry.id,
    title: entry.title,
    severity: (SEVERITIES as readonly string[]).includes(entry.severity) ? (entry.severity as Severity) : "low",
    finding: entry.finding,
    sources: entry.sources ?? [],
    mentionsPart: [entry.title, entry.finding, ...(entry.sources ?? [])].join(" ").toUpperCase().includes(needle),
  }));

  return [...items.filter((item) => item.mentionsPart), ...items.filter((item) => !item.mentionsPart)];
}
