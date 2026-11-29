import "server-only";

import { readFileSync } from "node:fs";
import path from "node:path";

/** Shape of public/artifacts/inventory.json, written by tools/export_inventory.py. */

export type ReadAs =
  | "pdf_text"
  | "scan_ocr"
  | "photo_ocr"
  | "spreadsheet"
  | "csv"
  | "word"
  | "email"
  | "edi"
  | "text"
  | "calendar"
  | "other";

export type DocStatus = "evidence" | "in_scope" | "duplicate" | "out_scope" | "misc";

export interface InventoryFile {
  name: string;
  folder: string;
  ext: string;
  pages: number | null;
  read_as: ReadAs;
  lang: string | null;
  status: DocStatus;
  duplicate_of: string | null;
}

export interface Inventory {
  summary: { files: number; ocr: number; french: number; duplicates: number; evidence: number };
  files: InventoryFile[];
}

/** Null when the export has not been run (Data/ is not in the repository). */
export function getInventory(): Inventory | null {
  try {
    const raw = readFileSync(path.join(process.cwd(), "public", "artifacts", "inventory.json"), "utf8");
    return JSON.parse(raw) as Inventory;
  } catch {
    return null;
  }
}
