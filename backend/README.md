# Avonbrook Track 2 pipeline — "Your Data, Working for You"
Manufacturing AI · K-Dub Hacks 2026 · Track 2

Turns the Avonbrook data room (193 files, deliberately messy) into two
deliverables, with every field traced to its source document and flagged for
human verification:

1. **CUSMA content tracker** for AMB-220 / AMB-240 (Brennick export lines) —
   per-input origin evidence map with gaps, risks and the HS-classification
   dispute surfaced for a human.
2. **Digital Product Passport** for AMB-230 (Lindqvist & Haag EU order) —
   QR-code page built on the buyer's own 12-field request, with honest
   open items.

## Run

```bash
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python run.py            # deterministic tier — works with zero API keys
.venv/bin/python run.py --llm     # + Spur GLM 5.3 upgrade pass (needs .env)
cp .env.example .env               # fill in SPUR_API_KEY / SPUR_BASE_URL for --llm
```

Outputs: `out/` (collections JSON + deliverables + pipeline report) and
`demo/` (self-contained static pages with an evidence copy — zip it, host it,
scan the QR).

## Web app (demo front door)

```bash
.venv/bin/python app.py                 # http://localhost:8877 (QR code on the page)
.venv/bin/python app.py --port 9000     # custom port
```

Drop files **or a whole folder** on the page (works from a phone via the QR, same
Wi-Fi; folder drops need Chrome/Edge/Safari on desktop, multi-select works
everywhere). The pipeline classifies each file, explains its relevancy in plain
words, cross-references part numbers against the evidence graph, and shows a
batch rollup: CUSMA evidence / EU Passport / ISO 9001 (Track 3) / supplier
certificates / engineering / scans-OCR-queue / duplicates / noise / PII.

**"Build certifications from this folder"** then runs the FULL pipeline over the
dropped folder — triage + OCR of scans → typed collections → CUSMA tracker +
AM-230 passport pages in `demo_ingest/` (~20s for the 193-file example room;
reproduces the same findings). The main `demo/` pages built from the complete
data room stay untouched for comparison — a nice before/after in the demo.

The Collections review tab lets a human flip `verified` on any record —
written to disk with reviewer name and timestamp, per the sponsor's
human-in-the-loop requirement. "Re-run full pipeline" rebuilds the default
corpus live in ~1s.

Any folder of messy documents works: `avonbrook/triage.py` builds the manifest
from scratch (macOS Vision OCR for scans when the helper venv exists, honest
"needs OCR" flags otherwise).


## Stages

| Stage | What | Where |
|---|---|---|
| 0-1 triage/OCR | fingerprint + bucketing of the 193 files, OCR of all scans/photos (done pre-build) | `~/Downloads/99_Misc_triage/` |
| 2 extraction | xlsx/EDI parsed in code; regex + optional LLM (GLM 5.3) for PDFs/emails | `avonbrook/extract.py`, `avonbrook/llm.py` |
| 3 graph | inputs→BOM→PO→invoice→cert joins; discrepancy engine (10 checks) | `avonbrook/graph.py` |
| 4-5 outputs | collections JSON, tracker + passport + QR page with source links | `avonbrook/output.py` |

## Design rules (from the sponsor FAQ)
- The company keeps its data: pipeline runs locally over one folder; nothing leaves the machine in deterministic mode; with `--llm` only text snippets are sent to the Spur gateway.
- Every value carries `source`, `confidence`, `verified=false` until a human flips it.
- Gaps are surfaced, never papered over: Unknown-origin inputs, open DPP fields, and the 10 discrepancy checks are the point, not an embarrassment.
