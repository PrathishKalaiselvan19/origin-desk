import type { Row, Section, Status, StatusCounts } from "./types";

export const STATUS_ORDER: readonly Status[] = [
  "confirmed",
  "conflicting",
  "inferred",
  "missing",
] as const;

export const STATUS_LABEL: Record<Status, string> = {
  confirmed: "Confirmed",
  conflicting: "Conflicting",
  inferred: "Inferred",
  missing: "Missing",
};

/**
 * A shape per status, so the four states stay distinguishable without colour:
 * filled check, alert, approximation, absent.
 */
export const STATUS_GLYPH: Record<Status, string> = {
  confirmed: "✓",
  conflicting: "!",
  inferred: "~",
  missing: "–",
};

export const STATUS_MEANING: Record<Status, string> = {
  confirmed: "Every source that speaks to this field agrees.",
  conflicting: "Sources disagree. Both sides are recorded; nobody has resolved them.",
  inferred: "Asserted by one document but not supported by a working paper.",
  missing: "No document in the evidence room supplies this field.",
};

const DOC_TYPE_LABELS: Record<string, string> = {
  certification: "Certification",
  input_tracker: "Input tracker",
  metal_declaration: "Metal declaration",
  purchase_order: "Purchase order",
  invoice: "Invoice",
  bom: "Bill of materials",
  mill_certificate: "Mill certificate",
  supplier_certificate: "Supplier certificate",
  packing_slip: "Packing slip",
  spec: "Specification",
  drawing: "Drawing",
  edi: "EDI",
  vendor_master: "Vendor master",
  customer_list: "Customer list",
  company_profile: "Company profile",
  email: "Email",
};

export function docTypeLabel(docType: string): string {
  const known = DOC_TYPE_LABELS[docType];
  if (known) return known;
  const words = docType.replace(/_/g, " ").trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

const COUNTRY_NAMES: Record<string, string> = {
  CA: "Canada",
  US: "United States",
  MX: "Mexico",
};

/** Spelled-out country name for the three CUSMA parties, otherwise null. */
export function countryName(code: string | null): string | null {
  if (!code) return null;
  return COUNTRY_NAMES[code.trim().toUpperCase()] ?? null;
}

/** Last path segment, shown as the document title. */
export function fileName(sourcePath: string): string {
  const parts = sourcePath.split("/");
  return parts[parts.length - 1] || sourcePath;
}

/** `2026-11-28T02:44:58` -> `2026-11-28 02:44`. Pure string work: no clock reads. */
export function formatGeneratedAt(value: string): string {
  const match = /^(\d{4}-\d{2}-\d{2})T(\d{2}:\d{2})/.exec(value);
  if (match) return `${match[1]} ${match[2]}`;
  return value;
}

export interface DisplayValue {
  text: string;
  /** The untouched JSON string, present only when `text` is a rendering of it. */
  raw: string | null;
}

const DATE_RANGE = /^\{'start':\s*'([^']+)',\s*'end':\s*'([^']+)'\}$/;

/**
 * The pipeline emits `date_range` values as a Python dict repr rather than
 * structured JSON. Render the two dates; keep the original for the tooltip.
 */
export function displayValue(row: Row): DisplayValue {
  if (row.value === null || row.value === "") return { text: "", raw: null };

  if (row.type === "date_range") {
    const match = DATE_RANGE.exec(row.value);
    if (match) return { text: `${match[1]} → ${match[2]}`, raw: row.value };
  }

  return { text: row.value, raw: null };
}

/** Spreadsheet sources record the cell in the snippet as `Header: value`. */
export function cellValue(snippet: string): string {
  const marker = snippet.indexOf(": ");
  if (marker === -1) return snippet.trim();
  return snippet.slice(marker + 2).trim();
}

export function emptyCounts(): StatusCounts {
  return { confirmed: 0, conflicting: 0, inferred: 0, missing: 0 };
}

export function countStatuses(rows: readonly Row[]): StatusCounts {
  const counts = emptyCounts();
  for (const row of rows) counts[row.status] += 1;
  return counts;
}

export function sectionRows(section: Section): Row[] {
  if (section.repeat_group) {
    return (section.groups ?? []).flatMap((group) => group.rows);
  }
  return section.rows ?? [];
}

export interface LocatedRow {
  row: Row;
  sectionId: string;
  groupKey?: string;
}

/** Every row in the review, flattened with the coordinates needed to link to it. */
export function locateRows(sections: readonly Section[]): LocatedRow[] {
  return sections.flatMap((section) => {
    if (section.repeat_group) {
      return (section.groups ?? []).flatMap((group) =>
        group.rows.map((row) => ({ row, sectionId: section.id, groupKey: group.key })),
      );
    }
    return (section.rows ?? []).map((row) => ({ row, sectionId: section.id }));
  });
}

/** Only the two states that need a human decision. */
export function needsReview(rows: readonly Row[]): Row[] {
  return rows.filter((row) => row.status === "conflicting" || row.status === "inferred");
}

/**
 * The generic pipeline wording for an empty field. It carries no information
 * once the status chip already says "Missing", so the table drops it and keeps
 * the full note in the provenance panel.
 */
export const GENERIC_MISSING_NOTE = "No document in scope supplies this field.";

export function anchorId(sectionId: string, fieldId: string, groupKey?: string): string {
  const parts = [sectionId, groupKey, fieldId].filter(Boolean);
  return `f-${parts.join("-").replace(/[^a-zA-Z0-9_-]/g, "_")}`;
}

/** `2 sources` / `1 source`, used in aria labels and captions. */
export function sourceCountLabel(count: number): string {
  return `${count} ${count === 1 ? "source" : "sources"}`;
}

/** The description row inside a repeat group, used as its subtitle. */
export function groupDescription(rows: readonly Row[]): string | null {
  const row = rows.find((candidate) => candidate.field_id === "input_description");
  return row?.value ?? null;
}

/** `11 fields · 3 missing · 1 conflicting` — omits states at zero. */
export function statLine(counts: StatusCounts): string {
  const fields = STATUS_ORDER.reduce((sum, status) => sum + counts[status], 0);
  const parts = [`${fields} ${fields === 1 ? "field" : "fields"}`];
  for (const status of STATUS_ORDER) {
    if (status === "confirmed") continue;
    if (counts[status] > 0) parts.push(`${counts[status]} ${status}`);
  }
  return parts.join(" · ");
}
