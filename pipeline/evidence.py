"""Render the source pages that fields point at.

An officer should never have to take the tool's word for anything: every PDF-sourced
field gets an image of the page, plus the normalised box of the text that was read.
Spreadsheet sources keep their sheet and cell reference instead, and the UI renders the
table itself.
"""

from __future__ import annotations

import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PAGES = ROOT / "artifacts" / "pages"
INVENTORY = ROOT / "Data" / "_inventory.json"
RENDER_DPI = 150


def _hash_index() -> dict[str, str]:
    if not INVENTORY.exists():
        return {}
    data = json.loads(INVENTORY.read_text(encoding="utf-8"))
    return {f["path"]: f["sha256"][:12] for f in data["files"] if f.get("sha256")}


def render_pages(facts: list[dict]) -> int:
    """Render one PNG per (document, page) that any fact cites."""
    import pymupdf

    hashes = _hash_index()
    wanted: set[tuple[str, int]] = set()
    for fact in facts:
        for ev in fact.get("evidence", []):
            if ev.get("page") and ev.get("path", "").lower().endswith(".pdf"):
                wanted.add((ev["path"], int(ev["page"])))

    rendered = 0
    for path, page_number in sorted(wanted):
        doc_hash = hashes.get(path)
        if not doc_hash:
            continue
        out_dir = PAGES / doc_hash
        out_file = out_dir / f"p{page_number}.png"
        if out_file.exists():
            rendered += 1
            continue
        abs_path = ROOT / path
        if not abs_path.exists():
            continue
        try:
            with pymupdf.open(abs_path) as doc:
                page = doc[page_number - 1]
                pix = page.get_pixmap(dpi=RENDER_DPI)
                out_dir.mkdir(parents=True, exist_ok=True)
                pix.save(out_file)
                rendered += 1
        except Exception as exc:  # noqa: BLE001 - a failed render must not kill the run
            print(f"  ! render {path} p{page_number}: {type(exc).__name__}: {exc}")
    return rendered


def annotate(facts: list[dict]) -> None:
    """Add the page-image path to every evidence row that has a page."""
    hashes = _hash_index()
    for fact in facts:
        for ev in fact.get("evidence", []):
            path = ev.get("path", "")
            page = ev.get("page")
            if not page or not path.lower().endswith(".pdf"):
                continue
            doc_hash = hashes.get(path)
            if not doc_hash:
                continue
            target = PAGES / doc_hash / f"p{page}.png"
            if target.exists():
                ev["image"] = f"pages/{doc_hash}/p{page}.png"
