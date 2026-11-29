Origin Desk

Origin Desk reads a manufacturer's document room and tells you whether a part qualifies for duty-free shipping under CUSMA. Every answer links to the page it came from. A person approves every decision.

Built for K-Dub Hacks 2026, Track 2, "Your Data, Working for You", on the Avonbrook Precision Works dataset from FEWA Group.


THE PROBLEM

In 2024, only 38% of U.S. imports from Canada entered under CUSMA, while the duty-free list covered about 94% of Canadian exports. Exporters skip the claim because proving origin takes hours of paperwork. Estimates put the cost of rules-of-origin paperwork at 2 to 5% of trade value.


WHAT ORIGIN DESK DOES

• Reads 193 files: PDFs, scans, Excel, Word, email, EDI and photos, in English and French.

• Gives one verdict per part, such as NOT YET for AMB-220, with the reasons listed.

• Traces each input to its supplier and country of origin.

• Flags documents in disagreement and picks no winner. Example: three documents list HS 7326.90 and two purchase orders list 8431.39.

• Suggests an HS code with a reason, then waits for a person to confirm it.

• Turns each gap into a to-do item, with a draft email to the supplier.

• Publishes a public Digital Product Passport for each part, behind a QR code. Every row opens its source document.


FIELD STATUS

• Confirmed: at least one document backs the value, and no source disagrees.

• Conflicting: sources disagree. Origin Desk shows both and picks neither.

• Inferred: the value appears with no working paper behind it.

• Missing: no document in scope supplies the value.


RESULTS FOR AMB-220

• 95 fields reviewed.

• 78 confirmed, 2 conflicting, 1 inferred, 14 missing.

• 5 of 7 inputs have origin proof.


HUMAN APPROVAL

• Only an Approver confirms an HS code. A Viewer sees the record and changes nothing.

• Each decision goes into an approvals log with the time, the person and the change. Undo adds a new entry and keeps the old one.

• The passport shows "Pending confirmation" until an Approver signs off.


DESIGN CHOICES

• The engine reads a schema file. CUSMA origin is the first schema. A new assurance regime needs a new schema file and no change to the engine.

• The dataset contains no input costs. Origin Desk shows proof coverage in place of an invented content percentage.

• Documents stay in the company's own folder. The site reads pre-built files, with no database and no outside service. QR codes generate in the browser.


ARCHITECTURE

Data/Avonbrook (193 files) flows through five steps:

1. Ingest: text and word boxes per page, OCR for scans only, cached by file hash.

2. Extract: rules for structured documents, an LLM for prose and scans.

3. Normalize: countries to ISO codes, 6 and 8 digit HS codes, percentages, EDI dates.

4. Map: facts to schema fields, with one status per field.

5. Render: page images with a highlight box for each source.

The pipeline writes review.json, facts.json and page images. Two interfaces read them:

• web: the review site and the product passport, built with Next.js.

• mcp_server: answers "does this part qualify" with evidence, for a buyer's AI agent.


RUN IT

This repo does not include the dataset. Get Data/ from the K-Dub Hacks organizers and place it in the project root. The website runs without it.

Website:

cd web

npm install

npm run dev

Open http://localhost:3000. Pages: /amb-220, /amb-240, /passport/amb-220, /passport/amb-240.

Pipeline, with Data/ in place:

py -3.12 -m venv .venv

.venv\Scripts\python.exe -m pip install -r requirements.txt

.venv\Scripts\python.exe pipeline\run.py --part AMB-220

Tests:

.venv\Scripts\python.exe -m pytest tests\ -q


DEMO LIMITS

• Sign-in uses a demo picker with no password.

• Decisions save in the browser where you make them.

• Dropped files join a queue. The pipeline processes them in a separate run.


Built on the fictional Avonbrook Precision Works (Example) Inc. dataset. No real company data appears in this project.
