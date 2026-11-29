# Demo script — 2 minutes 45 seconds

Record against the running site (`cd web; npm start`) with `review.json` built for
**AMB-220**. Keep the pipeline terminal visible for one cut.

---

### 0:00 — The problem, in one sentence

> "This shop has 193 files — invoices, mill certificates, French spec sheets, phone
> photos of certificates — and one question from its biggest customer: does this part
> qualify under CUSMA? Today someone answers that by hand, every time."

Show the data room tree for three seconds. Do not scroll it all.

### 0:20 — Ask the agent

Cut to the terminal:

```
.venv\Scripts\python.exe pipeline\run.py --part AMB-220
```

> "The tool doesn't fill in a form. It reads the evidence, then tells us what it can prove."

### 0:35 — The answer is 'not ready'

Cut to the site summary bar.

> "Eight required fields fail. Not because the model is unsure — because the documents
> actually disagree, or the document doesn't exist."

### 0:50 — The conflict

Expand **HS tariff classification**.

> "The customer's purchase order says 8431.39. The certificate, the invoice and the metal
> declaration all say 7326.90. Four documents, two answers. We show both, with the page."

Click a source → page image appears with the region highlighted. Hover the highlight.
This is the moment that earns the trust score — do not rush it.

### 1:20 — The inference

Expand **Origin criterion**.

> "The certificate says 'B'. We mark it inferred: there is no rule analysis, no cost
> roll-up, nothing in the folder that proves it. A person has to sign that off."

### 1:40 — The trap

Switch part to **AMB-240**, open the gusset input row, **Origin**.

> "The tracker says 'Canada?'. With a question mark. We refuse it — a hedged value isn't
> evidence — and we quote it back so the officer sees exactly what was rejected."

Then **melt / cast**: `missing`, because the distributor's own declaration says
"various / unknown — distributor stock".

### 2:05 — The generality

Open `schemas/cusma_origin.json` next to `schemas/eu_dpp.json`.

> "The engine has no idea what CUSMA is. These are just field lists. Swap the file and the
> same pipeline reviews an EU Digital Product Passport. Same evidence, different form."

### 2:25 — What we'd build next

> "Right now the officer approves each field. Next: write that approval back as a signed
> decision with the evidence hash, so the next review starts from consent — and re-run on
> every new invoice so only the changes surface."

---

## If something breaks on stage

- The site is pre-computed: it works with Wi-Fi off. Say so, and it becomes a feature.
- Fall back to `artifacts/review.json` in an editor if the UI misbehaves.
- The MCP server answers the same question in one call:
  `answer_origin_question('AMB-220')` → `NOT_READY`, blocking fields listed.

## Numbers to quote accurately

| Claim | Verified value |
|---|---|
| Files in the data room | 193 |
| Files needing OCR | 41 (18 image-only PDFs, 20 JPG, 3 PNG) |
| French documents | 9 |
| Fields reviewed per part | 95 (AMB-220) / 117 (AMB-240) |
| AMB-220 result | 78 confirmed · 2 conflicting · 1 inferred · 14 missing |
