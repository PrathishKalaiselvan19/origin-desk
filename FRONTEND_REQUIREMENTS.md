# Origin Desk — Frontend Requirements

What the current frontend (`web/`, commit `341ddca`) needs from any backend. Build a new backend to this contract and the UI works unchanged.

---

## 1. How the frontend gets data today

There is **no API and no database**. The Next.js app reads static JSON files from `web/public/artifacts/` at build/request time (`lib/review.ts`, `lib/inventory.ts`), and serves page images from the same folder.

| File | Required | Used by |
|---|---|---|
| `review-<PART>.json` (one per part, e.g. `review-AMB-220.json`) | **Yes** | Desk, passport, evidence. The list of parts = the list of these files. |
| `pages/<hash>/p<N>.png` | Yes, for evidence images | Evidence sheet, passport source view |
| `dataroom.json` | Optional (sidebar shows "Documents read · N") | Sidebar, drop zone |
| `inventory.json` | Optional (admin page shows "not run" without it) | `/admin` |
| `facts.json`, `review.json` | Not read by the UI | Legacy / pipeline output |

**Two ways to plug in a new backend:**

- **A. Same files (zero UI changes):** your backend writes the files above in the exact shapes below.
- **B. Live API:** replace the file reads in `lib/review.ts` (`listParts`, `getReview`, `getDataRoom`) and `lib/inventory.ts` (`getInventory`) with `fetch` calls returning the same shapes. Nothing else in the UI needs to change. Suggested endpoints:

```
GET /api/parts                → ["AMB-220", "AMB-240"]
GET /api/review/:part         → Review
GET /api/dataroom             → DataRoom
GET /api/inventory            → Inventory
GET /api/pages/:hash/:page.png → page image
```

---

## 2. Data contract

The UI validates `review-<PART>.json` on load (`lib/review.ts`) and throws a clear error if the shape is wrong.

### Review (one per part)

```ts
interface Review {
  schema: { id: string; title: string; version: string };
  part: string;            // "AMB-220". URL slug is lowercase: /amb-220
  generated_at: string;    // ISO timestamp
  summary: { confirmed: number; conflicting: number; inferred: number; missing: number; total: number };
  sections: Section[];
}

interface Section {
  id: string;              // see required ids in §3
  title: string;
  description: string;
  repeat_group: boolean;
  rows?: Row[];            // when repeat_group = false
  groups?: Group[];        // when repeat_group = true
}

interface Group {
  key: string;             // input part number, e.g. "CN-PWD-BLK"
  rows: Row[];
}

interface Row {
  field_id: string;
  label: string;
  type: string;            // "text" | "hs_code" | "country" | "enum" | "number" | "percent" | "date_range"
  required: boolean;
  status: "confirmed" | "conflicting" | "inferred" | "missing";
  value: string | null;
  sources: Source[];       // empty array when nothing backs it
  note: string;            // "" when nothing to say; shown verbatim to the officer
  evidence_types: string[];
  derived_check?: string;
}

interface Source {
  path: string;            // repo-relative document path
  doc_type: string;        // e.g. "certification", "purchase_order", "metal_declaration"
  snippet: string;         // quoted VERBATIM from the document; never rewritten
  page?: number;
  bbox?: number[];         // [x0, y0, x1, y1], normalised 0–1 against the page image
  sheet?: string;          // spreadsheets only
  cell?: string;           // spreadsheets only
  method?: string;         // "native" | "ocr" ...
  image?: string;          // path relative to public/artifacts/, e.g. "pages/b5b8dd21cf52/p1.png"
  extracted_by?: string;   // e.g. "rules:certification"
}
```

**Status rules the backend must follow:**

| Status | Meaning |
|---|---|
| `confirmed` | At least one document backs the value and no source disagrees |
| `conflicting` | Sources disagree. Keep **all** sources; do not pick one |
| `inferred` | Asserted with no working paper behind it |
| `missing` | No document in scope supplies it (`value: null`, `sources: []` unless a rejected hint exists) |

### DataRoom (`dataroom.json`)

```ts
interface DataRoom {
  file_count: number;       // 193
  needs_ocr_count: number;  // 41
  languages: Record<string, number>; // { en: 114, fr: 9, es: 2 }
}
```

### Inventory (`inventory.json`)

```ts
interface Inventory {
  summary: { files: number; ocr: number; french: number; duplicates: number; evidence: number };
  files: {
    name: string;
    folder: string;
    ext: string;
    pages: number | null;
    read_as: "pdf_text" | "scan_ocr" | "photo_ocr" | "spreadsheet" | "csv" | "word"
           | "email" | "edi" | "text" | "calendar" | "other";
    lang: string | null;
    status: "evidence" | "in_scope" | "duplicate" | "out_scope" | "misc";
    duplicate_of: string | null;
  }[];
}
```

---

## 3. Field ids the UI depends on

The desk and passport look for these exact ids (`lib/desk.ts`, `lib/passport.ts`). Other fields are shown in the full evidence list but drive no special UI.

**Section `certification`** (`repeat_group: false`)

| field_id | type | Drives |
|---|---|---|
| `description` | text | Product description in sidebar and passport |
| `producer` | text | Passport "Maker" (Canada detected from value) |
| `customer_part_no` | text | Passport row |
| `hs_classification` | **hs_code** | HS decision card. When `conflicting`, codes are parsed from `value` with `\d{4}\.\d{2}` and each source is matched to a code via its `snippet` |
| `origin_criterion` | enum | Becomes a to-do when `inferred`/`conflicting` |
| `certifier`, `exporter`, `importer`, `blanket_period`, `certification_statement`, `authorized_signature`, `reference` | text | Evidence list only |

**Section `origin_inputs`** (`repeat_group: true`, one group per purchased input)

| field_id | Drives |
|---|---|
| `input_description` | Input name |
| `supplier` | Supplier column; supplier to-do grouping |
| `origin` | "Made in" column. If not `confirmed`, its `note` is shown as the reason |
| `evidence_on_file` | Proof column |
| `melt_cast`, `supplier_cusma_cert` | Proof status, passport evidence |
| `input_pn`, `used_in`, `hs_bom`, `supplier_says`, `comment` | Evidence list only |

**Proof per input:** `none` if `origin` or `evidence_on_file` is a required missing field; `gaps` if any other required field is missing; otherwise `proven`.

**Section `metal_content`** (`repeat_group: false`): `net_weight_kg`, `steel_kg`, `aluminium_kg`, `percent_metal`, `steel_melt_pour_country`, `aluminium_smelt_cast_country`. Conflicting/inferred rows become to-dos.

---

## 4. Screens and routes

| Route | Sign-in | What it shows |
|---|---|---|
| `/` | Demo sign-in | Same as the first part (AMB-220) |
| `/[part]` (`/amb-220`, `/amb-240`) | Demo sign-in | The desk (below) |
| `/passport/[part]` | **Public, never gated** | Digital Product Passport |
| `/admin` | Demo sign-in | Data room stats, documents table, approvals, sharing toggles |

All part pages are statically generated, one per `review-<PART>.json`.

### Desk (`/[part]`)
1. **Sidebar** (indigo `#322A55`): OD. logo, product switcher, 4-step progress (Documents read → Check inputs → Confirm HS code → Sign & publish passport), "Preview product passport" + QR code, "Show tips again", signed-in user + Sign out.
2. **Title:** "Can `<PART>` ship duty-free under CUSMA?" + EN/FR toggle.
3. **Drop zone:** drag-and-drop or Choose files. Files are **queued only**, never uploaded or read.
4. **Answer cards:** verdict (NOT YET while any to-do is open), inputs with origin proof (x / y + bar), fields backed by documents (`summary.confirmed / summary.total`).
5. **Your to-do:** one item per supplier with unproven inputs ("Draft request email" → `mailto:` draft, recipient blank), one for the HS conflict, one per other conflicting/inferred field. "Review" jumps to the field and opens its sources.
6. **Inputs table:** input, supplier, made in, evidence on file, proof.
7. **HS decision:** each candidate code with the documents that use it; the most-used code is labelled **Suggested** (no label on a tie). Confirm / Use other / Reject + ask for ruling, and Undo.
8. **Approvals log** under the HS card.
9. **Full evidence list:** every field with status chip, value, and sources (quoted snippet + page image with `bbox` outlined).

### Passport (`/passport/[part]`)
Mobile-first, EN/FR toggle. Header "Draft · N of M fields backed by documents". Product rows (maker, HS code, customer part no.), Materials & origin rows (input + country, or "Being verified" with the reason). Every row opens its source document view. HS shows the confirmed code ("Confirmed by …") or "Pending confirmation".

### Phone layout (under 700px)
Sidebar becomes a top header with step dots; cards stack; tables become cards; evidence opens full-screen.

---

## 5. State the frontend keeps in the browser

No backend is required for these today. A new backend may take them over.

| localStorage key | Contents |
|---|---|
| `origin-desk:user` | `"marcus"` (Approver) or `"viewer"` |
| `origin-desk:hs:<PART>` | The confirmed HS code |
| `origin-desk:approvals:<PART>` | Append-only `ApprovalEntry[]` |
| onboarding "seen" flag | Whether the 3-step tips were shown |

```ts
interface ApprovalEntry {
  at: string;                  // ISO time of the click
  userId: string;
  name: string;
  role: "approver" | "viewer";
  action: "hs_set" | "hs_cleared" | "hs_ruling";
  code: string;
}
```

**If the new backend stores decisions** (recommended, so a judge's phone sees the confirmed HS code on the passport):

```
GET  /api/approvals/:part   → ApprovalEntry[]
POST /api/approvals/:part   ← ApprovalEntry   (append only; never delete)
GET  /api/hs/:part          → { code: string | null }
```

Swap `useHsChoice` and the approvals reader in `lib/approvals.ts` to call these.

---

## 6. Rules the backend must not break

1. **Every value traces to a source.** A `confirmed` row must have at least one `Source`.
2. **Snippets are verbatim.** Never paraphrase or translate `snippet`. The UI translates its own labels only.
3. **Never resolve conflicts.** Keep every disagreeing source; the officer decides.
4. **No invented numbers.** No cost/content percentage unless input costs actually exist in the documents.
5. **HS codes are suggestions.** Nothing marks an HS code final without an Approver action.
6. **The passport stays public**; everything else sits behind sign-in.
7. **Blocked files are never read** (e.g. `HR_export_contacts_DO_NOT_SHARE.xlsx`).

---

## 7. Acceptance checklist for a new backend

- [ ] `/amb-220` and `/amb-240` load with no error banner.
- [ ] AMB-220 shows **NOT YET**, 5 / 7 inputs proven, 78 / 95 fields, 4 to-dos.
- [ ] HS card shows 7326.90 (3 docs, Suggested) vs 8431.39 (2 docs).
- [ ] AMB-240 shows the gusset origin as unknown with the rejected "Canada?" reason.
- [ ] Opening a source shows the page image with the highlight box in the right place.
- [ ] `/passport/amb-220` opens with no sign-in and every row links to a source.
- [ ] `npm run build` in `web/` passes.
