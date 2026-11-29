# Avonbrook Track 2 — Data Pipeline Design
*Sat Nov 28, 2026. Companion doc to the triage in `99_Misc_triage/` and the filtered set in `99_Misc_filter/`.*

## Decision: don't hand-filter. Build the triage stage you already have, then layer the model on top.

Hand-filtering 193 files burns your weekend, destroys the planted traps the
sponsors explicitly want solutions to *notice*, and gives judges nothing to see.
The safe version of "clear the irrelevant data" already exists now:
`99_Misc_filter/` buckets everything, with the noise parked-but-preserved and
excluded at the **index layer** (your corpus builder skips or redacts marked
files) rather than by deletion. Regenerate anytime: `python organize.py`.

The chain — five stages, three of them already done this morning:

| Stage | What | Status |
|---|---|---|
| 0 Normalize | unzip, raw untouched (`99_Misc_extract/`) |done |
| 1 Triage | fingerprint every file: type/size/md5/pages/sheets/textless/Fr, buckets, OCR queue (`profile.py`, `organize.py`) | done |
| 1b OCR | text for every scan/photo (`ocr_vision.py`, macOS Vision, free) | done (41 files) |
| 2 Classify+extract | per-file LLM record into typed collections | **build today** |
| 3 Link+resolve | inputs→BOM→PO→invoice→cert graph, dedupe/revisions, human `verified` flags | **build today** |
| 4 Derive outputs | CUSMA content tracker + DPP record, every field with source refs | **build tonight** |
| 5 Present | verify/approve UI + QR-code passport page | **build Sunday AM** |

## Stage 2 — the "collections" model (the heart of your chain)

One Python pass over the filtered corpus. **Parse structure in code where you
can; spend LLM tokens only where you must:**

- `.xlsx` → openpyxl direct (BOM/costing/registers are native data — never send these through a model).
- `.edi` → regex the X12 segments (810 invoice, 850 PO, 855 ack, 856 ASN are tiny files, fully machine-readable).
- `.pdf`/`.docx` with text, `.eml`, `.txt`/`.csv` → extracted text + a cheap LLM call.
- scans/photos → the OCR text sidecars from stage 1b (add a vision model later via event credits if needed).
- French-language files stay in the index with `language=fr` and a "deferred" extraction flag — do NOT drop them: Alumarel is the 6061-T6 aluminium supplier.

LLM call per file returns **strict JSON**:

```
{ doc_type, doc_no, doc_date, supplier_or_customer, country, product_refs[],
  currency, value_total, materials[], lot_or_heat_nos[], cert_refs[],
  language, confidence, source: {file, page},
  flags: [duplicate|revision|discrepancy|PII|stale|mystery] }
```

Collection schemas to define (typed, one per document kind — the deck's "same
kind across layouts/languages = one collection"): `Invoice`, `PurchaseOrder`,
`MillCert / MTR`, `SupplierCert` (CUSMA/ISO/CoC), `BOM`, `Drawing`, `Costing`,
`Email`, `TradeDoc` (EDI/broker/232/DPP drafts), `Noise`.

## Stage 3 — link the graph (this is the CUSMA tracker's actual engine)

- Dedupe: md5 identical (Equipment list ×2) → winner + history.
- Revisions: `rev2025` vs `rev2026-05`, drawing `RevB/RevC` + `ECN-26-003`, `INV-88412` vs `inv88412_R1_scan` — keep newest, park ancestors, note the lineage.
- Joins: BOM component item → PO number → invoice → packing list/MTR/lot.
- Every value carries `source file+page`, `confidence`, and `verified=false` until a human flips it in your UI (sponsor requirement, not garnish).

## Stage 4 — the two outputs

**(a) CUSMA content tracker** for the exported line (Brennick, US — their PO/EDI numbers are in `02_Sales/Brennick/` and `05_Trade/EDI/`):
per input, show **supplier, country, value, evidence links**; classify inputs by origin (CA Ridgeharbour/Bayline/Quillmont/Alumarel · MX Valdora · US Kestwood · **TW Jorvantek — the non-regional content your tracker must surface honestly**); suggest HS codes *with reasoning*, human confirms; compute rough regional content from `AMB_Series_Costing_2026.xlsx` (Material detail sheet); flag every gap.
Format to reproduce: `05_Trade/CUSMA/APW-CUSMA-2026-01_Certification_Brennick.pdf` — a completed certification of origin already in the data room. That, plus supplier-side certs (Kestwood 2026, Valdora 2026, Bayline declaration), *is* the requirements spec sitting inside the data itself.

**(b) Digital Product Passport** for AMB-230 (Lindqvist & Haag, EU): base your schema directly on the buyer's own words in `DPP_data_request_AMB-230_LH.eml` + the field list in `DPP_Data_Draft_AMB-230_Paul.xlsx` (`sheets=DPP fields`); note the follow-up email where the buyer challenges the draft (recycled content) — build the "show your evidence per field" pattern and that objection dissolves). Render: one JSON record → static page behind a QR code, every field linking to source doc(s).

## Recommended product line(s) — CONFIRMED from the data (was an inference in v1)
- **AMB-230 → DPP** for Lindqvist & Haag: buyer Johanna Ferber's 12-field request + Paul's 21-row draft = the complete field spec. Order: 400 units, LH-BE-2026-0311.
- **AMB-220 + AMB-240 → CUSMA** for Brennick: PO 4500012877 (700× AMB-220 + 600× AMB-240, $202,900, FCA Stratford) and the existing blanket cert APW-CUSMA-2026-01 covers exactly these two parts.
- One shared inputs/supplier/evidence index powers both (Alumarel 6061 plate appears in both stories, so cross-references are real). Full extracted spec: **REQUIREMENTS.md**.

## Corpus hygiene rules (index-layer exclusions — the governance demo point)
1. `07_EXTERNAL_NOT_AVONBROOK/` — your own FAQ/deck PDFs must never be indexed, or your RAG will quote the rulebook at judges.
2. `05_NOISE_PARKED/HR_export_...DO_NOT_SHARE.xlsx` — PII: never ingest, never show. Saying this out loud in the demo is free points.
3. `06_DISCONTINUED_HISTORY/` — HTX-90 is 2019 history; exclude from "current products" answers.
4. Personal files (hockey, lunches, party) — excluded, but *listed* in the manifest with reasons; "noticed and parked" is the story.

## Traps to date (keep this list in the demo)
1. md5-identical `Copy_of_Equipment_List_2026.xlsx` at root.
2. Revision pairs: Fiche technique 6061-T6 rev2025 vs rev2026-05; capability statements; AMB-220 RevB/RevC (explained by ECN-26-003); WPDS-07 native vs scanned shop copy.
3. Possible Ridgeharbour double payment: `INV-88412` + `inv88412_R1_scan` + the sticky-note txt — check `AP_Invoice_Register_2026.xlsx`.
4. Jorvantek (Taiwan) inputs vs CUSMA content — the honest-gap centerpiece.
5. The truncated `ty/` folder (misnamed "06_Quality") — the "weird file names" promise, literally delivered.
6. Quality Manual `v0-1_FINAL` while v0-2/v0-3 DRAFTs exist (Track 3's version-control trap).
7. Alumarel's ISO cert is a scan; their ISO renewal was *postponed* (letter PDF) — supplier-qualification risk that feeds both tracks.
8. Harrowgate: OTD below target, CAR-26-011 overdue, flaking photos — live-quality signal (Track 3 overlap).
9. Trade current-events layer: Section 232 metals, Canada counter-surtax (8 Sep 2026), Section 338 broker bulletin — why CUSMA evidence suddenly matters to Brennick ("DONT PANIC" email).
10. Mystery files resolved by OCR: `Screenshot_2026-08-25.png` = news clipping "U.S. 50% tariffs on listed Canadian goods take effect" (Aug 25, 2026) — trade-shock context, keep. `scan0001.pdf` = no legible text (photo-like) — remains flagged as unidentified.
11. **HS/HTS disagreement**: the existing cert says **7326.90**; Brennick's PO, EDI-850 and CUSMA-request email all say **8431.39** and asked Avonbrook to confirm. Nobody did.
12. **DPP mass conflict**: Paul's draft says 1.24 kg; the AMB-230 spec sheet and engineering BOM both say 1.42 kg. The buyer would notice.
13. **304 stainless origin**: engineering BOM says South Korea; Kelsey's tracker draft guesses "Canada?"; the OCR'd MTR photo (heat 2K4417) proves "Melted and manufactured in Republic of Korea". OCR of a photo settling a contradiction — best pipeline demo moment.
14. **Stale ERP BOM**: `ERP_BOM_Export_AMB-220_RevB.csv` still lists `HW-M12-BOLT-OLD` at Rev B from 2025, while engineering moved to Rev C bolts (ECN-26-003 → Kestwood) in Feb 2026 ("ERP BOM update pending"). Certifying off the ERP export = wrong data.
15. The website (`avonbrook.fabieworks.com`) is a separate source that *disagrees with these documents by design* — cross-checking website vs invoices vs certificates is a listed "spark".

## French (deferred, per your call)
Leave files in the index with `language=fr`; add an FR extraction pass later. The
6061-T6 datasheet and supplier certs for your main aluminium supplier are
French-only, so the *defer* decision should be visible in your data model
(`language`, `extraction_status`), not an invisible gap.
