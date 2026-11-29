/**
 * Shapes mirroring `public/artifacts/review.json`.
 *
 * The JSON is produced by the extraction pipeline, so every field is treated as
 * read-only input. Optional members are genuinely optional: the pipeline omits
 * `bbox` when a page region was never recorded, and omits `sheet`/`cell` for
 * non-spreadsheet sources.
 */

export type Status = "confirmed" | "conflicting" | "inferred" | "missing";

export interface Source {
  /** Repository-relative path of the source document. */
  path: string;
  doc_type: string;
  /** Quoted verbatim from the document. Never rewrite it. */
  snippet: string;
  page?: number;
  /** [x0, y0, x1, y1], normalised 0-1 against the page image. */
  bbox?: number[];
  sheet?: string;
  cell?: string;
  method?: string;
  /** Path relative to `public/artifacts/`. */
  image?: string;
  extracted_by?: string;
}

export interface Row {
  field_id: string;
  label: string;
  type: string;
  required: boolean;
  status: Status;
  value: string | null;
  sources: Source[];
  note: string;
  evidence_types: string[];
  derived_check?: string;
}

export interface Group {
  /** The input part number this group of fields describes. */
  key: string;
  rows: Row[];
}

export interface Section {
  id: string;
  title: string;
  description: string;
  repeat_group: boolean;
  rows?: Row[];
  groups?: Group[];
}

export interface SchemaRef {
  id: string;
  title: string;
  version: string;
}

export interface Summary {
  confirmed: number;
  conflicting: number;
  inferred: number;
  missing: number;
  total: number;
}

export interface Review {
  schema: SchemaRef;
  part: string;
  generated_at: string;
  summary: Summary;
  sections: Section[];
}

export type StatusCounts = Record<Status, number>;

/** Totals from Data/_inventory.json, copied to public/artifacts/dataroom.json. */
export interface DataRoom {
  file_count: number;
  needs_ocr_count: number;
  languages: Record<string, number>;
}
