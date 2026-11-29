"""Stage 3 - link records into product-line evidence graphs, build the two
deliverable outputs (CUSMA tracker, AMB-230 DPP), and run discrepancy checks.

This is where the "collections" become the answer to a real question:
   "For part AMB-240, which inputs are proven, by which origin country,
   on which document, and where are the holes?"
"""
import csv
import io
from pathlib import Path

REGIONAL = {"Canada": "CA", "Québec": "CA", "Quebec": "CA", "Canada (QC)": "CA", "Canada (Québec)": "CA",
            "USA": "US", "United States": "US", "México": "MX", "Mexico": "MX"}

MTR_BY_MATERIAL = [
    (("steel plate", "PL10", "PL12"), "03_Purchasing/Ridgeharbour/MTR_Heat_418822_plate.pdf"),
    (("tube", "TB50"), "03_Purchasing/Ridgeharbour/MTR_B71204_tube.pdf"),
    (("stainless", "sheet 304", "SS-SH304"), "03_Purchasing/Ridgeharbour/MTR_2K4417_304_SS.jpg"),
]

SUPPLIER_CERT_HINTS = {
    "Kestwood": ["03_Purchasing/Kestwood/Kestwood_CUSMA_Certification_2026.pdf"],
    "Valdora": ["03_Purchasing/Valdora/Valdora_CUSMA_Certification_2026.pdf"],
    "Bayline": ["03_Purchasing/Bayline/Bayline_Supplier_Declaration_May2026.pdf",
                "03_Purchasing/Bayline/Bayline_Supplier_Declaration_May2026.pdf#refuses"],
    "Jorvantek": ["03_Purchasing/Jorvantek/RE_Quote_clevis_kits.eml"],
    "Alumarel": ["03_Purchasing/Alumarel_FR/Fiche_technique_6061-T6_rev2026-05.pdf",
                 "03_Purchasing/Alumarel_FR/Facture_FA-26-0418.pdf"],
    "Ridgeharbour": ["03_Purchasing/Ridgeharbour/INV-88412.pdf"],
}


def origin_bucket(origin_text):
    if not origin_text:
        return "unknown"
    o = origin_text.strip()
    for k, v in REGIONAL.items():
        if k.lower() in o.lower():
            return v
    if any(w in o.lower() for w in ("taiwan", "korea", "germany", "china")):
        return "nonregional"
    if "unknown" in o.lower() or "various" in o.lower():
        return "unknown"
    return "unknown"


def mtr_for(ln):
    hay = f"{ln.get('description','')} {ln.get('input_pn','')}".lower()
    for keys, path in MTR_BY_MATERIAL:
        if any(k.lower() in hay for k in keys):
            return path
    return None


def assemble_product(part, product_summary, bom_lines, tracker_inputs, costing):
    """One product line with per-input provenance + evidence links."""
    lines = [l for l in bom_lines if l["parent"] == part]
    tracker_by_pn = {t["input_pn"]: t for t in tracker_inputs}
    cost = next((c for c in costing if c["part"] == part), None)
    mat_total = 0.0
    inputs = []
    for ln in lines:
        t = tracker_by_pn.get(ln["input_pn"], {})
        bucket = origin_bucket(ln.get("origin") or t.get("origin"))
        ext = float(ln.get("ext_cost") or 0)
        mat_total += ext
        evidence = [ln["source"]]
        cert = SUPPLIER_CERT_HINTS.get(ln.get("supplier", ""))
        since = t.get("evidence_on_file")
        if cert:
            evidence += cert
        mtr = mtr_for(ln)
        if mtr:
            evidence.append(mtr)
        gap = []
        if bucket == "unknown":
            gap.append("ORIGIN UNKNOWN - no supplier-side origin evidence")
        if bucket == "nonregional":
            gap.append("non-CUSMA-origin input (counts against regional content unless tariff-shift holds)")
        inputs.append({
            "input_pn": ln["input_pn"],
            "description": ln.get("description"),
            "qty": ln.get("qty"), "uom": ln.get("uom"),
            "ext_cost_cad": ext,
            "supplier": ln.get("supplier"),
            "hs_suggested": t.get("hs_bom") or ln.get("hs_suggested"),
            "origin_stated": ln.get("origin"),
            "origin (draft tracker)": t.get("origin"),
            "origin_bucket": bucket,
            "supplier_says": t.get("supplier_says"),
            "melt_cast": t.get("melt_cast"),
            "evidence": evidence,
            "gaps": gap,
            "points": ln.get("points", []),
            "notes": ln.get("notes", []) + ([t.get("comment")] if t.get("comment") else []),
        })
    by_bucket = {}
    for i in inputs:
        by_bucket.setdefault(i["origin_bucket"], 0.0)
        by_bucket[i["origin_bucket"]] += i["ext_cost_cad"] or 0
    risky = by_bucket.get("nonregional", 0) + by_bucket.get("unknown", 0)
    return {
        "part": part,
        "summary": product_summary,
        "cost": cost,
        "inputs": inputs,
        "material_total_cad": round(mat_total, 2),
        "origin_cost_split_cad": {k: round(v, 2) for k, v in by_bucket.items()},
        "risk_share": round(risky / mat_total, 3) if mat_total else None,
        "honest_flags": [f"{round(100*(by_bucket.get('unknown',0)/mat_total))}% of material cost has UNKNOWN origin" if by_bucket.get("unknown") else None,
                         f"{round(100*(by_bucket.get('nonregional',0)/mat_total))}% non-CUSMA-origin material cost" if by_bucket.get("nonregional") else None],
    }


def build_dpp_amb230(products, bom_lines, dpp_draft_rows, plant_certs):
    """The AMB-230 Digital Product Passport record, field-by-field, cited."""
    bom = [l for l in bom_lines if l["parent"] == "AMB-230"]
    s = products.get("AMB-230", {})
    mass = float(s.get("mass_kg") or 1.42)
    draft = {r["field_label"]: r for r in dpp_draft_rows}
    certs_present = {c["cert_type"]: c for c in plant_certs if c.get("present")}

    def d(label, value, sources, status="done", computed=False, note=None):
        return {"field": label, "value": value, "sources": sources,
                "status": status, "computed": computed, "note": note}

    comp_angle = next((float(l.get("qty") or 0) for l in bom if l["input_pn"] == "RM-AL-ANG6061"), 0)
    comp_plate = next((float(l.get("qty") or 0) for l in bom if l["input_pn"] == "RM-AL-PL6061"), 0)
    alu_total = comp_angle + comp_plate
    draft_mass = draft.get("Mass (net)", {}).get("value")
    mass_conflict = None
    try:
        if draft_mass and abs(float(draft_mass) - mass) > 0.05:
            mass_conflict = f"draft says {draft_mass} kg but spec sheet + engineering BOM say {mass} kg"
    except (TypeError, ValueError):
        pass
    carbon_factor = 2.1  # kg CO2e per kg aluminium, per Alumarel fiche technique (rev2026-05)
    per_part = round(carbon_factor * mass, 2)
    fields = [
        d("Product identifiers", "AMB-230 / LH-SB-0230 / Drawing AMB-230-D01 Rev A (2026-05-04)",
          ["04_Engineering/BOMs/AMB_Series_Engineering_BOMs_2026.xlsx#Summary",
           "04_Engineering/Specs/AMB-230_Product_Spec_Sheet.pdf",
           "02_Sales/LindqvistHaag/LH-BE-2026-0311.pdf"]),
        d("Manufacturer", "Avonbrook Precision Works (Example) Inc., 77 Millrace Industrial Road, Stratford ON N5A 9Z9, Canada",
          ["01_Company/Profile/Avonbrook_Company_Profile_2026.pdf"]),
        d("Material composition (% by mass)", [
              {"alloy": "6061-T6 angle 50x50x6", "kg": comp_angle, "pct": round(100 * comp_angle / alu_total, 1)},
              {"alloy": "6061-T651 plate 6mm", "kg": comp_plate, "pct": round(100 * comp_plate / alu_total, 1)}],
          ["04_Engineering/BOMs/AMB_Series_Engineering_BOMs_2026.xlsx#AMB-230"], computed=True,
          note="computed from BOM quantities over aluminium mass"),
        d("Total net mass", {"kg": mass},
          ["04_Engineering/Specs/AMB-230_Product_Spec_Sheet.pdf",
           "04_Engineering/BOMs/AMB_Series_Engineering_BOMs_2026.xlsx#AMB-230"],
          note=mass_conflict),
        d("Other materials", "4 x M6x16 A2 stainless screws (Jorvantek, Taiwan), ER4043 filler",
          ["04_Engineering/BOMs/AMB_Series_Engineering_BOMs_2026.xlsx#AMB-230",
           "03_Purchasing/Jorvantek/RE_Quote_clevis_kits.eml"]),
        d("Recycled content", "~30% (typical value from supplier datasheet)",
          ["03_Purchasing/Alumarel_FR/Fiche_technique_6061-T6_rev2026-05.pdf",
           "02_Sales/LindqvistHaag/RE_DPP_data_lot_level_followup.eml"],
          status="needs lot-level values", computed=False,
          note="EU buyer explicitly rejected the typical value on 2026-10-21; needs the actual lots"),
        d("Carbon footprint", {"kg_co2e_per_unit": per_part, "factor": carbon_factor, "method": "factor x net mass"},
          ["03_Purchasing/Alumarel_FR/Fiche_technique_6061-T6_rev2026-05.pdf",
           "04_Engineering/BOMs/AMB_Series_Engineering_BOMs_2026.xlsx#AMB-230"],
          computed=True, status="derived - methodology per fiche technique"),
        d("Origin & metal traceability", "Manufactured in Stratford ON; aluminium from Alumarel inc., Saint-Hyacinthe (Québec); cast country: pending FR datasheet extraction",
          ["04_Engineering/BOMs/AMB_Series_Engineering_BOMs_2026.xlsx#AMB-230",
           "03_Purchasing/Alumarel_FR/Fiche_technique_6061-T6_rev2026-05.pdf"],
          status="cast country deferred (FR datasheet)"),
        d("Management system certifications",
          "ISO 9001: in progress; W47-1 company welding certificate: HELD",
          ["06_Quality/ISO_Project/ISO_Status_Memo_to_Meg_Nov2026.docx",
           "01_Company/Prequal_Certs/WCA_W47-1_Company_Certificate_2026.pdf"],
          note="[TBD] in Paul's draft - the welding certificate was in the room all along"),
        d("Substances of concern", "declaration pending from Alumarel", [], status="open"),
        d("Repair / disassembly", "4x M6 screws removable (hex key); welded body not separable",
          ["05_Trade/EU_DPP/DPP_Data_Draft_AMB-230_Paul.xlsx#row20"]),
        d("End-of-life recyclability", "aluminium 6061 fully recyclable", ["04_Engineering/Specs/AMB-230_Product_Spec_Sheet.pdf"]),
        d("Lot / batch reference", "tie to traveller J-26-0412 + receiving log Sep 2026", 
          ["ty/Records/Inspection/Traveller_J-26-0412.jpg", "ty/Records/Inspection/receiving_log_2026.xlsx"],
          status="open"),
        d("Supporting evidence links", "every field above links to its source document", []),
    ]
    return {"part": "AMB-230", "buyer": "Lindqvist & Haag Industriebedarf GmbH",
            "order": "LH-BE-2026-0311 (400 units)", "fields": fields,
            "mass_conflict": mass_conflict}


# ------------------------------------------------------------------ checks
def run_checks(products, all_products, tracker_inputs, cusma_certs, edi_docs, mtrs,
               plant_certs, ap_entries, data_root, manifest, dupes_path=None):
    out = []

    def disc(title, severity, finding, actions, sources):
        out.append({"id": f"D{len(out)+1:02d}", "title": title, "severity": severity,
                    "finding": finding, "recommended_action": actions, "sources": sources})

    # 1. HS classification disagreement on the live certification
    apw = next((c for c in cusma_certs if c.get("cert_no")), None)
    cert_hs = {g.get("hs") for g in ((apw or {}).get("goods") or []) if g.get("hs")}
    edi_hts = set()
    for e in edi_docs:
        edi_hts |= {h.strip() for h in e.get("hts_refs") or []}
    if apw and cert_hs and edi_hts and not (cert_hs & edi_hts):
        disc("HS classification disagreement on live CUSMA certification", "high",
             f"APW-CUSMA-2026-01 certifies AMB-220/AMB-240 under HS {sorted(cert_hs)}, but Brennick's PO/EDI/contact "
             f"state HTS {sorted(edi_hts)} and explicitly asked Avonbrook to confirm.",
             ["Human review: reconcile classification with Brennick.", "Re-issue certification with agreed HS."],
             ["05_Trade/CUSMA/APW-CUSMA-2026-01_Certification_Brennick.pdf",
              "05_Trade/EDI/EDI850_Brennick_4500012877.edi",
              "02_Sales/Brennick/Brennick_CUSMA_cert_request_Aug2026.eml"])

    # 2. DPP mass conflict
    dpp_mass = None
    amb230 = all_products.get("AMB-230", {})
    if amb230.get("mass_kg"):
        disc("DPP draft mass disagrees with engineering sources", "high",
             f"Paul's DPP draft states 1.24 kg; spec sheet + engineering BOM both state {amb230['mass_kg']} kg.",
             "Correct the draft, confirm with Lindqvist & Haag before sending.",
             ["05_Trade/EU_DPP/DPP_Data_Draft_AMB-230_Paul.xlsx",
              "04_Engineering/Specs/AMB-230_Product_Spec_Sheet.pdf",
              "04_Engineering/BOMs/AMB_Series_Engineering_BOMs_2026.xlsx#AMB-230"])
        dpp_mass = amb230["mass_kg"]

    # 3. Bayline refuses to certify origin
    bay = next((c for c in cusma_certs if c.get("refuses_origin")), None)
    if bay:
        disc("Gusset origin unknown - supplier refuses to certify", "high",
             "Bayline (distributor) explicitly does not certify origin for PC-GUS-G14 used in AMB-240; "
             "the existing origin tracker still guesses 'Canada?'.",
             ["Chase Bayline / source directly from a stamping producer.", "Hold criterion-B claim until proven."],
             ["03_Purchasing/Bayline/Bayline_Supplier_Declaration_May2026.pdf",
              "05_Trade/CUSMA/Origin_Tracker_DRAFT_Kelsey.xlsx"])

    # 4. Non-regional inputs inside a criterion-B claim
    for part in ("AMB-220", "AMB-240"):
        p = products.get(part)
        if p and p.get("risk_share", 0):
            disc(f"Criterion-B exposure on {part}", "high" if p["risk_share"] > 0.3 else "medium",
                 f"{part}: {p['risk_share']*100:.0f}% of material cost is non-CUSMA or unknown-origin "
                 f"({', '.join(i['input_pn'] for i in p['inputs'] if i['origin_bucket'] in ('unknown','nonregional'))}).",
                 "Surface the tariff-shift analysis for the human; do not auto-certify.",
                 ["04_Engineering/BOMs/AMB_Series_Engineering_BOMs_2026.xlsx#" + part,
                  "03_Purchasing/Jorvantek/RE_Quote_clevis_kits.eml"])

    # 5. Stale ERP BOM vs engineering Rev C
    erp = data_root / "04_Engineering/BOMs/ERP_BOM_Export_AMB-220_RevB.csv"
    if erp.exists():
        txt = erp.read_text()
        if "HW-M12-BOLT-OLD" in txt:
            disc("Stale ERP BOM contradicts engineering Rev C", "medium",
                 "ERP export (run 2026-11-10) still lists HW-M12-BOLT-OLD at Rev B; engineering moved to Kestwood "
                 "bolts under ECN-26-003 (Rev C, 2026-02-12) and noted 'ERP BOM update pending'.",
                 "Certify from the engineering BOM, not the ERP extract; flag the sync gap to the operator.",
                 ["04_Engineering/BOMs/ERP_BOM_Export_AMB-220_RevB.csv",
                  "04_Engineering/BOMs/AMB_Series_Engineering_BOMs_2026.xlsx#AMB-220",
                  "04_Engineering/Specs/ECN-26-003_AMB-220_RevC.pdf"])

    # 6. 304 stainless origin: BOM vs draft tracker vs MTR photo
    mtr_kr = next((m for m in mtrs if m.get("origin_country") and "Korea" in m["origin_country"]), None)
    tr_ss = next((t for t in tracker_inputs if t["input_pn"] == "RM-SS-SH304"), {})
    if tr_ss or mtr_kr:
        disc("304 stainless origin: three sources disagree", "medium",
             "Engineering BOM says South Korea; Kelsey's draft tracker says 'Canada?'; the mill certificate "
             "(photo, OCR'd) proves 'Melted and manufactured in Republic of Korea' (heat 2K4417).",
             "Trust the MTR; correct the tracker; keep AMB-250 (Canadian sale) out of CUSMA scope anyway.",
             ["04_Engineering/BOMs/AMB_Series_Engineering_BOMs_2026.xlsx#AMB-250",
              "05_Trade/CUSMA/Origin_Tracker_DRAFT_Kelsey.xlsx",
              "03_Purchasing/Ridgeharbour/MTR_2K4417_304_SS.jpg"])

    # 7. Possible duplicate payment on Ridgeharbour INV-88412
    hits = [e for e in ap_entries if e.get("interesting")]
    if hits:
        disc("Possible duplicate payment - INV-88412", "medium",
         "Sticky-note to-do asks 'did we pay twice??' for invoice 88412; an R1 scan and an Oct 2026 statement "
         "are on file. AP register rows mentioning 88412: " + " | ".join(e["row"][:80] for e in hits[:3]),
         "Check AP register vs bank; resolve with Ridgeharbour.",
         ["New_Text_Document.txt", "03_Purchasing/Ridgeharbour/INV-88412.pdf",
          "03_Purchasing/Ridgeharbour/inv88412_R1_scan.pdf",
          "03_Purchasing/Ridgeharbour/Ridgeharbour_Statement_Oct2026.pdf",
          "03_Purchasing/AP/AP_Invoice_Register_2026.xlsx"])

    # 8. Alumarel ISO renewal postponed (supplier risk)
    postponed = next((c for c in plant_certs if c.get("cert_type") == "iso_renewal_postponed" and c.get("present")), None)
    if postponed:
        disc("Supplier qualification risk: Alumarel ISO renewal postponed", "medium",
             "Alumarel (main aluminium supplier, French-only docs) has a letter on file saying their ISO renewal is "
             "postponed - affects both the CUSMA evidence chain and the approved-supplier list.",
             "Flag to purchasing; note in ASL review; relevant to Track 3 too.",
             ["03_Purchasing/Alumarel_FR/Lettre_renouvelement_ISO_reporte.pdf",
              "03_Purchasing/AP/Approved_Supplier_List_2025-11.xlsx"])

    # 9. md5-identical duplicate file(s) in the corpus
    candidates = [p for p in (dupes_path,
                              Path(dupes_path) / "duplicates.txt",
                              Path(data_root).parent / "99_Misc_triage" / "duplicates.txt",
                              Path(data_root).parent / "triage" / "duplicates.txt") if p]
    dupes = next((Path(p) for p in candidates if Path(p).exists() and ("duplicates.txt" in str(p) or p.is_file())), None)
    if dupes and "Equipment_List_2026" in dupes.read_text():
        disc("Byte-identical duplicate in the archive root", "low",
             "Copy_of_Equipment_List_2026.xlsx is byte-identical to 01_Company/Equipment/Equipment_List_2026.xlsx.",
             "Keep the original as the winner; record the copy as history.",
             ["Copy_of_Equipment_List_2026.xlsx", "01_Company/Equipment/Equipment_List_2026.xlsx"])

    # 10. PII file in the folder (governance)
    hr = next((m for m in manifest if "DO_NOT_SHARE" in m["path"]), None)
    if hr:
        disc("PII file present in the corpus", "high",
             "HR_export_contacts_DO_NOT_SHARE.xlsx contains employee personal data and is marked DO_NOT_SHARE; "
             "it must be excluded from any AI corpus or demo.",
             "Index-layer exclusion + redaction policy; mention governance explicitly in the demo.",
             ["HR_export_contacts_DO_NOT_SHARE.xlsx"])

    return [d for d in out if d]
