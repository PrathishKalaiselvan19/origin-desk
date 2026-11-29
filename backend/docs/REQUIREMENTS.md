# Certification Requirements — extracted from the Avonbrook data room itself
*Sat Nov 28, 2026. Every field below cites the file it came from. This is your build-day schema.*

You said you didn't know what the certifications require. You don't need an
external expert: the data room contains a completed CUSMA certification, a real
supplier-side certification, a buyer's DPP field request, and Avonbrook's own
tracker drafts. Here is the requirements spec, assembled from those.

---

## A. CUSMA Certification of Origin (US buyer: Brennick)

**Trigger, in the data:** Brennick's Luis Batista wrote on 2026-08-24
(`Brennick_CUSMA_cert_request_Aug2026.eml`): *"Following the tariff changes
effective 22 August 2026, Brennick requires a CUSMA/USMCA certification of
origin covering all parts it buys from Avonbrook. A blanket period up to 12
months is fine. It must contain the required minimum data elements. Please also
confirm the HTS classification (we use 8431.39)."*

**The goods:** AMB-220 "Heavy steel pivot mounting assembly" (BMH-PM-4410,
700 of them) and AMB-240 "Hybrid steel/aluminium isolated equipment mount"
(BMH-IM-5120, 600) — per Brennick PO 4500012877 ($202,900, FCA Stratford) and
the EDI 850. Both go out on invoice INV-26-0877 (EDI 810 exists too).

**Required minimum data elements** — per the data room's own completed
certification `05_Trade/CUSMA/APW-CUSMA-2026-01_Certification_Brennick.pdf`
(and Kestwood's supplier-side version, same 9-part structure):

| # | Element | What the existing cert says |
|---|---|---|
| 1 | Certifier | Marcus Oyelaran, Sales & Estimating Mgr — role "Exporter and producer", full contact |
| 2 | Exporter | Avonbrook Precision Works (Example) Inc., Stratford ON |
| 3 | Producer | Same as exporter |
| 4 | Importer | Brennick Material Handling Inc., Toledo OH |
| 5 | Blanket period | 2026-09-01 → 2027-08-31 |
| 6-7 | Goods + customer part no. + HS 6-digit + origin criterion | AMB-220 & AMB-240, **HS 7326.90**, criterion **B** |
| 8 | Reference | "Brennick purchase order 4500012877; applies to all shipments within the blanket period" |
| 9 | Certification statement + signature + date | "…I agree to maintain and present upon request or to make available during a verification visit, documentation necessary to support this certification." |

**⚠ The planted problem:** the cert claims **HS 7326.90**, but Brennick's PO,
EDI, and email all say **HTS 8431.39** and explicitly ask Avonbrook to
*confirm*. Nobody did. A certification whose HS classification doesn't match
the importer's is worthless at the border. Your tool's job: reproduce the
certification **from the evidence graph** and flag this disagreement for a
human — that's the "spot where the website/invoices/certificates disagree"
spark, delivered.

**Per-input evidence the certification leans on** (origin criteria claims
must survive "a verification visit"). Assembled from
`Origin_Tracker_DRAFT_Kelsey.xlsx` + BOMs + supplier docs:

| Input (part) | Supplier / origin | Evidence on file | Status for AMB-220 / AMB-240 |
|---|---|---|---|
| RM-STL-PL12 plate (HS 7208.51) | Ridgeharbour, Canada | MTR heat 418822 (scanned PDF in room) | OK |
| RM-STL-TB50 tube (7306.61) | Ridgeharbour, USA | MTR heat B71204 (scanned PDF) | OK |
| PC-BUSH-4140 bushing (8483.30) | Valdora, México | Valdora CUSMA cert 2026, ISO cert | OK |
| **PC-GUS-G14 gusset (7326.19)** | **Bayline — UNKNOWN** | Bayline declaration says: "Bayline is a **distributor and does not certify the origin of goods**… various / unknown — distributor stock, multiple sources" | **OPEN GAP — Kelsey's to-do: "chase Bayline". The single biggest hole under criterion B** |
| PC-CLV-KIT clevis kit (7318.24), PC-ISO-PAD isolator (4016.99) | Jorvantek, Taiwan | Quote email confirms FOB Taichung, origin Taiwan | Non-CUSMA inputs — honest flag; criterion B tariff-shift may still work, say so |
| HW-M10-BOLT bolts (7318.15) | Kestwood, USA | Kestwood CUSMA cert 2026 (criterion B, 7318.15/8481.80) | OK |
| Consumables (wire ER70S-6, powder) | Quillmont | tracked as consumable | minor |
| ⚠ HW-M12-BOLT on AMB-220 | spec changed Rev B→C by ECN-26-003 to Kestwood bolts; voice sheet notes "ERP BOM update pending" — the ERP export still shows `HW-M12-BOLT-OLD` | certifying from the stale ERP BOM instead of engineering Rev C is wrong-data trap | flag |

**Rule of thumb for your tracker output** (matches the sponsor FAQ): per input,
show supplier, country, value, evidence file(s), an honest gap flag, and a
human-verify toggle. Suggest HS codes with reasoning; the final call is a
person's.

**Companion requirement, also in the data:** Brennick asked on 2026-04-14 for
**Section 232** metal content — melt/pour country per part; the response
`Section232_Response_Brennick_Apr2026.xlsx` shows the format (steel vs
aluminium kg, melt country per component from the MTRs). Same evidence base,
second output — cheap to also auto-fill.

**Broader context files:** broker bulletin `Section338`, surtax email
("Canada's counter-surtaxes on many U.S. steel goods took effect 8 September
2026"), `Meg_tariff_worries_Jan2027.eml`, and the OCR'd news screenshot
("U.S. 50% tariffs on listed Canadian goods take effect… August 25, 2026").
Use these in the demo's *why now* slide.

---

## B. EU Digital Product Passport (L&H, AMB-230 — 400 pcs, first order LH-SB-0230)

**The buyer's own 12-point request**
(`DPP_data_request_AMB-230_LH.eml`, Johanna Ferber, 2026-09-15; data sheet was
due 2026-10-15):
1. Product identifiers (AMB-230 / LH-SB-0230 / drawing revision)
2. Manufacturer legal name + full manufacturing site address
3. Material composition — alloy designations + **% by mass**
4. Product mass (net, kg)
5. Recycled content — pre- and post-consumer %
6. Carbon footprint — kg CO2e per kg (or per unit) **with methodology and data source**
7. Origin & upstream metal traceability — country of manufacture, site,
   semi-finished aluminium supplier, **country where the metal was cast**
8. Management-system certifications (ISO 9001/14001 status)
9. Substances-of-concern declaration
10. Repair / disassembly information
11. End-of-life recyclability
12. **Supporting evidence: a link to or copy of each underlying source document**
    — and: *"if any metric is unavailable or in progress, indicate this clearly
    along with your expected timeline."* (The buyer demands the sponsor's two
    scoring angles in writing: provenance + honest gaps.)

**Her follow-up** (`RE_DPP_data_lot_level_followup.eml`): the 30 % recycled
content in Paul's draft "looks like a typical or average value; for the
passport we need the values for the actual aluminium lots used in our order,
together with the source document." → lot-level traceability is a live
requirement, not a nice-to-have.

**Paul's working draft** (`DPP_Data_Draft_AMB-230_Paul.xlsx`, "DPP fields"
sheet = 21 rows with Field/Value/Source/Status/Comment) **is your schema.** Key
rows and where the answers actually live:

| Draft field | Ground truth found in the room | Note |
|---|---|---|
| Mass (net) — draft says 1.24 kg | Spec sheet + engineering BOM both say **1.42 kg** | planted inconsistency — flag it |
| Material % by mass | computable from BOM: 0.95 kg 6061-T6 angle + 0.47 kg 6061-T651 plate of the 1.42 kg | cite BOM lines |
| Carbon per part — [TBD] "2.1 × mass? ask Teresa" | fiche technique says **2.1 kg CO2e/kg Al** → per part = 2.1 × 1.42 = **2.98 kg CO2e** | your pipeline computes it and cites the methodology source |
| Recycled content — 30 %, "typical" | fiche technique rev2026-05 (FR; EN summary docx exists) | needs lot-level — tie to Valdora/receiving lots; buyer already rejected the typical value |
| Origin / cast country | Alumarel, Québec (fiche technique — FR) | field likely answers in the French datasheet; with French deferred, keep an honest "pending FR extraction" flag |
| Manufacturer ISO status | `ISO_Status_Memo_to_Meg_Nov2026.docx` — "in progress" | say it |
| Welding certification — [TBD] in draft | **WCA W47-1 Company Certificate 2026** sits in `01_Company/Prequal_Certs/` | the AI finds what Paul missed — best single demo moment |
| Other materials | 4 × M6x16 A2 screws (Jorvantek, Taiwan, quote on file) | honest origin note inside the EU passport |
| Lot/batch reference — [TBD] | receiving log Sep 2026 (typed xlsx + photo), traveller J-26-041 photo | lot-level thread to confirm the 400 pcs |

**Render target:** one JSON record → static web page behind a QR code, every
field hyperlinked to its source document — exactly the sponsor FAQ's
suggestion ("what an EU buyer would see, e.g. a web page behind a QR code").
Since Lindqvist & Haag ordered 400 units on LH-BE-2026-0311, demo the passport
for AMB-230 specifically.

---

## C. Scope recommendation (final)

- **CUSMA tracker → AMB-220 + AMB-240** (Brennick; certification already
  exists to compare against; evidence mostly on file; two honest gaps to
  surface: Bayline gusset origin, Jorvantek Taiwan inputs; one live HS-code
  disagreement to flag).
- **DPP → AMB-230** (Lindqvist & Haag; buyer field list + Paul's 21-row draft
  = spec in hand; fill the [TBD]s from files already in the room; fix the
  1.24 vs 1.42 kg conflict).
- One shared inputs/supplier/evidence index powers both — the sponsor's
  "one set of product data powering both is a plus"... and Alumarel's 6061
  plate physically appears in both stories (AMB-230 and AMB-240), so
  cross-references are real, not staged.

If time runs short: ship the AMB-230 DPP + a CUSMA tracker that covers
AMB-240 only (it exposes both the Bayline and Jorvantek gaps).
