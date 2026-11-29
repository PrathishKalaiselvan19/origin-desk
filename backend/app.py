#!/usr/bin/env python3
"""Avonbrook pipeline - local web app.

Front door: drop files on the page -> the pipeline classifies, categorizes and
explains relevancy (which CUSMA input it evidences / which DPP field it feeds /
ISO evidence / noise, and why). Collections browser with human `verified`
toggles written back to disk. Serves the demo pages + a live QR for this
machine's LAN URL (scan with a phone on the same Wi-Fi).

Run:  .venv/bin/python app.py            (default port 8877)
      .venv/bin/python app.py --port 9000
"""
import argparse
import hashlib
import io
import json
import re
import socket
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory

from avonbrook.triage import try_ocr

ROOT = Path(__file__).resolve().parent
OUT, DEMO, STATIC = ROOT / "out", ROOT / "demo", ROOT / "static"
TRIAGE = Path.home() / "Downloads" / "99_Misc_triage"
VERIFIED_PATH = OUT / "verified.json"
IS_SUBPROCESS_PY = sys.executable

app = Flask(__name__, static_folder=str(STATIC), static_url_path="/static")

# ------------------------------------------------------------------ references
BOM_BY_INPUT = {}        # part number -> [{parent, supplier, origin, ...}]
MD5_TO_PATHS = {}        # md5 -> [data-room paths]  (duplicate detection)
COLL_INDEX = {}

RE_SUPPLIERS = [
    (r"Ridgeharbour", "Ridgeharbour Steel Service Inc. (Hamilton, ON, Canada)"),
    (r"Bayline", "Bayline Industrial Supply (Mississauga, ON, Canada)"),
    (r"Jorvantek|Taichung", "Jorvantek Components (Taichung, Taiwan)"),
    (r"Kestwood", "Kestwood Fastener Co. (Sterling Heights, MI, USA)"),
    (r"Quillmont", "Quillmont Industrial Supply (Kitchener, ON, Canada)"),
    (r"Alumarel|Saint-Hyacinthe", "Alumarel inc. (Saint-Hyacinthe, QC, Canada)"),
    (r"Valdora|Saltillo", "Maquinados Técnicos Valdora (Saltillo, México)"),
    (r"Brennick", "Brennick Material Handling (Toledo, OH, USA) - CUSTOMER"),
    (r"Harrowgate", "Harrowgate Agri-Systems (Woodstock, ON) - CUSTOMER"),
    (r"Lindqvist", "Lindqvist & Haag (Bremen, Germany) - EU CUSTOMER"),
]
NOISE_RX = re.compile(r"holiday party|lunch order|hockey pool|fantasy|fantaisie", re.I)
PII_RX = re.compile(r"DO_NOT_SHARE|home phone|birth \(month|employee contact|emp no", re.I)
QUALITY_RX = re.compile(r"iso ?9001|clause|nonconform|n\.?c\.?r|calibrat|audit|work instruction|corrective action|c\.a\.?r\.?|training matrix|management review|welding procedure", re.I)
CUSMA_RX = re.compile(r"cusma|usmca|origin criterion|country of origin|certification of origin|rules of origin|hts|tariff", re.I)
DPP_RX = re.compile(r"product passport|dpp|recycled content|carbon footprint|substances of concern", re.I)
INVOICE_RX = re.compile(r"\binvoice\b|\bfacture\b|\bfactura\b|amount due|total due", re.I)
PO_RX = re.compile(r"purchase order|bon de commande|\bp\.?o\.?\s?-?\s?\d", re.I)
BOM_RX = re.compile(r"bill of material|parts? list|qty per|component_item|cornière", re.I)
MTR_RX = re.compile(r"mill test|material test|\bmtr\b|heat ?(no|number)|melted and manufactured", re.I)
FR_RX = re.compile(r"\b(fournisseur|certificat|usine|facture|cornière|acier|tôle)\b", re.I)
CERT_RX = re.compile(r"\bcertificat(e|ion)?s?\b|\bcertificates?\b|fiche technique|d[eé]claration", re.I)
PART_RX = re.compile(r"\b(?:AMB-\d{3}|RM-[A-Z]{2,8}-[A-Z0-9]+|PC-[A-Z]{2,}-[A-Z0-9]+|HW-[A-Z0-9-]+|CN-[A-Z0-9-]+|BMH-[A-Z0-9-]+|LH-SB-\d+)\b")
DOCNO_RX = re.compile(r"\b(?:INV-\d{2}-\d+|BAY-\d+|KF-\d+|QIS-INV-\d+|JVT-CI-\d+|FACTURA|FA-\d{2}-\d+|VAL-[A-Z]-\d+|HAG-PO-\d+|450\d{7}|PO-\d{2}-\d+|SO-\d{2}-\d+|NCR-\d+-\d+|CAR-\d+-\d+|QP-\d+|WPDS-\d+)\b", re.I)


def load_references():
    """Cross-reference sources for the 'criteria it fits' step."""
    BOM_BY_INPUT.clear()
    MD5_TO_PATHS.clear()
    coll_dir = OUT / "collections"
    if coll_dir.exists():
        for f in coll_dir.glob("*.json"):
            if f.name == "index.json":
                continue
            try:
                recs = json.loads(f.read_text())
            except Exception:
                continue
            kind = f.stem
            for r in recs:
                if kind == "bom_line":
                    BOM_BY_INPUT.setdefault(r.get("input_pn"), []).append(
                        {"parent": r.get("parent"), "supplier": r.get("supplier"),
                         "origin": r.get("origin"), "description": r.get("description"),
                         "qty": r.get("qty"), "uom": r.get("uom"), "hs_suggested": r.get("hs_suggested"),
                         "ext_cost_cad": r.get("ext_cost")})
                MD5_TO_PATHS.setdefault(str(r.get("md5")), []).append(r.get("source"))
    if TRIAGE.exists():
        mf = TRIAGE / "manifest.json"
        if mf.exists():
            try:
                for m in json.loads(mf.read_text()):
                    MD5_TO_PATHS.setdefault(m.get("md5"), []).append(m.get("path"))
            except Exception:
                pass


def load_verified():
    if VERIFIED_PATH.exists():
        try:
            return json.loads(VERIFIED_PATH.read_text())
        except Exception:
            return {}
    return {}


def save_verified(v):
    VERIFIED_PATH.parent.mkdir(parents=True, exist_ok=True)
    VERIFIED_PATH.write_text(json.dumps(v, indent=1))


# ------------------------------------------------------------ text extraction
def extract_text(name, data):
    """Return (text, meta) for a dropped file's bytes, by type."""
    sfx = Path(name).suffix.lower()
    meta = {}
    if sfx == ".pdf":
        import pdfplumber
        try:
            with pdfplumber.open(io.BytesIO(data)) as pdf:
                meta["pages"] = len(pdf.pages)
                meta["textless"] = sum(1 for p in pdf.pages[:2] if len((p.extract_text() or "").strip()) < 30) > 0
                return "\n".join((p.extract_text() or "") for p in pdf.pages[:3]), meta
        except Exception as e:
            return f"(unreadable pdf: {e})", meta
    if sfx in (".xlsx", ".xlsm"):
        import openpyxl
        try:
            wb = openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)
            meta["sheets"] = wb.sheetnames
            chunks = []
            for name_ in wb.sheetnames[:3]:
                chunks.append(f"[sheet {name_}]")
                for i, row in enumerate(wb[name_].iter_rows(values_only=True)):
                    if i > 8:
                        break
                    chunks.append(" | ".join(str(c) for c in row if c is not None)[:160])
            wb.close()
            return "\n".join(chunks), meta
        except Exception as e:
            return f"(unreadable xlsx: {e})", meta
    if sfx == ".docx":
        import docx
        try:
            d = docx.Document(io.BytesIO(data))
            return "\n".join(p.text for p in d.paragraphs[:60] if p.text.strip()), meta
        except Exception as e:
            return f"(unreadable docx: {e})", meta
    if sfx == ".eml":
        import email
        import email.policy
        msg = email.message_from_bytes(data, policy=email.policy.default)
        body = ""
        if msg.is_multipart():
            for part in msg.walk():
                if part.get_content_type() == "text/plain" and not part.get_filename():
                    body = str(part.get_content())
                    break
        else:
            body = str(msg.get_content())
        meta["header"] = f'{msg.get("From","")} | {msg.get("Subject","")}'
        return (meta["header"] + "\n" + body), meta
    if sfx in (".jpg", ".jpeg", ".png"):
        from PIL import Image
        try:
            with Image.open(io.BytesIO(data)) as im:
                meta["pixels"] = list(im.size)
                meta["needs_ocr"] = True
        except Exception:
            meta["unreadable_image"] = True
        ocr = try_ocr(data, sfx)
        if ocr:
            meta.pop("needs_ocr")
            meta["ocr"] = True
            return ocr, meta
        return "", meta
    # .txt .csv .edi .ics or unknown -> try utf-8
    return data.decode("utf-8", errors="replace")[:4000], meta


# ------------------------------------------------------------------ classifier
def analyze(name, data):
    text, meta = extract_text(name, data)
    digest = hashlib.md5(data).hexdigest()
    hay = (name + "\n" + text)
    low = hay.lower()
    tags = []
    for tag, rx in [("cusma", CUSMA_RX), ("dpp", DPP_RX), ("invoice", INVOICE_RX), ("po", PO_RX),
                    ("bom", BOM_RX), ("mtr", MTR_RX), ("quality_iso", QUALITY_RX), ("fr", FR_RX),
                    ("noise", NOISE_RX), ("pii", PII_RX), ("cert", CERT_RX)]:
        if rx.search(hay):
            tags.append(tag)

    parts = sorted(set(PART_RX.findall(hay)))
    docnos = sorted(set(DOCNO_RX.findall(hay)))
    supplier = next((label for pat, label in RE_SUPPLIERS if re.search(pat, hay)), None)
    is_image = Path(name).suffix.lower() in (".jpg", ".jpeg", ".png")

    dup = MD5_TO_PATHS.get(digest) or []
    own = str(name)
    recognized = False
    if dup:
        others = [p for p in dup if p and p != own and not p.endswith("/" + own)]
        if others:
            tags.append("duplicate")
            dup = others[:3]
        else:  # checksum matches only this file's own corpus entry -> recognition
            recognized = True
            dup = None

    # ---- criteria: cross-reference the part graph
    part_hits = []
    for pn in parts:
        for row in BOM_BY_INPUT.get(pn, [])[:3]:
            part_hits.append({"part": pn, "used_in": row["parent"], "supplier": row["supplier"],
                              "origin": row["origin"], "qty": row["qty"], "uom": row["uom"],
                              "hs_suggested": row.get("hs_suggested")})
    for pn in parts:  # part numbers with no BOM input row get an honest label
        if pn in BOM_BY_INPUT or any(h["part"] == pn for h in part_hits):
            continue
        if pn.startswith("AMB-"):
            part_hits.append({"part": pn, "used_in": None, "note": "exported product line (parent item) - look up its inputs in the CUSMA tracker"})
        elif pn.startswith(("BMH-", "LH-SB-", "HAG-")):
            part_hits.append({"part": pn, "used_in": None, "note": "customer's part number for an Avonbrook product"})
        else:
            part_hits.append({"part": pn, "used_in": None, "note": "not in engineering BOM - check sales/EU order context"})

    # ---- relevance verdict, in order of precedence
    if "pii" in tags:
        category, verdict = "PII - GOVERNANCE", (
            "Personal/employee data detected. Excluded from the corpus: a compliance pipeline must never "
            "ingest or republish personnel data. Park with a reason, show it in the demo.")
    elif "noise" in tags:
        category, verdict = "noise - parked", ("Personal/office content, no trade or quality signal. "
                                               "Parked out of the corpus - and shown, not silently dropped.")
    elif "dpp" in tags or DPP_RX.search(hay):
        category = "EU DPP document"
        verdict = "Feeds Digital Product Passport fields (recycled content, carbon, substances of concern) - note whether values are typical or lot-level."
    elif "mtr" in tags or (is_image and re.search(r"heat|mtr", low)):
        category = "mill certificate / MTR"
        verdict = ("Origin evidence: mill test reports prove melt/cast country for a metal input. "
                   "This is the document a CUSMA verification visit asks for.")
    elif "cusma" in tags and any(k in low for k in ("certification of origin", "origin criterion", "supplier declaration")):
        if "does not certify the origin" in low or "ne certifie pas" in low:
            category, verdict = "origin declaration - REFUSAL", ("This declaration does NOT certify origin (distributor stock, multiple sources). "
                                                                "Exactly the kind of honest gap the tracker must surface to a human - do not paper over it.")
        else:
            category = "certification of origin"
            verdict = "Certifies originating status of goods - load-bearing for the CUSMA tracker; compare against the importer's stated HTS."
    elif "cusma" in tags:
        category, verdict = "trade compliance doc", "Trade/compliance context (tariffs, broker, declarations) - informs origin and duty exposure."
    elif "cert" in tags and re.search(r"certificat|certificate|fiche technique|d[eé]claration", (name + "\n" + hay[:400]).lower()):
        category, verdict = "supplier certificate / declaration", ("Certification or declaration from a supplier or authority (origin, material analysis, "
                                                                   "calibration, ISO status). Evidence for the CUSMA tracker AND the ISO 9001 readiness map - "
                                                                   "one document, two tracks.")
    elif QUALITY_RX.search(text) and "invoice" not in tags:
        category, verdict = "quality document (Track 3)", ("ISO 9001 evidence: procedures, records, audits, calibration or training. "
                                                          "Maps to clauses 4-10 for the readiness tool - and the same file can crosswalk "
                                                          "into Track 2 as supplier/equipment context.")
    elif "invoice" in tags:
        category = "invoice"
        verdict = ("Supplier or customer invoice: value evidence for CUSMA input cost and AP/receivable tracking. "
                   "Check date, currency and totals against the PO and register.")
    elif "po" in tags:
        category, verdict = "purchase order", "Ties a supplier's deliveries to an internal PO line - links input parts to their buying records."
    elif "bom" in tags or any(h.get("used_in") for h in part_hits):
        category, verdict = "BOM / engineering", "Bill-of-materials content: defines which purchased inputs constitute each AMB part."
    elif is_image and not text.strip():
        category, verdict = "image / scan", "Photo or scan with no machine-readable text yet - flagged for the OCR/vision pass; never guessed at."
    else:
        category = "other"
        verdict = "No strong trade/quality signal found - kept in context bucket, human decides."

    if "fr" in tags and text.strip():
        verdict += " (French-language document - queued for the FR extraction pass, not dropped.)"

    confidence = 0.75 if category not in ("other",) else 0.35
    if is_image:
        confidence = 0.5
    key_ver = hashlib.sha1(f"{category}|{docnos[0] if docnos else name}|{digest[:8]}".encode()).hexdigest()[:12]

    return {
        "name": name,
        "md5": digest,
        "size": len(data),
        "pages": meta.get("pages"),
        "sheets": meta.get("sheets"),
        "pixels": meta.get("pixels"),
        "needs_ocr": bool(meta.get("needs_ocr")),
        "ocr": bool(meta.get("ocr")),
        "tags": tags,
        "category": category,
        "supplier_or_customer": supplier,
        "doc_numbers": docnos,
        "part_matches": part_hits,
        "snippet": re.sub(r"\s+", " ", text)[:240],
        "verdict": verdict,
        "confidence": confidence,
        "duplicate_of": dup if dup else None,
        "recognized_in_corpus": recognized,
        "verified": False,
        "verify_key": key_ver,
    }


# ------------------------------------------------------------------ zip ingest
ZIP_MAGIC = (b"PK\x03\x04", b"PK\x05\x06", b"PK\x07\x08")
ZIP_LIMITS = {"files": 2000, "total_bytes": 600 * 1024 * 1024, "per_file": 40 * 1024 * 1024, "depth": 3}


def _safe_zip_rel(name):
    parts = [p for p in str(name).replace("\\", "/").split("/") if p not in ("", ".", "..")]
    return "/".join(parts)


# zip-based formats that must be analyzed as-is, never unpacked
OFFICE_CONTAINER_EXT = {".xlsx", ".xlsm", ".xlsb", ".docx", ".pptx", ".dotx", ".odt",
                        ".ods", ".odp", ".epub", ".jar", ".apk", ".whl"}


def _looks_like_archive(fname, data):
    if fname.lower().endswith(".zip"):
        return True
    if data[:4] in ZIP_MAGIC:
        return Path(fname).suffix.lower() not in OFFICE_CONTAINER_EXT
    return False


def _strip_common_root(paths):
    """Drop the zip's wrapper folder ('99_Misc/...') so the structure matches a folder drop."""
    if len(paths) < 2 or not all("/" in p for p in paths):
        return False
    return len({p.split("/", 1)[0] for p in paths}) == 1


def process_zip(data, stage, inbox, prefix="", depth=0, budget=None):
    """Unpack an uploaded zip (incl. nested zips) preserving structure; analyze every entry."""
    import zipfile
    budget = budget or {"files": 0, "bytes": 0}
    results = []
    try:
        zf = zipfile.ZipFile(io.BytesIO(data))
    except Exception as e:
        return [{"name": prefix or "archive", "error": f"unreadable archive: {e}"}]
    entries = []
    for info in zf.infolist():
        if info.is_dir():
            continue
        rel = _safe_zip_rel(info.filename)
        if not rel or rel.startswith("__MACOSX") or Path(rel).name == ".DS_Store":
            continue
        entries.append((rel, info))
    if depth == 0 and _strip_common_root([r for r, _ in entries]):
        entries = [(r.split("/", 1)[1], i) for r, i in entries]
    for rel, info in entries:
        budget["files"] += 1
        budget["bytes"] += info.file_size
        full_rel = f"{prefix}/{rel}" if prefix else rel
        if (budget["files"] > ZIP_LIMITS["files"] or budget["bytes"] > ZIP_LIMITS["total_bytes"]
                or info.file_size > ZIP_LIMITS["per_file"]):
            results.append({"name": full_rel, "error": "skipped: extraction limits exceeded"})
            continue
        try:
            content = zf.read(info)
        except Exception as e:
            results.append({"name": full_rel, "error": f"could not extract ({e})"})
            continue
        if full_rel.lower().endswith(".zip") and depth < ZIP_LIMITS["depth"]:
            parent = "/".join(full_rel.split("/")[:-1])
            results.extend(process_zip(content, stage, inbox, prefix=parent,
                                       depth=depth + 1, budget=budget))
            continue
        if stage:
            dst = inbox / full_rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            dst.write_bytes(content)
        try:
            results.append(analyze(full_rel, content))
        except Exception as e:
            results.append({"name": full_rel, "error": f"{type(e).__name__}: {e}"})
    return results


# ---------------------------------------------------------------------- routes
@app.get("/")
def home():
    return send_from_directory(STATIC, "index.html")


@app.get("/demo/<path:p>")
def demo(p):
    return send_from_directory(DEMO, p)


@app.get("/qr.png")
def qr():
    import qrcode
    buf = io.BytesIO()
    qrcode.make(f"http://{lan_ip()}:{PORT}/").save(buf, "PNG")
    buf.seek(0)
    return buf.read(), 200, {"Content-Type": "image/png"}


@app.get("/api/state")
def state():
    v = load_verified()
    discs = []
    dp = OUT / "discrepancies.json"
    if dp.exists():
        try:
            discs = json.loads(dp.read_text())
        except Exception:
            pass
    llm = "ready" if (ROOT / ".env").exists() and any(
        ln.strip().startswith("SPUR_API_KEY=") and len(ln.strip().split("=", 1)[1]) > 0
        for ln in (ROOT / ".env").read_text().splitlines()) else "no key - deterministic mode"
    coll = COLL_INDEX if COLL_INDEX else {}
    idx = OUT / "collections" / "index.json"
    if idx.exists():
        try:
            coll = json.loads(idx.read_text())
        except Exception:
            pass
    inbox = OUT / "ingest" / "inbox"
    staged = sum(1 for p in inbox.rglob("*") if p.is_file()) if inbox.exists() else 0
    return jsonify({"collections": coll, "verified_count": len(v), "llm": llm,
                    "discrepancies": len(discs), "here": f"http://{lan_ip()}:{PORT}",
                    "ingest": {"staged_files": staged,
                               "built": (ROOT / "demo_ingest" / "index.html").exists()}})


@app.get("/api/collection/<kind>")
def collection(kind):
    f = OUT / "collections" / f"{kind}.json"
    if not f.exists():
        return jsonify([])
    recs = json.loads(f.read_text())
    v = load_verified()
    for r in recs:
        key = f"{kind}|{r.get('source')}"
        r["verified"] = bool(v.get(key, {}).get("verified"))
        r["verify_key"] = key
    return jsonify(recs)


@app.post("/api/verify")
def verify():
    body = request.get_json(force=True)
    key = body.get("key")
    if not key:
        return jsonify({"ok": False, "err": "key required"}), 400
    who = (body.get("by") or "reviewer").strip()[:60]
    v = load_verified()
    if body.get("verified") is False:
        v.pop(key, None)
        state_ = False
    else:
        v[key] = {"verified": True, "by": who,
                  "at": datetime.now(timezone.utc).isoformat(timespec="seconds")}
        state_ = True
    save_verified(v)
    return jsonify({"ok": True, "key": key, "verified": state_, "by": who})


@app.post("/api/classify")
def classify_files():
    results = []
    files = []
    for k in request.files.keys():
        files.extend(request.files.getlist(k))
    if not files and request.content_type and "multipart" not in request.content_type.lower():
        return jsonify([{"error": "send files as multipart/form-data"}]), 400
    stage = request.form.get("stage") == "1"
    inbox = OUT / "ingest" / "inbox"
    for fs in files:
        fname = (fs.filename or fs.name or "file")
        data = fs.read()
        if len(data) > 40 * 1024 * 1024:
            results.append({"name": fname, "error": "file too large (>40MB)"})
            continue
        if _looks_like_archive(fname, data):
            results.extend(process_zip(data, stage, inbox))
            continue
        if stage:  # preserve dropped folder structure for the full-build step
            rel = "/".join(p for p in fname.replace("\\", "/").split("/")
                           if p not in ("", ".", ".."))
            if rel:
                dst = inbox / rel
                dst.parent.mkdir(parents=True, exist_ok=True)
                dst.write_bytes(content := data)
        try:
            results.append(analyze(fs.filename, data))
        except Exception as e:
            results.append({"name": fs.filename, "error": f"{type(e).__name__}: {e}"})
    return jsonify(results)


@app.post("/api/build")
def build_dropped_folder():
    """Triage the staged dropped folder and run the FULL pipeline against it:
    manifest + OCR -> collections -> CUSMA tracker + passport pages -> demo_ingest/."""
    ws = OUT / "ingest"
    inbox = ws / "inbox"
    n = sum(1 for p in inbox.rglob("*") if p.is_file()) if inbox.exists() else 0
    if n == 0:
        return jsonify({"ok": False, "err": "nothing staged yet - drop a folder first (drops stage automatically)"}), 400
    t = subprocess.run([IS_SUBPROCESS_PY, "-m", "avonbrook.triage", "--data", str(inbox),
                        "--out", str(ws / "triage"), "--filter", str(ws / "staged_filter")],
                       cwd=str(ROOT), capture_output=True, text=True, timeout=1800)
    if t.returncode != 0:
        return jsonify({"ok": False, "stage": "triage", "err": ((t.stderr or t.stdout) or "")[-600:]})
    p = subprocess.run([IS_SUBPROCESS_PY, str(ROOT / "run.py"), "--data", str(inbox),
                        "--triage", str(ws / "triage"), "--filter", str(ws / "staged_filter"),
                        "--out", str(ROOT / "out_ingest"), "--demo", str(ROOT / "demo_ingest")],
                       cwd=str(ROOT), capture_output=True, text=True, timeout=1800)
    tail = "\n".join((p.stdout or p.stdout or "").splitlines()[-8:])
    summary = {}
    sf = ws / "triage" / "summary.json"
    if sf.exists():
        try:
            summary = json.loads(sf.read_text())
        except Exception:
            pass
    ok = p.returncode == 0
    return jsonify({
        "ok": ok, "stage": "pipeline" if ok else "pipeline-failed", "files": n,
        "triage": summary, "log": tail if ok else ((p.stderr or "")[-400:] or tail),
        "links": {"index": "/demo_ingest/index.html",
                  "passport": "/demo_ingest/amb230_passport.html",
                  "tracker": "/demo_ingest/cusma_tracker.html"},
    })


@app.post("/api/reset")
def reset_demo():
    """Clear human approvals so a fresh demo run starts clean."""
    if VERIFIED_PATH.exists():
        VERIFIED_PATH.unlink()
    return jsonify({"ok": True, "cleared": "verified badge records"})


@app.get("/site/")
def site_index():
    return send_from_directory(ROOT / "site", "index.html")


@app.get("/site/<path:p>")
def site_static(p):
    """Serve the Vercel-bound static site locally for preview."""
    return send_from_directory(ROOT / "site", p)


@app.get("/demo_ingest/<path:p>")
def demo_ingested(p):
    return send_from_directory(ROOT / "demo_ingest", p)


@app.post("/api/rerun")
def rerun():
    proc = subprocess.run([IS_SUBPROCESS_PY, str(ROOT / "run.py")],
                          cwd=str(ROOT), capture_output=True, text=True, timeout=300)
    load_references()
    tail = "\n".join((proc.stdout or "").splitlines()[-6:]) + "\n" + "\n".join((proc.stderr or "").splitlines()[-3:])
    return jsonify({"ok": proc.returncode == 0, "tail": tail.strip()})


def lan_ip():
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        s.close()
        return ip
    except Exception:
        return "localhost"


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8877)
    PORT = ap.parse_args().port
    load_references()
    print(f"Avonbrook app on http://{lan_ip()}:{PORT}  (QR: http://{lan_ip()}:{PORT}/qr.png)")
    app.run(host="0.0.0.0", port=PORT, debug=False)
