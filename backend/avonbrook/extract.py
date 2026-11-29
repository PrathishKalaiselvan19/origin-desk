"""Stage-2 deterministic extractors.

Parse in code what is parseable in code (xlsx, EDI, anchored PDF layouts);
rough regex extraction for invoices/certs; OCR sidecars for scans.
Every record carries provenance + confidence + verified=false.
The LLM tier upgrades these records when enabled (see llm.py); it replaces
nothing structurally - same records, higher confidence, more fields.
"""
import re
from pathlib import Path

from .helpers import rec, pdf_text, xlsx_sheets, read_eml, ocr_sidecar_text

SUPPLIER_BY_FOLDER = {
    "Alumarel_FR": "Alumarel inc.",
    "Bayline": "Bayline Industrial Supply (Example) Ltd.",
    "Brennick": "Brennick Material Handling Inc.",
    "Harrowgate": "Harrowgate Agri-Systems Ltd.",
    "Jorvantek": "Jorvantek Components Co., Ltd.",
    "Kestwood": "Kestwood Fastener Co.",
    "LindqvistHaag": "Lindqvist & Haag Industriebedarf GmbH",
    "Quillmont": "Quillmont Industrial Supply Ltd.",
    "Ridgeharbour": "Ridgeharbour Steel Service Inc.",
    "Valdora": "Maquinados Técnicos Valdora, S.A. de C.V.",
}
COUNTRIES = ["Canada", "Québec", "Quebec", "USA", "United States", "México", "Mexico",
             "Taiwan", "Republic of Korea", "South Korea", "Germany", "unknown", "Various"]

PART_RX = re.compile(r"\b(?:AMB-\d{3}|RM-[A-Z]{2,8}-[A-Z0-9]+|PC-[A-Z]{2,}-[A-Z0-9]+|HW-[A-Z0-9-]+|CN-[A-Z0-9-]+|BMH-[A-Z0-9-]+|LH-SB-\d+)\b")
DOCNO_RX = re.compile(r"\b(?:INV-\d{2}-\d+|BAY-\d+|KF-\d+|QIS-INV-\d+|JVT-CI-\d+|CU-\d{2}-\d+|FA-\d{2}-\d+|VAL-[A-Z]-\d+|HAG-PO-\d+|450\d{7}|PO-\d{2}-\d+|SO-\d{2}-\d+|APW-CUSMA-\d+-\d+|LH-BE-\d+-\d+)\b")
DATE_RX = re.compile(r"(20\d{2})-(\d{2})-(\d{2})")
TOTAL_RX = re.compile(r"(?:TOTAL|Total|Amount due)[^\d\n]{0,20}([\d,]+\.\d{2})")
HS_RX = re.compile(r"\b(\d{4}\.\d{2})\b")


def _header_index(vals, label):
    for i, v in enumerate(vals):
        if v and label.lower() in v.lower():
            return i
    return None


# ------------------------------------------------------------------ invoices
def extract_invoices(manifest, data_root):
    out = []
    for m in manifest:
        if m["ext"] != ".pdf" or not m["text"]:
            continue
        path, rel, folder, top = data_root / m["path"], m["path"], m["folder"], m["top_folder"]
        if top not in ("02_Sales", "03_Purchasing"):
            continue
        if any(k in rel for k in ("Certification", "Declaration", "ISO9001", "Brochure",
                                  "Questionnaire", "Prequal", "_Scorecard")):
            continue
        text = m["text"] + " " + m.get("ocr_text", "")
        supplier = SUPPLIER_BY_FOLDER.get(folder, ("Avonbrook (issued)" if top == "02_Sales" else None))
        docnos = DOCNO_RX.findall(text)
        dates = [f"{a}-{b}-{c}" for a, b, c in DATE_RX.findall(text)]
        totals = TOTAL_RX.findall(text)
        hs = HS_RX.findall(text)
        if not (docnos or totals):
            continue
        out.append(rec(
            "invoice",
            source=rel,
            doc_no=docnos[0] if docnos else None,
            supplier=supplier,
            date=dates[0] if dates else None,
            total=float(totals[-1].replace(",", "")) if totals else None,
            currency="USD" if "USD" in text or "$" in text else None,
            hs_refs=hs,
            part_refs=sorted(set(PART_RX.findall(text))),
            confidence=0.55 if docnos and totals else 0.4,
            direction="customer_invoice" if top == "02_Sales" else "supplier_invoice",
        ))
    return out


# ------------------------------------------------------------- purchase orders
def extract_purchase_orders(manifest, data_root):
    out = []
    for m in manifest:
        name = Path(m["path"]).name
        if m["ext"] != ".pdf" or not m["text"]:
            continue
        text = m["text"]
        if not re.search(r"PURCHASE ORDER|Purchase Order|po_number", text):
            continue
        po_no = DOCNO_RX.findall(text)
        date = DATE_RX.findall(text)
        total = TOTAL_RX.findall(text)
        items = []
        for mt in re.finditer(r"(AMB-\d{3})\s+([A-Z0-9-]+)?\s+(\d{4}\.\d{2})(?:.*?)([\d,]+\.\d{2})?", text):
            items.append({"part": mt.group(1), "hs": mt.group(3)})
        note = "Supplier shall provide country of origin" in text
        out.append(rec(
            "purchase_order",
            source=m["path"],
            po_no=po_no[0] if po_no else None,
            date=f"{date[0][0]}-{date[0][1]}-{date[0][2]}" if date else None,
            total=float(total[-1].replace(",", "")) if total else None,
            hs_refs=HS_RX.findall(text),
            items=re.findall(r"PO1\*\d+\*\d+\*EA\*[\d.]+", text) or items,
            origin_clause=note,
            confidence=0.6,
        ))
    return out


# ---------------------------------------------------------------------- EDI
def parse_edi(manifest, data_root):
    out = []
    for m in manifest:
        if m["ext"] != ".edi":
            continue
        raw = (data_root / m["path"]).read_text(errors="replace")
        segs = [s.strip() for s in raw.replace("\n", "").split("~") if s.strip()]
        txn = next((s.split("*")[1] for s in segs if s.startswith("ST*")), None)
        po_no = None
        items, hts = [], []
        if txn == "850":
            for s in segs:
                p = s.split("*")
                if s.startswith("BEG*"):
                    po_no = p[3]
                if s.startswith("PO1*"):
                    items.append({"line": p[1], "qty": p[2], "price": p[4],
                                  "buyer_part": p[7] if len(p) > 7 else None,
                                  "vendor_part": p[9] if len(p) > 9 else None})
                if s.startswith("REF*ZZ*HTS"):
                    hts.append(s.split("HTS")[-1].strip())
        elif txn == "810":
            inv = next((s.split("*")[1] for s in segs if s.startswith("BIG*")), None)
            items, po_no = [], inv
        else:
            po_no = next((s.split("*")[2] for s in segs if s.startswith("PRF*")), None)
        if not po_no:
            mo = re.search(r"\b(450\d{7}|PO-\d{2}-\d+|SO-\d{2}-\d+)\b", raw)
            po_no = mo.group(1) if mo else None
        out.append(rec(
            "edi_doc",
            source=m["path"],
            transaction=f"EDI-{txn}",
            po_no=po_no or None,
            items=items,
            hts_refs=hts,
            confidence=0.75,
            notes=[f"{len(segs)} X12 segments parsed"],
        ))
    return out


# ------------------------------------------------------------------- BOMs
def parse_engineering_boms(data_root):
    sheets = xlsx_sheets(data_root / "04_Engineering/BOMs/AMB_Series_Engineering_BOMs_2026.xlsx")
    lines, products = [], {}
    for name, rows in sheets.items():
        if name == "Summary":
            hdr_i = next((i for i, r in enumerate(rows) if r and r[0].startswith("Part no")), None)
            if hdr_i is not None:
                for r in rows[hdr_i + 1:]:
                    if not r or not r[0].startswith("AMB-"):
                        continue
                    products[r[0]] = {"name": r[1], "customer": r[2], "customer_pn": r[3],
                                       "drawing": r[4], "rev_date": r[5], "mass_kg": float(r[6] or 0),
                                       "bom_lines": int(r[7] or 0), "material_cost": float(r[8] or 0)}
            continue
        mass = re.search(r"Mass ([\d.]+)", " ".join(rows[0] if rows else []))
        hdr_i = next((i for i, r in enumerate(rows) if r and r[0] == "Line"), None)
        if hdr_i is None:
            continue
        hdr = rows[hdr_i]
        idx_pn = _header_index(hdr, "Input P/N")
        idx_desc = _header_index(hdr, "Description")
        idx_qty = _header_index(hdr, "Qty")
        idx_uom = _header_index(hdr, "UoM")
        idx_uc = _header_index(hdr, "Unit cost")
        idx_ec = _header_index(hdr, "Ext cost")
        idx_sup = _header_index(hdr, "Supplier")
        idx_org = _header_index(hdr, "Origin")
        idx_hs = _header_index(hdr, "HS (suggested)")
        for r in rows[hdr_i + 1:]:
            if not r or "Total material cost" in " ".join(r[:2]):
                break
            if not r[idx_pn if idx_pn is not None else 1]:
                continue
            g = lambda i: r[i] if i is not None and i < len(r) else ""
            lines.append(rec(
                "bom_line",
                source=f"04_Engineering/BOMs/AMB_Series_Engineering_BOMs_2026.xlsx#{name}",
                parent=name,
                seq=g(0), input_pn=g(idx_pn), description=g(idx_desc),
                qty=g(idx_qty), uom=g(idx_uom),
                unit_cost=float(g(idx_uc).replace(",", "") or 0) if g(idx_uc) else None,
                ext_cost=float(g(idx_ec).replace(",", "") or 0) if g(idx_ec) else None,
                supplier=g(idx_sup), origin=g(idx_org), hs_suggested=g(idx_hs),
                confidence=0.85,
            ))
        for r in rows:
            joined = " ".join(r)
            if ("Rev C" in joined or "Rev B" in joined or "ERP" in joined) and "ECN" in joined:
                note_j = joined
                for ln in lines:
                    if ln["parent"] == name:
                        ln["notes"].append(f"sheet note: {note_j[:160]}")
    return lines, products


def parse_costing(data_root):
    sheets = xlsx_sheets(data_root / "04_Engineering/BOMs/AMB_Series_Costing_2026.xlsx")
    rows = sheets.get("Costing 2026", [])
    hdr_i = next((i for i, r in enumerate(rows) if r and r[0].startswith("Part no")), None)
    out = []
    if hdr_i is not None:
        hdr = rows[hdr_i]
        for r in rows[hdr_i + 1:]:
            if not r or not r[0].startswith("AMB-"):
                continue
            g = lambda lbl: r[_header_index(hdr, lbl) or 0] if _header_index(hdr, lbl) is not None and _header_index(hdr, lbl) < len(r) else ""
            out.append(rec(
                "cost_row",
                source="04_Engineering/BOMs/AMB_Series_Costing_2026.xlsx#Costing 2026",
                part=r[0], name=g("Name"), customer=g("Customer"),
                price_native=g("Price (native)"), fx=g("FX to CAD"),
                material_cad=float(g("Material CAD").replace(",", "") or 0) if g("Material CAD") else None,
                conversion_cad=float(g("Conversion CAD").replace(",", "") or 0) if g("Conversion CAD") else None,
                unit_cost_cad=float(g("Unit cost CAD").replace(",", "") or 0) if g("Unit cost CAD") else None,
                annual_volume=g("Annual volume"),
                confidence=0.85,
            ))
    return out


# --------------------------------------------------- trade workbooks (drafts)
def parse_origin_tracker(data_root):
    rows = xlsx_sheets(data_root / "05_Trade/CUSMA/Origin_Tracker_DRAFT_Kelsey.xlsx").get("Inputs", [])
    hdr_i = next((i for i, r in enumerate(rows) if r and "Input P/N" in " ".join(r)), None)
    out = []
    if hdr_i is None:
        return out
    hdr = rows[hdr_i]
    cols = {lbl: _header_index(hdr, lbl) for lbl in ["Input P/N", "Description", "Supplier", "Used in",
                                                     "HS (BOM)", "Supplier says", "Evidence on file",
                                                     "Origin", "Melt / cast", "Supplier CUSMA cert?", "Comment"]}
    for r in rows[hdr_i + 1:]:
        if not r or not r[cols["Input P/N"]] or "Fictitious" in " ".join(r) or r[cols["Input P/N"]].startswith("Still to do"):
            if r and "Still to do" in " ".join(r):
                out.append(rec("tracker_input", source="05_Trade/CUSMA/Origin_Tracker_DRAFT_Kelsey.xlsx",
                               input_pn="__TODO__", comment=" ".join(r)[:200], confidence=0.9))
            continue
        g = lambda lbl: (r[cols[lbl]] if cols[lbl] is not None and cols[lbl] < len(r) else "")
        out.append(rec(
            "tracker_input",
            source="05_Trade/CUSMA/Origin_Tracker_DRAFT_Kelsey.xlsx",
            input_pn=g("Input P/N"), description=g("Description"), supplier=g("Supplier"),
            used_in=g("Used in"), hs_bom=g("HS (BOM)"), supplier_says=g("Supplier says"),
            evidence_on_file=g("Evidence on file"), origin=g("Origin"), melt_cast=g("Melt / cast"),
            supplier_cusma_cert=g("Supplier CUSMA cert?"), comment=g("Comment"),
            confidence=0.8,
        ))
    return out


def parse_dpp_draft(data_root):
    rows = xlsx_sheets(data_root / "05_Trade/EU_DPP/DPP_Data_Draft_AMB-230_Paul.xlsx").get("DPP fields", [])
    hdr_i = next((i for i, r in enumerate(rows) if r and "Field (L&H request)" in " ".join(r)), None)
    out = []
    if hdr_i is None:
        return out
    for r in rows[hdr_i + 1:]:
        if len(r) < 3 or not r[1]:
            continue
        if "Fictitious" in " ".join(r) or r[1].startswith("Send to"):
            continue
        out.append(rec(
            "dpp_draft_row",
            source="05_Trade/EU_DPP/DPP_Data_Draft_AMB-230_Paul.xlsx",
            n=r[0], field_label=r[1], value=r[2] or None,
            unit=r[3] if len(r) > 3 else None, value_source=r[4] if len(r) > 4 else None,
            status=r[5] if len(r) > 5 else None, comment=r[6] if len(r) > 6 else None,
            confidence=0.8,
        ))
    return out


def parse_sec232(data_root):
    sheets = xlsx_sheets(data_root / "05_Trade/CUSMA/Section232_Response_Brennick_Apr2026.xlsx")
    rows = sheets.get("Summary", [])
    hdr_i = next((i for i, r in enumerate(rows) if r and r[0] == "APW part"), None)
    out = []
    if hdr_i is None:
        return out
    for r in rows[hdr_i + 1:]:
        if not r or not r[0].startswith("AMB-") or "Fictitious" in " ".join(r):
            continue
        out.append(rec(
            "sec232_row",
            source="05_Trade/CUSMA/Section232_Response_Brennick_Apr2026.xlsx#Summary",
            part=r[0], customer_pn=r[1] if len(r) > 1 else "", description=r[2] if len(r) > 2 else "",
            net_weight_kg=float(r[3] or 0), steel_kg=float(r[4] or 0), aluminium_kg=float(r[5] or 0),
            steel_melt=r[8] if len(r) > 8 else "", alu_smelt=r[9] if len(r) > 9 else "", hs=r[10] if len(r) > 10 else "",
            confidence=0.8,
        ))
    return out


# ------------------------------------------------------------------- certs
def parse_cusma_certs(data_root):
    out = []
    specs = [
        ("05_Trade/CUSMA/APW-CUSMA-2026-01_Certification_Brennick.pdf", "cusma", "completed certification (the template + a claim to verify)"),
    ]
    for rel, ctype, note in specs:
        text, _ = pdf_text(data_root / rel)
        cert_no = re.search(r"(APW-CUSMA-\d{4}-\d+)", text)
        blanket = re.search(r"From (20\d{2}-\d{2}-\d{2}) to (20\d{2}-\d{2}-\d{2})", text)
        goods = []
        for mt in re.finditer(r"(AMB-\d{3})\s+(.+?)\s+([A-Z]{2,4}-[A-Z0-9-]+)\s+(\d{4}\.\d{2})?\s*([A-Z])\b", text):
            goods.append({"part": mt.group(1), "desc": mt.group(2)[:60],
                          "customer_pn": mt.group(3), "hs": mt.group(4), "origin_criterion": mt.group(5)})
        out.append(rec(
            "cert", source=rel, cert_type=ctype,
            holder="Avonbrook Precision Works (Example) Inc.",
            cert_no=cert_no.group(1) if cert_no else None,
            blanket_from=blanket.group(1) if blanket else None,
            blanket_to=blanket.group(2) if blanket else None,
            goods=goods, reference_po="4500012877", notes=[note], confidence=0.6,
        ))
    # supplier-side certs and declarations
    supplier_docs = [
        ("03_Purchasing/Kestwood/Kestwood_CUSMA_Certification_2026.pdf", "cusma", "Kestwood Fastener Co.", 0.6),
        ("03_Purchasing/Valdora/Valdora_CUSMA_Certification_2026.pdf", "cusma", "Maquinados Técnicos Valdora, S.A. de C.V.", 0.6),
        ("03_Purchasing/Bayline/Bayline_Supplier_Declaration_May2026.pdf", "origin_declaration", "Bayline Industrial Supply (Example) Ltd.", 0.7),
    ]
    for rel, ctype, holder, conf in supplier_docs:
        text, _ = pdf_text(data_root / rel)
        goods = []
        refuses = "does not certify the origin" in text
        for line in text.splitlines():
            if HS_RX.search(line):
                goods.append({"line": line.strip()[:120], "hs": HS_RX.search(line).group(1)})
        out.append(rec(
            "cert", source=rel, cert_type=ctype, holder=holder, goods=goods,
            refuses_origin=refuses,
            notes=["REFUSES to certify origin (distributor stock)" if refuses else ""],
            language="fr" if "Facture" in text or "Québec" in text else "en",
            confidence=conf,
        ))
    return out


def inventory_plant_certs(manifest, data_root):
    """Presence-based cert records from the Prequal/ISO corners of the room."""
    found = []
    wanted = {
        "01_Company/Prequal_Certs/WCA_W47-1_Company_Certificate_2026.pdf": ("welding", "WCA W47.1 company welding certificate (2026)"),
        "01_Company/Prequal_Certs/CGL_Insurance_Certificate_2025-2026.pdf": ("insurance", "CGL insurance certificate"),
        "03_Purchasing/Kestwood/Kestwood_ISO9001.pdf": ("iso9001", "Kestwood ISO 9001:2015 certificate"),
        "03_Purchasing/Valdora/Valdora_ISO9001_MX-EX-7720.pdf": ("iso9001", "Valdora ISO 9001 certificate (MX registrar)"),
        "03_Purchasing/Alumarel_FR/Certificat_ISO9001_Alumarel.pdf": ("iso9001", "Alumarel ISO 9001 certificate (SCAN, OCR text on file)"),
        "03_Purchasing/Alumarel_FR/Lettre_renouvellement_ISO_reporte.pdf": ("iso_renewal_postponed", "Alumarel ISO renewal POSTPONED - letter"),
    }
    for rel, (ctype, desc) in wanted.items():
        exists = any(m["path"] == rel for m in manifest)
        found.append(rec("cert", source=rel, cert_type=ctype, holder=desc,
                         present=exists, confidence=0.5 if exists else 0.0))
    return found


# ---------------------------------------------------------------- mill certs
def parse_mtrs(manifest, triage_dir):
    out = []
    mtr_files = [m for m in manifest if "MTR" in Path(m["path"]).name]
    for m in mtr_files:
        text = m.get("ocr_text", "") or m["text"]
        if not text:
            continue
        heat = re.search(r"\b([A-Z]\d{5}|\d{6})\b", text) or re.search(r"heat[^\d\n]{0,20}([A-Z0-9]{5,8})", text, re.I)
        origin = re.search(r"Melted and manufactured in\s*\n?\s*([A-Za-z ,]+)", text)
        material = re.search(r"(ASTM [A-Z0-9 ]+|CSA [A-Z0-9. ]+)", text)
        out.append(rec(
            "mill_cert", source=m["path"],
            heat_no=heat.group(1) if heat else Path(m["path"]).stem.split("_")[-1],
            material=material.group(1).strip() if material else None,
            origin_country=origin.group(1).strip() if origin else None,
            extraction_method="regex+ocr",
            confidence=0.4,
            language="en",
        ))
    return out


# --------------------------------------------------------------- AP register
def parse_ap_register(data_root):
    path = data_root / "03_Purchasing/AP/AP_Invoice_Register_2026.xlsx"
    sheets = xlsx_sheets(path)
    out, header = [], None
    for name, rows in sheets.items():
        for r in rows:
            joined = " ".join(r)
            if "Fictitious" in joined:
                continue
            if header is None and ("inv" in joined.lower() or "date" in joined.lower()):
                header = r
            if "88412" in joined or "88105" in joined:
                out.append(rec("ap_entry", source=f"03_Purchasing/AP/AP_Invoice_Register_2026.xlsx#{name}",
                               reference=[c for c in r if c][:10], row=joined[:200],
                               interesting="88412" in joined, confidence=0.7))
    return out, header


# ------------------------------------------------------------------- emails
def extract_emails(manifest, data_root):
    out = []
    for m in manifest:
        if m["ext"] != ".eml":
            continue
        meta, body = read_eml(data_root / m["path"])
        out.append(rec(
            "email", source=m["path"],
            subject=meta.get("subject", "")[:120],
            date=meta.get("date", "")[:20],
            participants=meta.get("from", "")[:60],
            refs=sorted(set(PART_RX.findall(body + meta.get("subject", "")))),
            gist=re.sub(r"\s+", " ", body)[:140],
            confidence=0.7,
        ))
    return out
