"""File readers + typed-record helpers for the Avonbrook pipeline.

Every record is a dict with a required provenance base:
  source (data-room path), page, language, extraction_method,
  confidence (0-1), verified (false until a human flips it), notes[]
Collection validators check required keys per record kind.
"""
import csv
import email
import email.policy
import json
import re
from pathlib import Path

import openpyxl


def rec(kind, source, page=None, language="en", extraction_method="regex",
        confidence=0.5, verified=False, notes=None, **fields):
    """Build a typed collection record with provenance baked in."""
    out = {
        "kind": kind,
        "source": source,
        "page": page,
        "language": language,
        "extraction_method": extraction_method,
        "confidence": round(float(confidence), 2),
        "verified": False,  # only a human flips this in the review UI
        "notes": notes or [],
    }
    out.update(fields)
    return out


REQUIRED = {
    "invoice": ["doc_no", "supplier"],
    "purchase_order": ["po_no"],
    "edi_doc": ["transaction", "po_no"],
    "bom_line": ["parent", "input_pn"],
    "cost_row": ["part"],
    "tracker_input": ["input_pn"],
    "dpp_draft_row": ["field_label"],
    "cert": ["cert_type", "holder"],
    "mill_cert": ["heat_no"],
    "email": ["subject"],
    "sec232_row": ["part"],
    "ap_entry": ["reference"],
}


def validate(records):
    """Return (valid, rejected) lists; print why a record was rejected."""
    bad = []
    for r in records:
        req = REQUIRED.get(r.get("kind"), [])
        missing = [k for k in req if not r.get(k)]
        if missing:
            bad.append((r.get("source"), missing))
    return bad


# ---------------------------------------------------------------- file readers
def load_manifest(triage_dir):
    return json.load(open(Path(triage_dir) / "manifest.json"))


def pdf_text(path, max_pages=3):
    import pdfplumber
    try:
        with pdfplumber.open(path) as pdf:
            pages = []
            for p in pdf.pages[:max_pages]:
                pages.append(p.extract_text() or "")
            return "\n".join(pages), len(pdf.pages)
    except Exception:
        return "", 0


def xlsx_sheets(path, max_rows=400):
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    out = {}
    for name in wb.sheetnames:
        rows = []
        for i, row in enumerate(wb[name].iter_rows(values_only=True)):
            if i >= max_rows:
                break
            vals = [str(c).strip() if c is not None else "" for c in row]
            rows.append(vals)
        out[name] = rows
    wb.close()
    return out


def sheet_from_edgelist(path, max_rows=400):
    wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
    name = wb.sheetnames[0]
    out = []
    for i, row in enumerate(wb[name].iter_rows(values_only=True)):
        if i >= max_rows:
            break
        out.append([str(c).strip() if c is not None else "" for c in row])
    wb.close()
    return out


def read_eml(path):
    msg = email.message_from_file(open(path, encoding="utf-8", errors="replace"),
                                  policy=email.policy.default)
    body = ""
    if msg.is_multipart():
        for part in msg.walk():
            if part.get_content_type() == "text/plain" and not part.get_filename():
                body = str(part.get_content())
                break
    else:
        body = str(msg.get_content())
    return {
        "from": msg.get("From", ""),
        "to": msg.get("To", ""),
        "date": msg.get("Date", ""),
        "subject": msg.get("Subject", ""),
        "body": body,
    }, body


def ocr_sidecar_text(triage_dir, data_room_rel_path):
    p = Path(triage_dir) / "ocr_out" / (data_room_rel_path.replace("/", "__") + ".txt")
    return p.read_text() if p.exists() else ""


DISCLAIMER = re.compile(r"Fictitious company created|K-Dub Hacks 2026 FABIE|Sample document, not for payment")


def is_noise_row(vals):
    joined = " ".join(vals)
    return bool(DISCLAIMER.search(joined)) or (joined.strip() in ("",))
