# Origin Desk

<p align="center">
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js_16-000000?style=for-the-badge&logo=nextdotjs&logoColor=white">
  <img alt="React 19" src="https://img.shields.io/badge/React_19-087EA4?style=for-the-badge&logo=react&logoColor=white">
  <img alt="TypeScript" src="https://img.shields.io/badge/TypeScript-3178C6?style=for-the-badge&logo=typescript&logoColor=white">
  <img alt="Node.js" src="https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white">
</p>

<p align="center">
  <img alt="Python 3.12" src="https://img.shields.io/badge/Python_3.12-3776AB?style=for-the-badge&logo=python&logoColor=white">
  <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-009688?style=for-the-badge&logo=fastapi&logoColor=white">
  <img alt="Flask" src="https://img.shields.io/badge/Flask-000000?style=for-the-badge&logo=flask&logoColor=white">
  <img alt="MCP" src="https://img.shields.io/badge/MCP-1C1C1C?style=for-the-badge&logo=modelcontextprotocol&logoColor=white">
</p>

<p align="center">
  <img alt="Tesseract OCR" src="https://img.shields.io/badge/Tesseract_OCR-5A6B7C?style=for-the-badge">
  <img alt="pandas" src="https://img.shields.io/badge/pandas-150458?style=for-the-badge&logo=pandas&logoColor=white">
  <img alt="pytest" src="https://img.shields.io/badge/pytest-0A9EDC?style=for-the-badge&logo=pytest&logoColor=white">
  <img alt="GitHub Actions" src="https://img.shields.io/badge/GitHub_Actions-2088FF?style=for-the-badge&logo=githubactions&logoColor=white">
</p>

<p align="center"><em>Built for K-Dub Hacks 2026, Track 2, "Your Data, Working for You", on the Avonbrook Precision Works dataset from FEWA Group.</em></p>

Origin Desk reads a manufacturer's document room and tells you whether a part qualifies for duty-free shipping under CUSMA. Every answer links to the page it came from. A person approves every decision.

---

## Contents

- [The Problem](#the-problem)
- [What Origin Desk Does](#what-origin-desk-does)
- [Field Status](#field-status)
- [Results for AMB-220](#results-for-amb-220)
- [Human Approval](#human-approval)
- [Design Choices](#design-choices)
- [Architecture](#architecture)
- [Project Structure](#project-structure)
- [Run It](#run-it)
- [Demo Limits](#demo-limits)

---

## The Problem

> In 2024, only 38% of U.S. imports from Canada entered under CUSMA, while the duty-free list covered about 94% of Canadian exports. Exporters skip the claim because proving origin takes hours of paperwork. Estimates put the cost of rules-of-origin paperwork at 2 to 5% of trade value.

## What Origin Desk Does

- **Reads** 193 files: PDFs, scans, Excel, Word, email, EDI and photos, in English and French.
- **Gives** one verdict per part, such as `NOT YET` for AMB-220, with the reasons listed.
- **Traces** each input to its supplier and country of origin.
- **Flags** documents in disagreement and picks no winner. Example: three documents list HS 7326.90 and two purchase orders list 8431.39.
- **Suggests** an HS code with a reason, then waits for a person to confirm it.
- **Turns** each gap into a to-do item, with a draft email to the supplier.
- **Publishes** a public Digital Product Passport for each part, behind a QR code. Every row opens its source document.

## Field Status

| Status | Meaning |
| :-- | :-- |
| **Confirmed** | At least one document backs the value, and no source disagrees. |
| **Conflicting** | Sources disagree. Origin Desk shows both and picks neither. |
| **Inferred** | The value appears with no working paper behind it. |
| **Missing** | No document in scope supplies the value. |

## Results for AMB-220

**95 fields reviewed:**

| Field status | Count |
| :-- | --: |
| Confirmed | 78 |
| Conflicting | 2 |
| Inferred | 1 |
| Missing | 14 |

**5 of 7 inputs have origin proof.**

## Human Approval

- Only an **Approver** confirms an HS code. A **Viewer** sees the record and changes nothing.
- Each decision goes into an approvals log with the time, the person and the change. Undo adds a new entry and keeps the old one.
- The passport shows "Pending confirmation" until an Approver signs off.

## Design Choices

- The engine reads a **schema file**. CUSMA origin is the first schema. A new assurance regime needs a new schema file and no change to the engine.
- The dataset contains no input costs. Origin Desk shows **proof coverage** in place of an invented content percentage.
- Documents stay in the company's own folder. The site reads pre-built files, with **no database and no outside service**. QR codes generate in the browser.

## Architecture

`Data/Avonbrook` (193 files) flows through five steps:

```mermaid
flowchart LR
    D["Data/Avonbrook<br/>193 files"] --> S1["1. Ingest"]
    S1 --> S2["2. Extract"]
    S2 --> S3["3. Normalize"]
    S3 --> S4["4. Map"]
    S4 --> S5["5. Render"]
    S5 --> A["review.json<br/>facts.json<br/>page images"]
    A --> W["web<br/>Next.js review site<br/>+ product passport"]
    A --> M["mcp_server<br/>buyer's AI agent"]
```

| Step | What happens |
| :-- | :-- |
| **1 · Ingest** | Text and word boxes per page, OCR for scans only, cached by file hash. |
| **2 · Extract** | Rules for structured documents, an LLM for prose and scans. |
| **3 · Normalize** | Countries to ISO codes, 6 and 8 digit HS codes, percentages, EDI dates. |
| **4 · Map** | Facts to schema fields, with one status per field. |
| **5 · Render** | Page images with a highlight box for each source. |

The pipeline writes `review.json`, `facts.json` and page images. Two interfaces read them:

| Interface | What it is |
| :-- | :-- |
| **`web`** | The review site and the product passport, built with Next.js. |
| **`mcp_server`** | Answers "does this part qualify" with evidence, for a buyer's AI agent. |

## Project Structure

```text
origin-desk/
├── pipeline/                    The five-step engine
│   ├── ingest.py                Text and word boxes per page, OCR for scans, hash cache
│   ├── extract_rules.py         Deterministic parsers for spreadsheets and EDI
│   ├── normalize.py             ISO countries, 6/8 digit HS codes, percentages, EDI dates
│   ├── map.py                   Facts to schema fields, one status per field
│   ├── evidence.py              Page renders plus the highlight box for each source
│   └── run.py                   Entry point: writes artifacts/facts.json and review.json
│
├── schemas/
│   └── cusma_origin.json        The CUSMA origin schema the engine reads
│
├── artifacts/                   Pipeline output: facts.json, review-*.json, pages/
│
├── web/                         Next.js review site and public product passport
│   ├── app/                     Routes: /[part], /passport/[part], /admin
│   ├── components/              Field rows, provenance panel, status chips, desk shell
│   ├── lib/                     Artifact readers, types, formatting, i18n, session
│   └── public/artifacts/        The artifact copy the site reads at build time
│
├── backend/                     Flask demo app plus the full pipeline over a dropped folder
│   ├── avonbrook/               Triage, extract, graph, LLM upgrade, output
│   ├── static/                  Upload and collections review UI
│   ├── site/                    Static tracker and passport pages
│   └── demo/                    Pre-built AMB-230 pages and QR code
│
├── mcp_server/
│   └── server.py                MCP server: "does this part qualify", with evidence
│
├── eval/
│   └── golden.json              Must-pass assertions
│
├── tools/
│   ├── inventory.py             Build Data/_inventory.json from the data room
│   ├── export_inventory.py      Export a public-safe list to web/public/artifacts/
│   └── score.py                 Score the pipeline against eval/golden.json
│
├── tests/                       pytest suite for normalize and map
├── .github/workflows/ci.yml     Tests, optional golden score, artifact upload
└── requirements.txt             Python 3.11-3.13
```

`Data/` is not in this repo. See [Run It](#run-it).

## Run It

This repo does not include the dataset. Get `Data/` from the K-Dub Hacks organizers and place it in the project root. The website runs without it.

### Website

```bash
cd web
npm install
npm run dev
```

Open <http://localhost:3000>. Pages: `/amb-220`, `/amb-240`, `/passport/amb-220`, `/passport/amb-240`.

### Pipeline

With `Data/` in place:

```bash
py -3.12 -m venv .venv
.venv\Scripts\python.exe -m pip install -r requirements.txt
.venv\Scripts\python.exe pipeline\run.py --part AMB-220
```

### Tests

```bash
.venv\Scripts\python.exe -m pytest tests\ -q
```

## Demo Limits

- Sign-in uses a demo picker with no password.
- Decisions save in the browser where you make them.
- Dropped files join a queue. The pipeline processes them in a separate run.

---

<p align="center"><sub>Built on the fictional Avonbrook Precision Works (Example) Inc. dataset. No real company data appears in this project.</sub></p>
