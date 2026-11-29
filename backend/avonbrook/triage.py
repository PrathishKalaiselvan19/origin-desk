#!/usr/bin/env python3
"""Stage-1 triage for an arbitrary dropped folder.

Builds exactly what run.py expects (manifest.json, manifest_curated.csv,
duplicates.txt) from ANY folder of messy documents, so a dropped folder can
drive the full pipeline:

  .venv/bin/python -m avonbrook.triage --data <folder> --out <triage-dir> \
      --filter <staged-evidence-dir>

Deterministic extraction per file type, md5 duplicate detection, PII/noise
bucketing, macOS Vision OCR for scans/photos when the helper venv exists
(graceful "needs OCR" flag otherwise). Nothing here talks to Flask or any
API key — the company's data stays on its own machine.
"""
import argparse
import csv
import hashlib
import json
import re
import subprocess
import sys
import tempfile
from datetime import datetime, timezone
from pathlib import Path

# ------------------------------------------------------------------ constants
NOISE_RX = re.compile(r"holiday party|lunch order|hockey pool|fantasy|fantaisie", re.I)
PII_RX = re.compile(r"DO_NOT_SHARE|home phone|birth \(month|employee contact|emp no", re.I)
QUALITY_STRONG = re.compile(r"ISO ?9001|nonconform|calibrat|work instruction|management review|internal audit|corrective action", re.I)
FR_RX = re.compile(r"\b(fournisseur|certificat|usine|facture|cornière|acier|tôle)\b", re.I)
QUALITY_CONTEXT = ("06_Quality", "ty", "Quality", "quality")

OCR_VENV = Path.home() / ".cache" / "avonbrook-ocr-venv" / "bin" / "python"

CORE = "01_CORE_TRACK2"
QUALITY_B = "02_TRACK3_QUALITY"
CONTEXT_B = "04_CONTEXT_SUPPORT"
NOISE_B = "05_NOISE_PARKED"


def bucket_for(rel, text, meta):
    top = rel.split("/", 1)[0]
    if PII_RX.search(text) or NOISE_RX.search(rel + " " + text):
        return NOISE_B
    if any(k in top for k in ("06_Quality", "ty")) or QUALITY_STRONG.search(text):
        return QUALITY_B
    if top.startswith("01_Company"):
        return CONTEXT_B
    return CORE


def try_ocr(data, sfx, langs=("en-US", "fr-CA", "fr-FR")):
    """Optional macOS Vision OCR. Returns text or None."""
    if not OCR_VENV.exists() or sfx not in (".jpg", ".jpeg", ".png"):
        return None
    tmp = None
    try:
        with tempfile.NamedTemporaryFile(suffix=sfx, delete=False) as f:
            f.write(data)
            tmp = f.name
        code = (
            "from Foundation import NSURL\n"
            "from Quartz import CGImageSourceCreateWithURL, CGImageSourceCreateImageAtIndex\n"
            "from Vision import VNImageRequestHandler, VNRecognizeTextRequest\n"
            "import pathlib\n"
            f"p=pathlib.Path({tmp!r})\n"
            "u=NSURL.fileURLWithPath_(str(p))\n"
            "s=CGImageSourceCreateWithURL(u,None); cg=CGImageSourceCreateImageAtIndex(s,0,None)\n"
            "h=VNImageRequestHandler.alloc().initWithCGImage_options_(cg,None)\n"
            "r=VNRecognizeTextRequest.alloc().init(); r.setRecognitionLanguages_(['en-US','fr-CA','fr-FR'])\n"
            "h.performRequests_error_([r],None)\n"
            "print('\\n'.join(o.topCandidates_(1)[0].string() for o in r.results() if o.topCandidates_(1)))"
        )
        out = subprocess.run([str(OCR_VENV), "-c", code], capture_output=True, text=True, timeout=90)
        return out.stdout.strip() or None
    except Exception:
        return None
    finally:
        if tmp:
            Path(tmp).unlink(missing_ok=True)


def md5_file(p):
    h = hashlib.md5()
    with open(p, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def extract(path):
    """(text, meta, error) for one file, by type."""
    sfx = path.suffix.lower()
    meta = {}
    try:
        if sfx == ".pdf":
            import pdfplumber
            with pdfplumber.open(path) as pdf:
                meta["pages"] = len(pdf.pages)
                first = pdf.pages[0].extract_text() or ""
                meta["textless"] = len(first.strip()) < 30
                return "\n".join((p.extract_text() or "") for p in pdf.pages[:2])[:1500], meta, None
        if sfx in (".xlsx", ".xlsm"):
            import openpyxl
            wb = openpyxl.load_workbook(path, read_only=True, data_only=True)
            meta["sheets"] = wb.sheetnames
            chunks = []
            for name in wb.sheetnames[:3]:
                chunks.append(f"[sheet {name}]")
                for i, row in enumerate(wb[name].iter_rows(values_only=True)):
                    if i > 6:
                        break
                    chunks.append(" | ".join(str(c) for c in row if c is not None)[:160])
            wb.close()
            return "\n".join(chunks)[:1500], meta, None
        if sfx == ".docx":
            import docx
            d = docx.Document(str(path))
            return "\n".join(p.text for p in d.paragraphs[:60] if p.text.strip())[:1500], meta, None
        if sfx == ".eml":
            import email
            import email.policy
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
            meta["subj"] = msg.get("Subject", "")[:120]
            return (msg.get("Subject", "") + "\n" + body)[:1500], meta, None
        if sfx in (".jpg", ".jpeg", ".png"):
            from PIL import Image
            try:
                with Image.open(path) as im:
                    meta["pixels"] = list(im.size)
            except Exception:
                meta["unreadable_image"] = True
            return "", meta, None
        return path.read_bytes().decode("utf-8", errors="replace")[:1500], meta, None
    except Exception as e:
        return "", meta, f"{type(e).__name__}: {e}"


def build(data_dir, out_dir, staged_filter=None, do_ocr=True):
    data_dir = Path(data_dir).resolve()
    out_dir = Path(out_dir).resolve()
    out_dir.mkdir(parents=True, exist_ok=True)
    records, ocr_done = [], 0
    for p in sorted(data_dir.rglob("*")):
        if not p.is_file():
            continue
        rel = str(p.relative_to(data_dir))
        text, meta, err = extract(p)
        ocr_text = ""
        if do_ocr and (meta.get("textless") or p.suffix.lower() in (".jpg", ".jpeg", ".png")):
            # render textless PDFs first, then OCR both kinds
            if p.suffix.lower() == ".pdf":
                try:
                    import pypdfium2 as pdfium
                    doc = pdfium.PdfDocument(str(p))
                    import PIL.Image
                    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as f:
                        doc[0].render(scale=200 / 72).to_pil().save(f, format="PNG")
                        png = Path(f.name)
                    got = try_ocr(png.read_bytes(), ".png")
                    png.unlink(missing_ok=True)
                except Exception:
                    got = None
            else:
                got = try_ocr(p.read_bytes(), p.suffix.lower())
            if got:
                ocr_text = got
                ocr_done += 1
        hay = rel + "\n" + text + "\n" + ocr_text
        records.append({
            "path": rel,
            "folder": p.parent.name,
            "top_folder": rel.split("/", 1)[0],
            "name": p.name,
            "ext": p.suffix.lower(),
            "size": p.stat().st_size,
            "md5": md5_file(p),
            "fr": bool(FR_RX.search(hay)),
            "tags": [t for t, rx in (("noise", NOISE_RX), ("pii", PII_RX)) if rx.search(hay)],
            "meta": meta,
            "error": err,
            "text": re.sub(r"\s+", " ", text or "").strip()[:1500],
            "ocr_text": ocr_text,
        })

   # stamped report reads
    (out_dir / "manifest.json").write_text(json.dumps(records, indent=1))

    # curated manifest (buckets) + staged evidence copies
    rows = []
    for r in records:
        b = bucket_for(r["path"], r["text"], r["meta"])
        r["bucket"] = b
        rows.append({"path": r["path"], "bucket": b})
    with open(out_dir / "manifest_curated.csv", "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=["path", "bucket"])
        w.writeheader()
        w.writerows(rows)
    if staged_filter:
        staged_filter = Path(staged_filter).resolve()
        for r in records:
            dst = staged_filter / r["bucket"] / r["path"]
            dst.parent.mkdir(parents=True, exist_ok=True)
            src = data_dir / r["path"]
            if src.exists() and not dst.exists():
                import shutil
                shutil.copy2(src, dst)

    # duplicate groups
    by_hash = {}
    for r in records:
        by_hash.setdefault(r["md5"], []).append(r["path"])
    with open(out_dir / "duplicates.txt", "w") as f:
        for h, paths in by_hash.items():
            if len(paths) > 1:
                f.write(h[:8] + " : " + " == ".join(paths) + "\n")

    summary = {
        "generated_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "files": len(records),
        "ocr_texts": ocr_done,
        "errors": sum(1 for r in records if r["error"]),
        "buckets": {b: sum(1 for r in records if r["bucket"] == b)
                    for b in (CORE, QUALITY_B, CONTEXT_B, NOISE_B)},
        "duplicate_groups": sum(1 for v in by_hash.values() if len(v) > 1),
    }
    (out_dir / "summary.json").write_text(json.dumps(summary, indent=1))
    print(json.dumps(summary))
    return summary


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--filter", dest="filter_", default=None)
    ap.add_argument("--no-ocr", action="store_true")
    a = ap.parse_args()
    ok = build(a.data, a.out, staged_filter=a.filter_ or None, do_ocr=not a.no_ocr)
    sys.exit(0 if ok else 1)
