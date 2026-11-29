"""Build a machine-readable inventory of the Avonbrook data room.

Pre-computes what an agent would otherwise re-derive one file at a time:
page counts, whether a PDF has a real text layer or needs OCR, detected
language, content hash (for duplicate/revision grouping), and image size.

Usage:
    .venv/Scripts/python.exe tools/inventory.py
Outputs:
    Data/_inventory.json
    Data/_inventory.csv
"""

from __future__ import annotations

import csv
import hashlib
import json
import mimetypes
import os
from collections import defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "Data" / "Avonbrook"
TEXT_EXTS = {".csv", ".txt", ".edi", ".ics", ".json"}
IMAGE_EXTS = {".jpg", ".jpeg", ".png", ".tif", ".tiff", ".bmp"}


def sha256_of(path: Path, chunk: int = 1 << 20) -> str:
    h = hashlib.sha256()
    with path.open("rb") as fh:
        while True:
            block = fh.read(chunk)
            if not block:
                break
            h.update(block)
    return h.hexdigest()


def detect_lang(text: str) -> str | None:
    text = text.strip()
    if len(text) < 40:
        return None
    try:
        from langdetect import DetectorFactory, detect

        DetectorFactory.seed = 0
        return detect(text[:3000])
    except Exception:
        return None


def pdf_info(path: Path) -> dict:
    info: dict = {}
    try:
        import pymupdf

        with pymupdf.open(path) as doc:
            pages = len(doc)
            chars = sum(len(page.get_text().strip()) for page in doc)
            info["pages"] = pages
            info["text_chars"] = chars
            info["has_text_layer"] = chars >= 50 * max(pages, 1)
            info["ocr_needed"] = not info["has_text_layer"]
            if info["has_text_layer"]:
                sample = "\n".join(page.get_text() for page in doc)[:3000]
                info["lang"] = detect_lang(sample)
    except Exception as exc:  # noqa: BLE001 - inventory must not abort on one bad file
        info["error"] = f"pdf: {type(exc).__name__}: {exc}"
    return info


def xlsx_info(path: Path) -> dict:
    info: dict = {}
    try:
        from openpyxl import load_workbook

        wb = load_workbook(path, read_only=True, data_only=True)
        info["sheets"] = wb.sheetnames
        info["sheet_count"] = len(wb.sheetnames)
        wb.close()
    except Exception as exc:  # noqa: BLE001
        info["error"] = f"xlsx: {type(exc).__name__}: {exc}"
    return info


def docx_info(path: Path) -> dict:
    info: dict = {}
    try:
        import docx

        d = docx.Document(path)
        paras = [p.text for p in d.paragraphs if p.text.strip()]
        info["paragraphs"] = len(paras)
        info["word_count"] = sum(len(p.split()) for p in paras)
        if paras:
            info["lang"] = detect_lang("\n".join(paras))
    except Exception as exc:  # noqa: BLE001
        info["error"] = f"docx: {type(exc).__name__}: {exc}"
    return info


def eml_info(path: Path) -> dict:
    info: dict = {}
    try:
        import email
        from email import policy

        with path.open("rb") as fh:
            msg = email.message_from_binary_file(fh, policy=policy.default)
        info["subject"] = str(msg.get("subject", ""))[:200]
        info["from"] = str(msg.get("from", ""))[:200]
        info["to"] = str(msg.get("to", ""))[:200]
        info["date"] = str(msg.get("date", ""))[:60]
        body = msg.get_body(preferencelist=("plain",))
        if body is not None:
            text = body.get_content()[:3000]
            info["lang"] = detect_lang(text)
    except Exception as exc:  # noqa: BLE001
        info["error"] = f"eml: {type(exc).__name__}: {exc}"
    return info


def text_info(path: Path) -> dict:
    info: dict = {}
    try:
        raw = path.read_text(encoding="utf-8", errors="replace")
        info["chars"] = len(raw)
        info["lang"] = detect_lang(raw)
    except Exception as exc:  # noqa: BLE001
        info["error"] = f"text: {type(exc).__name__}: {exc}"
    return info


def image_info(path: Path) -> dict:
    info: dict = {}
    try:
        from PIL import Image

        with Image.open(path) as img:
            info["width"], info["height"] = img.size
            info["ocr_needed"] = True
    except Exception as exc:  # noqa: BLE001
        info["error"] = f"image: {type(exc).__name__}: {exc}"
    return info


def main() -> None:
    rows: list[dict] = []
    for path in sorted(DATA.rglob("*")):
        if not path.is_file():
            continue
        rel = path.relative_to(ROOT).as_posix()
        ext = path.suffix.lower()
        entry: dict = {
            "path": rel,
            "name": path.name,
            "folder": path.parent.relative_to(ROOT).as_posix(),
            "ext": ext,
            "size_bytes": path.stat().st_size,
            "mime": mimetypes.guess_type(path.name)[0],
            "sha256": sha256_of(path),
        }
        if ext == ".pdf":
            entry.update(pdf_info(path))
        elif ext in {".xlsx", ".xlsm"}:
            entry.update(xlsx_info(path))
        elif ext == ".docx":
            entry.update(docx_info(path))
        elif ext == ".eml":
            entry.update(eml_info(path))
        elif ext in IMAGE_EXTS:
            entry.update(image_info(path))
        elif ext in TEXT_EXTS:
            entry.update(text_info(path))
        rows.append(entry)

    dupes: dict[str, list[str]] = defaultdict(list)
    for row in rows:
        dupes[row["sha256"]].append(row["path"])
    dupe_groups = {h: paths for h, paths in dupes.items() if len(paths) > 1}
    for row in rows:
        group = dupe_groups.get(row["sha256"])
        row["duplicate_of"] = [p for p in group if p != row["path"]] if group else []

    ocr = [r["path"] for r in rows if r.get("ocr_needed")]
    langs: dict[str, int] = defaultdict(int)
    for row in rows:
        if row.get("lang"):
            langs[row["lang"]] += 1

    ext_counts: dict[str, int] = defaultdict(int)
    for row in rows:
        ext_counts[row["ext"]] += 1

    summary = {
        "file_count": len(rows),
        "by_ext": dict(sorted(ext_counts.items())),
        "needs_ocr_count": len(ocr),
        "needs_ocr": ocr,
        "duplicate_groups": len(dupe_groups),
        "duplicate_groups_detail": list(dupe_groups.values()),
        "detected_languages": dict(langs),
        "errors": [r["path"] for r in rows if "error" in r],
    }

    out_json = ROOT / "Data" / "_inventory.json"
    out_json.write_text(
        json.dumps({"summary": summary, "files": rows}, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )

    cols = [
        "path", "ext", "size_bytes", "pages", "text_chars", "has_text_layer",
        "ocr_needed", "lang", "sheets", "word_count", "subject", "from",
        "width", "height", "sha256", "duplicate_of", "error",
    ]
    out_csv = ROOT / "Data" / "_inventory.csv"
    with out_csv.open("w", newline="", encoding="utf-8") as fh:
        writer = csv.DictWriter(fh, fieldnames=cols, extrasaction="ignore")
        writer.writeheader()
        for row in rows:
            flat = dict(row)
            if isinstance(flat.get("duplicate_of"), list):
                flat["duplicate_of"] = ";".join(flat["duplicate_of"])
            if isinstance(flat.get("sheets"), list):
                flat["sheets"] = ";".join(flat["sheets"])
            writer.writerow(flat)

    print(json.dumps(summary, indent=2, ensure_ascii=False)[:3000])
    print(f"\nwrote {out_json}\nwrote {out_csv}")


if __name__ == "__main__":
    os.environ.setdefault("PYTHONIOENCODING", "utf-8")
    main()
