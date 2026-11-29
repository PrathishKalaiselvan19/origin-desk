# Origin Desk — hosted site (Vercel)

Static site, zero build step. It presents the REAL pipeline output:
`data/*.json` is copied from `out/` by `../make_site.py` (run it after the pipeline).

Pages:
- `index.html` — the desk: "Can AMB-220 ship duty-free under CUSMA?" — verdict, regional content
  estimate, to-dos, per-input proof table, HS decision (the planted 7326.90 vs 8431.39 conflict),
  approvals log. Part selector includes AMB-240 and the AMB-230 passport view.
- `passport.html` — the AMB-230 EU Digital Product Passport as the buyer sees it, with a QR that
  encodes this page's own public URL automatically once deployed.

## Deploy (2 minutes)

**Option A — CLI (easiest):**
```bash
cd site
npx vercel@latest deploy --prod      # first run opens a browser to log in; then takes ~40s
```
Copy the printed URL — the passport page's QR instantly encodes it.

**Option B — GitHub import (dashboard):**
1. Push the repo (site/ included).
2. vercel.com/new → import `Jacob-Freij/avonbrook-track2` → set **Root Directory = `site`** → Deploy.

## After the pipeline re-runs
```bash
.venv/bin/python run.py && .venv/bin/python make_site.py
```
then commit `site/data/` or redeploy — nothing else changes.

## Notes
- The live ingest experience (drop folder / zip, OCR, rebuild) intentionally stays in the local
  app — serverless hosting can't run it. This site is the evidence-linked readout of a real run.
- `data/` contains derived JSON only (fictional example data), not the source documents.
