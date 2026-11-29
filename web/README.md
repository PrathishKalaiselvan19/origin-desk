# AMB-220 · CUSMA evidence review

The demo surface for Track 2. One page that shows a trade compliance officer every field of
a CUSMA certification of origin for part **AMB-220**, the status of each field, and the exact
document, page and region that each value came from.

Everything on the page is rendered from one artifact: `public/artifacts/review.json`.
Nothing is fetched at runtime. The page is prerendered as static HTML at build time.

## Run it

```bash
cd web
npm install
npm run dev          # http://localhost:3000
```

```bash
npm run build        # type-checks and prerenders; must exit 0
npm start            # serves the production build on :3000
```

Node 20+ is required (built on Node 26, Next 16.4, React 19.3).

## Deploy it

The app is fully static. No environment variables, no server, no database.

```bash
cd web
npx vercel deploy --prod
```

Vercel detects Next.js. Any static host works too: `npm run build` writes a self-contained
app to `.next/`, and `npm start` serves it. If you deploy by hand, upload `public/` as well —
it holds the evidence images the page references by path.

## The data

```
web/public/artifacts/
  review.json      the only input: summary, sections, rows, sources
  facts.json       raw extracted facts (not rendered; kept with the dataset)
  text/            per-document extracted text
  pages/           page renders referenced by source.image
```

`review.json` is read from disk at build time in `lib/review.ts` (a Server Component), so the
bundle and the served images can never drift apart. The reader validates the shape and throws a
descriptive error rather than rendering a half-empty screen.

To refresh the screen after the pipeline re-runs, copy the artifacts in again:

```powershell
Copy-Item -Recurse -Force "C:\Projects\Track 2\artifacts\*" "C:\Projects\Track 2\web\public\artifacts\"
npm run build
```

The page's "Generated" stamp is `generated_at` from the JSON. Nothing reads the clock during
render, so the prerender never produces a hydration mismatch.

## Structure

```
app/
  layout.tsx          metadata, dark color-scheme
  page.tsx            Server Component: reads the artifact, renders ReviewScreen
  globals.css         the whole design system (no CSS framework)
  icon.svg            favicon
components/
  ReviewScreen.tsx    app bar, summary bar, needs-a-decision strip, section nav
  SectionBlock.tsx    section chrome; switches between a table and repeat groups
  FieldTable.tsx      the five-column table shell
  FieldRow.tsx        one field: value, chip, evidence count, disclosure button, panel
  GroupSection.tsx    one collapsible input block for `repeat_group` sections
  Provenance.tsx      the expanded panel: every source, its quote, its page or cell
  StatusChip.tsx      status, encoded four ways
  Chevron.tsx         the only icon
lib/
  types.ts            the artifact's shape
  review.ts           server-only reader + validator
  format.ts           pure display helpers (no I/O, no clock)
```

## Behaviour worth knowing

- **Disclosure controls are real buttons.** Each carries `aria-expanded` and `aria-controls`;
  the controlled region is always in the DOM, so the reference never dangles. `Esc`-free,
  keyboard-operable, no click-outside traps.
- **Status is never colour alone.** Each chip carries a word, a glyph and a border style
  (solid for settled, dashed for unsettled), plus a quiet rail on the row.
- **Evidence images** use the source's `bbox` `[x0, y0, x1, y1]`, normalised 0–1, positioned
  over the rendered page image. Sources that recorded a page but no region still show the page
  and say so in the caption.
- **Spreadsheet sources** replace the image with a `Sheet / Cell / Value` table whose value is
  read from the tail of the quoted snippet.
- **Repeat groups** open one input at a time. The first is open on arrival, and every header
  carries its own field and gap counts so a closed group still tells you whether it is weak.
- **Mobile** never scrolls the page horizontally. Tables scroll inside their own container,
  and an open provenance panel is pinned to the viewport width so its text is never clipped.

## Design

Dark, dense, one accent. The palette is eight neutrals plus four status hues; type is a system
grotesque for prose and a monospace for anything machine-extracted, with tabular numerals. No
gradients, no hero, no marketing copy. The point of the screen is to make disagreement and
absence visible at a glance, then one click away from proof.
