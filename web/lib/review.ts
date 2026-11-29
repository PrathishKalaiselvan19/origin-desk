import "server-only";

import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import type { DataRoom, Review, Row, Section, Source, Status } from "./types";

const ARTIFACT_DIR = path.join(process.cwd(), "public", "artifacts");
const REVIEW_PATTERN = /^review-(.+)\.json$/;
const STATUSES: readonly Status[] = ["confirmed", "conflicting", "inferred", "missing"];

const cached = new Map<string, Review>();

/** Every part that has a review artifact, e.g. ["AMB-220", "AMB-240"]. */
export function listParts(): string[] {
  return readdirSync(ARTIFACT_DIR)
    .map((name) => REVIEW_PATTERN.exec(name)?.[1])
    .filter((part): part is string => Boolean(part))
    .sort();
}

/** URL slug for a part: `AMB-240` -> `amb-240`. */
export function partSlug(part: string): string {
  return part.toLowerCase();
}

export function partFromSlug(slug: string): string | null {
  return listParts().find((part) => partSlug(part) === slug.toLowerCase()) ?? null;
}

/** Data-room totals, copied from Data/_inventory.json. Null if the copy is absent. */
export function getDataRoom(): DataRoom | null {
  try {
    return JSON.parse(readFileSync(path.join(ARTIFACT_DIR, "dataroom.json"), "utf8")) as DataRoom;
  } catch {
    return null;
  }
}

function fail(where: string, detail: string): never {
  throw new Error(
    `review.json is not the shape this screen expects: ${where} ${detail}. ` +
      `Regenerate the artifact rather than editing it by hand.`,
  );
}

function assertSource(source: unknown, where: string): asserts source is Source {
  if (typeof source !== "object" || source === null) fail(where, "is not an object");
  const s = source as Record<string, unknown>;
  if (typeof s.path !== "string") fail(where, "has no string `path`");
  if (typeof s.snippet !== "string") fail(where, "has no string `snippet`");
  if (typeof s.doc_type !== "string") fail(where, "has no string `doc_type`");
}

function assertRow(row: unknown, where: string): asserts row is Row {
  if (typeof row !== "object" || row === null) fail(where, "is not an object");
  const r = row as Record<string, unknown>;
  if (typeof r.field_id !== "string") fail(where, "has no string `field_id`");
  if (typeof r.label !== "string") fail(where, "has no string `label`");
  if (typeof r.status !== "string" || !STATUSES.includes(r.status as Status)) {
    fail(where, `has an unknown status ${JSON.stringify(r.status)}`);
  }
  if (r.value !== null && typeof r.value !== "string") fail(where, "has a non-string `value`");
  if (!Array.isArray(r.sources)) fail(where, "has no `sources` array");
  r.sources.forEach((s, i) => assertSource(s, `${where}.sources[${i}]`));
  if (typeof r.note !== "string") fail(where, "has no string `note`");
  if (!Array.isArray(r.evidence_types)) fail(where, "has no `evidence_types` array");
}

function assertSection(section: unknown, where: string): asserts section is Section {
  if (typeof section !== "object" || section === null) fail(where, "is not an object");
  const s = section as Record<string, unknown>;
  if (typeof s.id !== "string") fail(where, "has no string `id`");
  if (typeof s.title !== "string") fail(where, "has no string `title`");
  if (typeof s.repeat_group !== "boolean") fail(where, "has no boolean `repeat_group`");

  if (s.repeat_group) {
    if (!Array.isArray(s.groups)) fail(where, "is a repeat group with no `groups` array");
    s.groups.forEach((group, gi) => {
      if (typeof group !== "object" || group === null) fail(`${where}.groups[${gi}]`, "is not an object");
      const g = group as Record<string, unknown>;
      if (typeof g.key !== "string") fail(`${where}.groups[${gi}]`, "has no string `key`");
      if (!Array.isArray(g.rows)) fail(`${where}.groups[${gi}]`, "has no `rows` array");
      g.rows.forEach((row, ri) => assertRow(row, `${where}.groups[${gi}].rows[${ri}]`));
    });
  } else {
    if (!Array.isArray(s.rows)) fail(where, "is not a repeat group and has no `rows` array");
    s.rows.forEach((row, ri) => assertRow(row, `${where}.rows[${ri}]`));
  }
}

/**
 * Reads the review artifact for one part (`public/artifacts/review-<part>.json`).
 *
 * Read from disk rather than imported so the deployed bundle and the served
 * evidence images can never drift apart, and so a refreshed artifact takes
 * effect without a code change.
 */
export function getReview(part: string): Review {
  const hit = cached.get(part);
  if (hit) return hit;

  const file = path.join(ARTIFACT_DIR, `review-${part}.json`);
  let raw: string;
  try {
    raw = readFileSync(file, "utf8");
  } catch {
    throw new Error(`Could not read ${file}. Run the artifact copy step first.`);
  }

  const parsed: unknown = JSON.parse(raw);
  if (typeof parsed !== "object" || parsed === null) fail("root", "is not an object");
  const review = parsed as Record<string, unknown>;

  if (typeof review.part !== "string") fail("root", "has no string `part`");
  if (typeof review.generated_at !== "string") fail("root", "has no string `generated_at`");

  const schema = review.schema as Record<string, unknown> | undefined;
  if (!schema || typeof schema.title !== "string" || typeof schema.version !== "string") {
    fail("root.schema", "has no string `title` / `version`");
  }

  const summary = review.summary as Record<string, unknown> | undefined;
  if (!summary) fail("root.summary", "is missing");
  for (const key of [...STATUSES, "total"]) {
    if (typeof summary[key] !== "number") fail("root.summary", `has no numeric \`${key}\``);
  }

  if (!Array.isArray(review.sections)) fail("root", "has no `sections` array");
  review.sections.forEach((section, i) => assertSection(section, `sections[${i}]`));

  const result = parsed as Review;
  cached.set(part, result);
  return result;
}
