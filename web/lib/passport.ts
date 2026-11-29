/**
 * Derives the public product passport from one review artifact.
 *
 * Every row carries the sources it was read from, so the passport can open the
 * exact document page (or spreadsheet cell) behind each line. Nothing is shown
 * as proven unless the review proves it.
 */

import { sectionRows } from "./format";
import type { Review, Row, Source } from "./types";

export interface PassportMaterial {
  key: string;
  name: string;
  /** ISO alpha-2, only when the input's origin is fully proven. */
  country: string | null;
  proven: boolean;
  /** Field ids of required evidence that is missing (when not proven). */
  missing: string[];
  /** The pipeline's reason when origin itself was rejected (e.g. a hedged "Canada?"). */
  originNote: string | null;
  sources: Source[];
}

export interface HsOptionSources {
  code: string;
  sources: Source[];
}

export interface PassportModel {
  part: string;
  description: string | null;
  generatedAt: string;
  confirmedFields: number;
  totalFields: number;
  maker: { name: string; place: string | null; sources: Source[] } | null;
  customerPartNo: { value: string; sources: Source[] } | null;
  /** A code the review itself confirms, if any. */
  hsConfirmed: { code: string; sources: Source[] } | null;
  /** When documents disagree: every candidate with the documents that use it. */
  hsOptions: HsOptionSources[];
  materials: PassportMaterial[];
}

const HS_CODE = /\b\d{4}\.\d{2}\b/g;
const PROVINCE = /([A-Z][A-Za-z.\- ]+),\s*(ON|QC|BC|AB|MB|SK|NS|NB|NL|PE|YT|NT|NU)\b/;

/** Page scans with a highlighted region first, certificates before trackers, sheets last. */
function rankSource(source: Source): number {
  let score = 0;
  if (source.image) score += 4;
  if (source.bbox) score += 1;
  if (/certificate|certification|mill/.test(source.doc_type)) score += 2;
  if (source.sheet) score -= 1;
  return score;
}

function sourceKey(source: Source): string {
  return `${source.path}|${source.page ?? ""}|${source.cell ?? ""}`;
}

export function orderSources(sources: readonly Source[]): Source[] {
  const seen = new Set<string>();
  const unique = sources.filter((source) => {
    const key = sourceKey(source);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  return unique.sort((a, b) => rankSource(b) - rankSource(a));
}

function find(rows: readonly Row[], id: string): Row | undefined {
  return rows.find((row) => row.field_id === id);
}

function maker(row: Row | undefined): PassportModel["maker"] {
  if (!row?.value || row.status !== "confirmed") return null;
  const name = row.value.split(",")[0].trim();
  const place = PROVINCE.exec(row.value);
  const country = /\bCanada\b/.test(row.value) ? ", Canada" : "";
  return {
    name,
    place: place ? `${place[1].trim()}, ${place[2]}${country}` : null,
    sources: orderSources(row.sources),
  };
}

function material(group: { key: string; rows: Row[] }): PassportMaterial {
  const rows = group.rows;
  const missing = rows.filter((row) => row.required && row.status === "missing").map((row) => row.field_id);
  const origin = find(rows, "origin");
  const proven = missing.length === 0 && origin?.status === "confirmed";
  const evidenceRows = ["origin", "melt_cast", "evidence_on_file", "supplier_cusma_cert"]
    .map((id) => find(rows, id))
    .filter((row): row is Row => Boolean(row));

  return {
    key: group.key,
    name: find(rows, "input_description")?.value ?? group.key,
    country: proven && origin?.value ? origin.value : null,
    proven,
    missing,
    originNote: origin && origin.status !== "confirmed" ? origin.note : null,
    sources: orderSources(evidenceRows.flatMap((row) => row.sources)),
  };
}

export function buildPassport(review: Review): PassportModel {
  const flat = review.sections.filter((section) => !section.repeat_group).flatMap(sectionRows);
  const hsRow = flat.find((row) => row.type === "hs_code");
  const partNo = find(flat, "customer_part_no");

  let hsConfirmed: PassportModel["hsConfirmed"] = null;
  let hsOptions: HsOptionSources[] = [];
  if (hsRow?.status === "confirmed" && hsRow.value) {
    hsConfirmed = { code: hsRow.value, sources: orderSources(hsRow.sources) };
  } else if (hsRow) {
    const codes = [...new Set(hsRow.value?.match(HS_CODE) ?? [])];
    hsOptions = codes.map((code) => ({
      code,
      sources: orderSources(hsRow.sources.filter((source) => source.snippet.match(HS_CODE)?.includes(code))),
    }));
  }

  const inputs = review.sections.find((section) => section.repeat_group && section.id === "origin_inputs");

  return {
    part: review.part,
    description: find(flat, "description")?.value ?? null,
    generatedAt: review.generated_at,
    confirmedFields: review.summary.confirmed,
    totalFields: review.summary.total,
    maker: maker(find(flat, "producer")),
    customerPartNo:
      partNo?.status === "confirmed" && partNo.value
        ? { value: partNo.value, sources: orderSources(partNo.sources) }
        : null,
    hsConfirmed,
    hsOptions,
    materials: (inputs?.groups ?? []).map(material),
  };
}
