# Avonbrook Precision Works — K-Dub Hacks 2026, Track 2

You are working on **Track 2: "Your Data, Working for You."** Turn a fictional Ontario
manufacturer's messy 193-file document room into trade-ready product data — a CUSMA
content tracker and/or a Digital Product Passport — with every claim traceable to its
source page.

## The one rule that matters most

**Every field you output must point at the exact file (and page) it came from.** No
field without a source. If you cannot find a source, the field is `unverified` — say so.
A judge grading "Trust and data control" (15%) is looking for exactly this; an unsourced
value scores zero even when correct.

## Hard rules

- **Never send Avonbrook documents to a third-party provider.** The WebRouter guide makes
  this an explicit track rule. WebRouter is for **public URLs only** — supplier websites,
  CUSMA/HS guidance. Private data stays in the local pipeline.
- **French is data, not noise.** 9 documents are French, several are scanned. Keep the
  original French text; provide English alongside. Never silently replace it.
- **No legal or customs determinations.** Suggest an HS code for a human to confirm.
  Estimate value content. Surface evidence and gaps; do not declare compliance.
- **Flag conflicts, never resolve them silently.** Where the website, invoices and
  certificates disagree, show both sides with sources.
- **Human approves.** Model output enters the record only after a person accepts it.
- **Do not redistribute the dataset.**

## Environment (verified 2026-11-28)

| Thing | Path / value |
|---|---|
| Project venv (Python 3.12) | `.venv\Scripts\python.exe` |
| Tesseract | `C:\Program Files\Tesseract-OCR\tesseract.exe` (v5.4.0) |
| OCR language data | `C:\Users\alpha\.local\tessdata` (eng, fra, osd) — set `TESSDATA_PREFIX` to it |
| Web access | `web-router` MCP (keyless search/extract) |
| File access | `filesystem` MCP, scoped to this directory |

Python 3.14 is the system default and **will not install `webrouter`** (3.11–3.13 only).
Always use `.venv`.

## The data room — read `Data/_inventory.json` first

Do not re-derive file metadata one at a time. `Data/_inventory.json` is precomputed with
per-file `pages`, `has_text_layer`, `ocr_needed`, `lang`, `sha256`, `duplicate_of`, plus a
`summary` block. Regenerate with `.venv\Scripts\python.exe tools\inventory.py`.

Known state of the 193 files:

- 91 PDF, 27 xlsx, 24 docx, 20 jpg, 18 eml, 4 edi, 3 png, 3 csv, 2 txt, 1 ics
- **41 files need OCR** (18 PDFs with no text layer + 20 JPG + 3 PNG). Most of them are the
  documents CUSMA and the passport depend on: mill test reports (`MTR_*`), the Alumarel
  ISO certificate, a scanned French invoice, packing slips, inspection records.
- Languages detected: 114 English, **9 French**, 2 Spanish
- Only 1 exact duplicate (`99_Misc/Copy_of_Equipment_List_2026.xlsx`). Revisions are
  *near*-duplicates — hash won't find them; compare text with `rapidfuzz`.

```
01_Company      Profile, Equipment, prequal certificates
02_Sales        Brennick, Harrowgate, LindqvistHaag + quotes + pipeline
03_Purchasing   AP, six suppliers — Alumarel_FR is the Québec aluminium source
04_Engineering  BOMs, drawings, routings, specs
05_Trade        Broker, CUSMA, EDI, EU_DPP, Tariffs_2026
06_Quality      ISO project, manual, procedures, records
99_Misc         Traps: personal files, obsolete price lists, wrong-part docs
```

`99_Misc` is deliberately full of irrelevant and misleading material. Treat it as hostile
until a document proves relevant.

## The loop

1. Read `Data/_inventory.json`; pick the product line (start with AMB-240 or AMB-220 —
   they have BOMs, inspections and a NCR).
2. For each file in scope: extract text natively where a text layer exists, otherwise OCR
   (`pytesseract`, 300 dpi render via `pymupdf`, correct language).
3. Extract candidate fields with their source `{path, page, snippet}`.
4. Cross-check suppliers against public web evidence via `web-router`; label each field
   `document-backed | web-backed | unverified` and record both when they disagree.
5. Detect the planted issues: website claims the documents contradict, expired
   certificates, inputs with unknown country of origin.
6. Emit records only with sources attached; queue anything uncertain for human approval.

## Judging (what to optimize)

Innovation 30% · working end-to-end demo 20% · usefulness to a real manufacturer 20% ·
trust and traceability 15% · clear demo and explanation 15%.

## Deliverables

Repo with README (setup, architecture diagram, models/services), a **published website**
with live demo, a 2–3 minute demo video, and a "what we'd build next" section.
