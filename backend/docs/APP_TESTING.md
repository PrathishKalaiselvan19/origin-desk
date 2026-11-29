# The app — what it does & how to test it
*Sat Nov 28, 2026 · v2cb03bd · http://localhost:8877*

## What it can do right now

**Front door — drop anything**
- Drop single files, many files, or a **whole folder** (desktop Chrome/Edge/Safari; phones use multi-select)
- Every file is classified into a category **with a plain-words relevancy verdict**: who the supplier is, which AMB inputs it evidences (cross-referenced live against the BOM graph), or why it's noise
- Categories: supplier invoice · certification of origin · **origin declaration - REFUSAL** (the Bayline trap gets its own label) · mill cert/MTR · EU DPP document · quality doc (Track 3) · supplier certificate/declaration · BOM/engineering · trade compliance doc · noise-parked · **PII - governance** · image/scan (OCR queue)
- **Duplicates flagged by checksum** against the corpus ("duplicate of …" with the original path)
- Scans and photos OCR'd on the fly (macOS Vision helper) — a mill-cert *photo* reads out as an MTR with supplier and heat number
- French docs run through the same rules and get an FR flag (extraction deferred per your call — visible, not a silent gap)
- Files you drop are staged server-side, preserving folder structure

**Batch rollup — the "sorted into" view**
- After a big drop, a chip row shows where everything landed: *CUSMA evidence · Origin proof · Supplier certificates — both tracks · EU Product Passport · ISO 9001 (Track 3) · Engineering BOM · Context · Scans—OCR queue · Duplicates · Noise · PII* — click any chip to filter the list
- Verdicts for the categories the organizers praised: noise is parked **and explained**, relevant data is highlighted **and told why**

**"Build certifications from this folder"**
- Runs the whole pipeline cold on whatever you dropped: fresh triage manifest → OCR of scans → typed collections → 10-check discrepancy engine → generates the CUSMA tracker + AMB-230 passport pages into `demo_ingest/`
- Verified on the full 193-file data room: **~20 s, 28 scans OCR'd, 10/10 discrepancy checks, 59/59 evidence links resolve**
- The original `demo/` pages (built from the full data room) stay untouched beside it — built-in before/after

**Collections review — the human loop**
- Browse all 153 records across 12 collections, text-filterable
- Flip a `verified` toggle → written to disk with **reviewer name + timestamp** (the sponsor-required hand-off, made visible)
- "Mark reviewed" on dropped files too

**Demo pages (served by the app)**
- `/demo/amb230_passport.html` — AMB-230 Digital Product Passport behind a QR: 9 fields done with per-field source links, 5 open items stated honestly (recycled content needs lot-level values, cast country pending FR datasheet…)
- `/demo/cusma_tracker.html` — AMB-220 (clean) vs AMB-240 (**74% of material cost unknown/non-CUSMA: Bayline gusset + Jorvantek Taiwan**), HS-code conflict, INV-88412 double payment, all with evidence links

**Under the hood**
- Fully deterministic (no API key needed, nothing leaves the machine); `.env` + `SPUR_API_KEY` enables the optional GLM 5.3 tier via `run.py --llm` (CLI — not yet wired into the web app's build button)
- Repo is self-contained for judges: mount any Avonbrook folder, same results

## How to test it (≈10 minutes)

Start it: `cd ~/Downloads/avonbrook-pipeline && .venv/bin/python app.py` → open **http://localhost:8877**.

| # | Do this | Expect |
|---|---|---|
| 1 | Drop `03_Purchasing/Ridgeharbour/INV-87990.pdf` | "invoice", supplier Ridgeharbour (Hamilton ON), parts RM-STL-* → AMB-210/220/240 |
| 2 | Drop `Bayline_Supplier_Declaration_May2026.pdf` | **"origin declaration - REFUSAL"** — the honest-gap centerpiece |
| 3 | Drop `Kestwood_CUSMA_Certification_2026.pdf` | "certification of origin", Brennick context, parts AMB-220/240 |
| 4 | Drop `MTR_2K4417_304_SS.jpg` (a photo!) | "mill certificate / MTR" with an **OCR'd** chip — Vision read the photo |
| 5 | Drop `DPP_data_request_AMB-230_LH.eml` | "EU DPP document", Lindqvist & Haag identified |
| 6 | Drop `QP-02_Internal_Audit_DRAFT_v0-1.docx` | "quality document (Track 3)" — one document, two tracks |
| 7 | Drop `Copy_of_Equipment_List_2026.xlsx` | "duplicate of 01_Company/Equipment/Equipment_List_2026.xlsx" (checksum) |
| 8 | Drop `Fantasy_Hockey_Pool_2025-26.xlsx`, then `HR_export_contacts_DO_NOT_SHARE.xlsx` | "noise - parked" then **"PII - GOVERNANCE"** with the never-ingest explanation |
| 9 | Drag the **whole `99_Misc_extract` folder** onto the dropzone | progress bar (~2-3 min: 23 photos get OCR'd), then the full "sorted into" rollup — click the chips |
| 10 | Click **"Build certifications from this folder"** | ~20-30 s; then open the built passport + tracker links from the green box — numbers should match the originals (74% AMB-240 risk, 10 discrepancies, INV-88412) |
| 11 | Collections tab → filter `Bayline` → flip a `verified` toggle | label turns green; refresh → still verified; `out/verified.json` has your name + timestamp |
| 12 | Phone, same Wi-Fi: scan the QR (top-right) | App loads mobile-friendly; multi-select a few files → same verdicts |
| 13 | Drop `99_Misc.zip` (the original 18.9 MB archive) on the dropzone | Browser unpacks it locally (JSZip) — progress bar runs over the 193 contained files; rollup appears; inbox stages the full tree |
| 14 | Click **"choose a folder…"** and pick `99_Misc_extract` | Same as dragging the folder — no per-file selecting, subfolders included |
| 15 | Re-drop a file that's already in the corpus (e.g. `INV-87990.pdf`) | "recognized — already in corpus" chip, NOT a duplicate flag |
| 16 | Drop a real duplicate (`Copy_of_Equipment_List_2026.xlsx`) | "duplicate of 01_Company/Equipment/Equipment_List_2026.xlsx" (checksum match on a *different* path) |

## Known limits (have these ready for Q&A)
- Folder *drag* doesn't work on iOS Safari (multi-select and **zip uploads** do) — desktop drag is the demo path
- Encrypted or corrupt zips are reported per-file with a clear error, not silently dropped
- Zips unpack in the browser first (JSZip, vendored locally — no CDN needed on venue Wi-Fi); the server accepts raw zips too (API/curl)
- Zip safety: nested zips to depth 3, 2,000 files / 600 MB extraction caps, zip-slip path sanitization
- Office files (xlsx/docx) are zip containers internally and are parsed as documents — never unpacked
- French files are classified and FR-flagged but not extracted (deferred; the DPP cast-country field honestly says "pending FR datasheet")
- The GLM 5.3 tier is CLI-only (`run.py --llm` with `.env`); the app runs deterministic
- A full-folder drop takes a few minutes because each photo is genuinely OCR'd — that's the feature, narrate it
- During a drop, the staged inbox accumulates; "Build" always uses the latest staged set — drop once, build as many times as you like
- Un-tested-so-far: a fresh `git clone` on another machine (works in principle: venv → requirements → app.py → drop folder → build; worth one dry run tomorrow morning if you have 15 min)
