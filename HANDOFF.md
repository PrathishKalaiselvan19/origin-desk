# Frontend handoff

The frontend is the `web/` folder. It reads data from `web/public/artifacts/` and shows it.
Your job: connect your backend so the website shows your results, without changing the look.

## Read first
- `FRONTEND_REQUIREMENTS.md` — the data shape your backend must return, and the acceptance checklist.
- `DESIGN_NOTES.md` — how the UI looks and which files not to touch.
- Design canvas with the original mockups: https://claude.ai/artifact/StwxP2D5X4sU6vrRxcGcy1

## Setup
```
git clone https://github.com/PrathishKalaiselvan19/origin-desk.git
cd origin-desk
git checkout -b connect-backend
cd web
npm install
npm run dev
```
Open http://localhost:3000.

## Flask backend (our plan)
Do **not** rebuild the frontend. Run Flask on port 5000 and serve JSON in the shapes from FRONTEND_REQUIREMENTS.md §2:
```
GET /api/parts          -> ["AMB-220", "AMB-240"]
GET /api/review/<part>  -> Review
GET /api/dataroom       -> DataRoom
```
The Next.js app (branch `connect-flask`) reads from `http://localhost:5000` and falls back to the saved JSON files if Flask is not running.

## Two ways to connect
1. **Easiest:** your backend writes JSON files in the same shape into `web/public/artifacts/`
   (`review-<PART>.json`, `dataroom.json`, `inventory.json`, `pages/...`). No frontend code changes.
2. **Live API:** change only `web/lib/review.ts` and `web/lib/inventory.ts` to call your endpoints
   (listed in FRONTEND_REQUIREMENTS.md §1).

## Rules
- Work on the `connect-backend` branch, never directly on `main`.
- Do not edit any CSS file or anything in `web/components/`.
- Run the checklist at the bottom of FRONTEND_REQUIREMENTS.md before asking to merge.
- `git pull` before you start, commit small and often.

## Deadline
Merged and passing the checklist by **1:00 PM Sunday**, or we demo the current `main`.
