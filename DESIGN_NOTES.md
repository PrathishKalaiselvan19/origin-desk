# Origin Desk — Design Notes

How the frontend looks, so it stays identical when you test a new backend.

## 0. The one rule

**The look lives entirely in `web/`.** A new backend changes data, not design. Keep these files untouched and the UI looks the same:

```
web/app/globals.css               tokens, base styles, evidence list
web/app/desk.css                  desk, sidebar, cards, to-do, HS card, admin
web/app/mobile.css                phone layout (< 700px)
web/app/passport/[part]/passport.css
web/app/layout.tsx                fonts
web/components/**                 all markup
```

If the new backend returns the shapes in `FRONTEND_REQUIREMENTS.md`, nothing visual changes. If a screen looks wrong after the swap, the data is wrong, not the CSS.

The design canvas (https://claude.ai/artifact/StwxP2D5X4sU6vrRxcGcy1) holds the original mockups. The **built app is the source of truth** where they differ; see §8.

---

## 1. Look in one line

Deep indigo sidebar, light grey workspace, flat white cards with thin borders, one orange accent, rounded Nunito type, tight 4px corners. Calm and plain; no gradients, no heavy shadows, no emoji.

---

## 2. Colour tokens (`globals.css` `:root`)

| Token | Hex | Use |
|---|---|---|
| `--brand` | `#322A55` | Sidebar, primary buttons, selected tabs, mono marks |
| `--brand-2` | `#3B3263` | Sidebar raised blocks (selects, user card) |
| `--brand-line` | `#4A4176` | Borders inside the sidebar |
| `--brand-ink-2` | `#D7D3EA` | Sidebar secondary text |
| `--brand-ink-3` | `#B9B3D3` | Sidebar muted text |
| `--accent` | `#F0A63A` | Logo square, heading bars, Choose files, highlight boxes, current-item bar |
| `--accent-wash` | `rgba(240,166,58,.16)` | Fill inside evidence highlight boxes |
| `--bg` | `#ECEBEF` | Page background |
| `--bg-raised` / `--panel-2` | `#F6F5F9` | Drop zone, selected rows, doc previews |
| `--panel` | `#FFFFFF` | Cards |
| `--line` | `#EEEDF2` | Row dividers inside cards |
| `--line-strong` | `#DEDBE7` | Card borders |
| `--ink` | `#221E33` | Body text |
| `--ink-2` | `#5C5772` | Secondary text |
| `--ink-3` | `#6F6A86` | Muted labels |

**Status colours** (text / border / background):

| Status | Text | Line | Background | Label |
|---|---|---|---|---|
| Confirmed / proven (`--ok`) | `#2E6F35` | `#B9DCBB` | `#EAF5EA` | Confirmed, Proven |
| Conflicting / not proven / NOT YET (`--bad`) | `#A3471A` | `#F0C3A6` | `#FCE6D6` | Conflict, Not proven |
| Inferred (`--warn`) | `#7A5A0C` | `#E6CF86` | `#FBEFCB` | Inferred |
| Missing (`--none`) | `#5C5772` | `#CFCBDD` (dashed) | `#F6F5F9` | Missing |

Sidebar "done" step: green `#7BC67E` circle, check icon in white.

---

## 3. Type

- **Sans:** Nunito (400, 600, 700, 800) via `next/font/google`, variable `--font-nunito`.
- **Mono:** JetBrains Mono, variable `--font-jetbrains`. Used for part numbers, HS codes, file names, counts. `font-variant-numeric: tabular-nums`.
- Base size 14px. Page title ~27px / 700. Card headings 16px / 700. Big numbers 28–30px / 800. Small labels 12–13px, uppercase with letter-spacing for table headers.
- Page titles carry a **4px orange left bar** (`border-left: 4px solid var(--accent)`, 14px padding).

---

## 4. Shape and depth

- **Radius:** 4px on cards, buttons, inputs, drop zone, logo square. 2–3px on badges and highlight boxes. Only step circles and status dots are round.
- **Borders over shadows:** cards use `1px solid var(--line-strong)`. Shadows only on floating things: the onboarding bubble (`0 10px 28px rgba(34,30,51,.35)`).
- **Drop zone:** `2px dashed #8C84B5` on `--bg-raised`.
- **Current / selected row:** 4px orange left border plus `--bg-raised` fill.

---

## 5. Layout

- **Desktop:** fixed indigo sidebar ~260–280px, content column with ~28–36px padding, 22px gap between sections.
- **Answer cards:** 3-column grid, 14px gap.
- **Tables** sit in white cards and scroll sideways inside their card, never the page.
- **Breakpoints:** 1100px (evidence/HS columns tighten), 900px (multi-column → fewer columns), **699px** (`mobile.css`: sidebar → top header with step dots, cards stack, tables → cards, evidence opens full-screen).
- **Passport:** mobile-first single column, indigo header, white row cards, QR in the footer.

---

## 6. Copy and tone

- Plain language for a shop's sales/estimating manager, not a customs expert.
- The title is a question: "Can AMB-220 ship duty-free under CUSMA?"
- Verdicts: **NOT YET** (never "fail"). Inputs: **Proven / Not proven / Being verified**.
- HS: "We suggest, you decide". Always note it is not a customs ruling.
- Document text (snippets, values) is shown **as written**, never translated; EN/FR switches UI labels only.

---

## 7. Components

Sidebar `desk/Sidebar.tsx` · Drop zone `desk/DropZone.tsx` · Answer cards `desk/PartView.tsx` · To-do `desk/TodoList.tsx` · Inputs `desk/InputsTable.tsx` · HS card `desk/HsDecision.tsx` · Approvals `desk/ApprovalsLog.tsx` · Evidence `FieldRow.tsx`, `Provenance.tsx`, `SourceDetail.tsx`, `desk/EvidenceSheet.tsx` · Onboarding `desk/Onboarding.tsx` · Sign-in `desk/SignIn.tsx` · Passport `passport/PassportView.tsx` · Admin `admin/AdminView.tsx`.

---

## 8. Where the built app differs from the mockups (keep the app's version)

| Mockup | Built app | Why |
|---|---|---|
| "North American content [XX]%" | "Inputs with origin proof x / y" | No cost data exists |
| "Value $[cost]" column | "Evidence on file" | Same reason |
| "Approved by Avonbrook" on passport | "Draft · N of M fields backed by documents" | Nothing signed off yet |
| "Rev C", "Finish" rows | Removed / "Customer part no." | Not in the data |
| 3 to-dos | Built from data (4 for AMB-220) | Data-driven |
| Mobile "Take photo" | Removed | Too slow |

---

## 9. Check the look after a backend swap

1. Run both versions side by side: `main` on port 3000, your branch on 3001 (`npm run dev -- -p 3001`).
2. Compare `/amb-220`, `/amb-240`, `/passport/amb-220`, `/admin` at desktop and at 390px wide.
3. Any difference should be in **numbers or text only**. A layout or colour difference means a CSS or component file changed; revert it.
