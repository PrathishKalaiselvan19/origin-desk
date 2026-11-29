/**
 * Derives the main "desk" screen from one review artifact.
 *
 * Pure functions over review.json: no I/O, no clock, nothing invented. Every
 * number the desk shows is counted from rows here, and every task points back
 * at the row (and therefore the sources) it came from.
 */

import { anchorId, docTypeLabel, fileName, sectionRows } from "./format";
import { orderSources } from "./passport";
import type { Group, Review, Row, Source, Status, Summary } from "./types";

export type Proof = "proven" | "gaps" | "none";

/** One purchased input, summarised for the "What goes into" table. */
export interface InputLine {
  key: string;
  description: string;
  supplier: string | null;
  /** ISO alpha-2 when the origin is confirmed, otherwise null. */
  origin: string | null;
  /** The pipeline's reason when origin was rejected (e.g. a hedged "Canada?"). */
  originNote: string | null;
  evidence: string | null;
  proof: Proof;
  /** Field ids of required fields with no usable evidence. */
  missing: string[];
  anchor: string;
}

export interface SupplierTask {
  supplier: string;
  inputs: { key: string; description: string; missing: string[] }[];
}

export interface FieldTask {
  fieldId: string;
  label: string;
  value: string | null;
  status: Status;
  note: string;
  anchor: string;
  /** Best source first: page scans with a highlighted region lead. */
  sources: Source[];
}

export interface HsDoc {
  docType: string;
  file: string;
}

export interface HsOption {
  code: string;
  docs: HsDoc[];
}

export interface HsChoice {
  options: HsOption[];
  /** The code most documents use; null on a tie. A suggestion, never a ruling. */
  suggested: string | null;
  sourceCount: number;
  anchor: string;
}

export interface DeskModel {
  part: string;
  description: string | null;
  generatedAt: string;
  summary: Summary;
  inputs: InputLine[];
  supplierTasks: SupplierTask[];
  fieldTasks: FieldTask[];
  hs: HsChoice | null;
  /** Required fields outside the input table that no document supplies. */
  otherMissing: number;
}

const INPUT_SECTION = "origin_inputs";
const HS_CODE = /\b\d{4}\.\d{2}\b/g;

function field(rows: readonly Row[], id: string): Row | undefined {
  return rows.find((row) => row.field_id === id);
}

function confirmedValue(row: Row | undefined): string | null {
  return row && row.status === "confirmed" && row.value ? row.value : null;
}

function summariseInput(sectionId: string, group: Group): InputLine {
  const rows = group.rows;
  const missing = rows.filter((row) => row.required && row.status === "missing").map((r) => r.field_id);
  const originRow = field(rows, "origin");

  let proof: Proof = "proven";
  if (missing.includes("origin") || missing.includes("evidence_on_file")) proof = "none";
  else if (missing.length > 0) proof = "gaps";

  return {
    key: group.key,
    description: confirmedValue(field(rows, "input_description")) ?? group.key,
    supplier: confirmedValue(field(rows, "supplier")),
    origin: confirmedValue(originRow),
    originNote: originRow && originRow.status !== "confirmed" ? originRow.note : null,
    evidence: confirmedValue(field(rows, "evidence_on_file")),
    proof,
    missing,
    anchor: groupAnchor(sectionId, group.key),
  };
}

export function groupAnchor(sectionId: string, key: string): string {
  return `g-${sectionId}-${key}`.replace(/[^a-zA-Z0-9_-]/g, "_");
}

function supplierTasks(inputs: readonly InputLine[]): SupplierTask[] {
  const bySupplier = new Map<string, SupplierTask>();
  for (const input of inputs) {
    if (input.proof === "proven") continue;
    const supplier = input.supplier ?? "Unknown supplier";
    const task = bySupplier.get(supplier) ?? { supplier, inputs: [] };
    task.inputs.push({ key: input.key, description: input.description, missing: input.missing });
    bySupplier.set(supplier, task);
  }
  return [...bySupplier.values()];
}

function hsChoice(row: Row, anchor: string): HsChoice {
  const candidates = [...new Set(row.value?.match(HS_CODE) ?? [])];
  const options: HsOption[] = candidates.map((code) => ({ code, docs: [] }));

  for (const source of row.sources) {
    const code = source.snippet.match(HS_CODE)?.find((found) => candidates.includes(found));
    const option = options.find((candidate) => candidate.code === code);
    option?.docs.push({ docType: docTypeLabel(source.doc_type), file: fileName(source.path) });
  }

  const ranked = [...options].sort((a, b) => b.docs.length - a.docs.length);
  const tie = ranked.length > 1 && ranked[0].docs.length === ranked[1].docs.length;

  return {
    options,
    suggested: ranked.length > 0 && !tie ? ranked[0].code : null,
    sourceCount: row.sources.length,
    anchor,
  };
}

export function buildDesk(review: Review): DeskModel {
  const inputs: InputLine[] = [];
  const fieldTasks: FieldTask[] = [];
  let hs: HsChoice | null = null;
  let otherMissing = 0;
  let description: string | null = null;

  for (const section of review.sections) {
    if (section.repeat_group && section.id === INPUT_SECTION) {
      for (const group of section.groups ?? []) inputs.push(summariseInput(section.id, group));
      continue;
    }

    for (const row of sectionRows(section)) {
      const anchor = anchorId(section.id, row.field_id);
      if (row.field_id === "description" && row.value) description ??= row.value;

      if (row.type === "hs_code" && row.status === "conflicting") {
        hs = hsChoice(row, anchor);
      } else if (row.status === "conflicting" || row.status === "inferred") {
        fieldTasks.push({
          fieldId: row.field_id,
          label: row.label,
          value: row.value,
          status: row.status,
          note: row.note,
          anchor,
          sources: orderSources(row.sources),
        });
      } else if (row.status === "missing" && row.required) {
        otherMissing += 1;
      }
    }
  }

  return {
    part: review.part,
    description,
    generatedAt: review.generated_at,
    summary: review.summary,
    inputs,
    supplierTasks: supplierTasks(inputs),
    fieldTasks,
    hs,
    otherMissing,
  };
}
