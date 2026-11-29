# Origin Desk — evidence-to-schema assurance

**Take any company's document room, clean it, compare it against the form an assurance
process demands, and show an officer every detail — with the receipt for each one.**

Built for K-Dub Hacks 2026, Track 2 ("Your Data, Working for You"), on the Avonbrook
Precision Works dataset. The engine is generic: CUSMA origin is simply the first schema.

---

## The idea in one line

The engine does not know what CUSMA is. It reads a schema file describing the fields an
assurance process requires, maps extracted facts onto those fields, and reports the gaps.

```
schemas/cusma_origin.json     ← the form, as data
schemas/eu_dpp.json           ← same shape, different fields
```

Swapping assurance regimes is a file change, not a rewrite. That is the whole product.

## Why this is not a form-filler

A form-filler invents the best-looking answer. This does the opposite: it refuses to
assert anything it cannot show you. Every field carries exactly one status.

| Status | Meaning |
|---|---|
| `confirmed` | At least one document-backed source, and every other source agrees |
| `conflicting` | Sources disagree. **Both survive.** Nothing is silently resolved |
| `inferred` | Derived or asserted without a working paper. Never presented as proven |
| `missing` | No document in scope supplies it, and the tool says so |

---

## Architecture

```
Data/Avonbrook/  (193 files: 91 PDF, 27 xlsx, 24 docx, 20 jpg, 18 eml, 4 edi, …)
      │
      ├─ ingest      text + word boxes per page; OCR only where there is no text layer
      │              (cached by sha256 → re-runs are instant and reproducible)
      ├─ extract     rules for structured documents (BOM, trackers, PO, invoice, EDI)
      │              LLM reserved for prose and scans; degrades to rules-only offline
      ├─ normalize   countries ↔ ISO alpha-2 · 6- vs 8-digit HS · % vs fraction · EDI dates
      ├─ map         schema field ← facts, then status + schema validation
      └─ render      page image + normalised highlight box per source
      │
      ▼
artifacts/review.json · facts.json · pages/*.png        (no database, no service)
      │
      ├─► web/          officer review UI (Next.js) → Vercel
      └─► mcp_server/   "does this part qualify?" → answer with evidence
```

Splitting the pipeline from the site means the demo is pre-computed: it runs with the
network off, and cannot fail because a provider is down.

## Quick start

> **The dataset is not in this repository.** `Data/` (the Avonbrook document room) and
> `Instructions/` (the track brief) come from the K-Dub Hacks 2026 Track 2 organizers and
> may not be redistributed, so both are git-ignored. Get them from the organizers and place
> them at the repository root as `Data/` and `Instructions/`.
>
> Without `Data/` you can still run the website (`web/`) — it renders the pre-computed
> review in `web/public/artifacts/` — and the unit tests. The pipeline, the golden-set score
> and step 1 below need `Data/`; CI skips the golden-set score when it is missing.

```powershell
py -3.12 -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt   # or see the list below

# 1. inventory the data room (page counts, OCR need, languages, hashes, duplicates)
.venv\Scripts\python.exe tools\inventory.py

# 2. build the review package
$env:TESSDATA_PREFIX = "C:\Users\alpha\.local\tessdata"
.venv\Scripts\python.exe pipeline\run.py --part AMB-220

# 3. tests
.venv\Scripts\python.exe -m pytest tests\ -q

# 4. the site
cd web; npm install; npm run build; npm start

# 5. the agent interface
.venv\Scripts\python.exe mcp_server\server.py
```

Requirements: Python 3.11–3.13 (WebRouter supports 3.11–3.13 only — **3.14 will not work**),
Node 18+, Tesseract 5 with the `fra` language pack.

Python packages: `pymupdf pdfplumber pytesseract openpyxl python-docx pandas rapidfuzz
langdetect fastapi uvicorn mcp httpx python-dotenv pytest`.

## Models and services

| Component | What is used | Why |
|---|---|---|
| Structural extraction | None — deterministic parsers | A spreadsheet cell must never be re-guessed by a model |
| OCR | Tesseract 5.4, `eng` + `fra` | 41 of 193 files are images; 9 documents are French |
| Prose extraction (optional) | SPUR Compute, `spur-glm-5-3` | Only for certificates and scans; the run is fully offline without it |
| Review UI | Next.js on Vercel | Pre-computed artifacts, nothing to fail during judging |
| Agent interface | MCP over stdio | Lets a buyer's agent ask the question directly |

## What the demo shows

**AMB-220 (BMH-PM-4410)** is the complete chain: Ridgeharbour heat 418822 → steel plate;
heat B71204 → tube; Valdora CUSMA certificate → bushings; Kestwood blanket certificate →
bolts; then APW-CUSMA-2026-01 → INV-26-0877 → EDI 856.

The tool still returns **NOT_READY** for it, and it is right to:

- **HS conflict** — the customer's PO says `8431.39`; the invoice, the certificate and the
  Section 232 response all say `7326.90`. Four documents, two answers, both shown.
- **Origin criterion `B`** — marked `inferred`: no product-specific rule analysis or cost
  roll-up exists anywhere in the data room.
- **Missing origin proof** for the weld wire and powder coat — asserted in the tracker,
  supported by nothing.

**AMB-240** is the same chain with two broken links: a gusset whose distributor explicitly
refuses to certify origin ("various / unknown — distributor stock"), and an aluminium lot
with an invoice but no mill certificate. Both render `missing` with the reason quoted.

## What we'd build next

1. **Schemas as a published format.** Ship an `eu_dpp.json` and an `iso9001_clauses.json`
   next to CUSMA, and let a company author its own. The mapper already takes any schema.
2. **Per-document coverage.** Today the review says "this field is confirmed". It should
   also say "the certificate is the only document that omits it" — that is a defect in a
   specific document, not in the field.
3. **Approval workflow.** An officer's accept/reject should be written back as a signed
   decision record with the evidence hash, so the next review starts from consent, not
   from zero.
4. **Continuous monitoring.** Re-run on new invoices and flag only what changed — the
   dataset is a snapshot; assurance is a process.
5. **A live ingestion path.** Today the pipeline runs locally and the site renders its
   output. The natural next step is upload → queue → review, which needs real Python
   hosting.

## Repository layout

```
Data/                the provided dataset + _inventory.json / _inventory.csv
schemas/             the assurance forms, as data
pipeline/            ingest → extract → normalize → map → evidence → run
mcp_server/          MCP tools over artifacts/review.json
web/                 Next.js officer review UI
tools/inventory.py   one-pass dataset inventory
tests/               normalisation and mapping contract tests
AGENTS.md            rules the agent works under
```

## Honesty boundaries

- This is **not** a customs or legal determination, and it never issues an HS
  classification on its own authority.
- Avonbrook documents are never sent to a third-party provider. The web layer is for
  **public** verification only.
- The dataset is fictional and not to be redistributed.

## Credits

Dataset and challenge: K-Dub Hacks 2026, Track 2, Shiva Tiwari / Fewa Studio.
Web access layer: Nimble's open-source [WebRouter](https://github.com/Nimbleway/webrouter).
