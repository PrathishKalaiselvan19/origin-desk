"""Export a public-safe document list for the website's Admin page.

    python tools/export_inventory.py

Reads Data/_inventory.csv (which is not in the repository: the dataset comes from
the hackathon organizers) and writes web/public/artifacts/inventory.json.

Only file metadata is exported: name, folder, type, page count, how it was read,
language, and status. Email subjects and senders (`subject`, `from`), hashes and
every other content-derived column stay out, because the site is public.

Status is derived from what the pipeline actually did:
  evidence   cited as a source in a review artifact (web/public/artifacts/review-*.json)
  in_scope   inside the pipeline's scope (pipeline/run.py SCOPE_PREFIXES) but not cited
  misc       in 99_Misc, the folder of deliberate traps
  duplicate  an exact copy of another file (by sha256); the original is kept
  out_scope  everything else: read by the inventory, not used for CUSMA
"""

from __future__ import annotations

import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
INVENTORY = ROOT / "Data" / "_inventory.csv"
ARTIFACTS = ROOT / "web" / "public" / "artifacts"
OUT = ARTIFACTS / "inventory.json"

# Keep in step with SCOPE_PREFIXES in pipeline/run.py.
SCOPE_PREFIXES = (
    "Data/Avonbrook/02_Sales/Brennick/",
    "Data/Avonbrook/03_Purchasing/",
    "Data/Avonbrook/04_Engineering/",
    "Data/Avonbrook/05_Trade/",
    "Data/Avonbrook/06_Quality/Records/",
    "Data/Avonbrook/01_Company/Profile/",
)
MISC = "Data/Avonbrook/99_Misc/"
PREFIX = "Data/Avonbrook/"


def cited_paths() -> set[str]:
    """Every source path any review artifact cites."""
    paths: set[str] = set()

    def walk(node: object) -> None:
        if isinstance(node, dict):
            if isinstance(node.get("path"), str) and "snippet" in node:
                paths.add(node["path"])
            for value in node.values():
                walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    for review in sorted(ARTIFACTS.glob("review-*.json")):
        walk(json.loads(review.read_text(encoding="utf-8")))
    return paths


def read_as(row: dict[str, str]) -> str:
    ext = row["ext"].lower()
    if ext == ".pdf":
        return "scan_ocr" if row["ocr_needed"] == "True" else "pdf_text"
    if ext in {".jpg", ".jpeg", ".png"}:
        return "photo_ocr"
    return {
        ".xlsx": "spreadsheet",
        ".csv": "csv",
        ".docx": "word",
        ".eml": "email",
        ".edi": "edi",
        ".txt": "text",
        ".ics": "calendar",
    }.get(ext, "other")


def main() -> None:
    if not INVENTORY.exists():
        raise SystemExit(f"{INVENTORY} not found. Get Data/ from the organizers, then run tools/inventory.py.")

    rows = list(csv.DictReader(INVENTORY.open(encoding="utf-8")))
    cited = cited_paths()

    files = []
    for row in rows:
        path = row["path"]
        duplicate_of = row["duplicate_of"] or None
        if duplicate_of and path.startswith(MISC) and not duplicate_of.startswith(MISC):
            status = "duplicate"
        elif path in cited:
            status = "evidence"
        elif path.startswith(MISC):
            status = "misc"
        elif path.startswith(SCOPE_PREFIXES):
            status = "in_scope"
        else:
            status = "out_scope"

        rel = path[len(PREFIX):] if path.startswith(PREFIX) else path
        folder, _, name = rel.rpartition("/")
        files.append(
            {
                "name": name,
                "folder": folder,
                "ext": row["ext"],
                "pages": int(row["pages"]) if row["pages"] else None,
                "read_as": read_as(row),
                "lang": row["lang"] or None,
                "status": status,
                "duplicate_of": duplicate_of[len(PREFIX):] if duplicate_of and duplicate_of.startswith(PREFIX) else duplicate_of,
            }
        )

    order = {"evidence": 0, "in_scope": 1, "duplicate": 2, "out_scope": 3, "misc": 4}
    files.sort(key=lambda f: (order[f["status"]], f["folder"], f["name"].lower()))

    summary = {
        "files": len(files),
        "ocr": sum(f["read_as"] in {"scan_ocr", "photo_ocr"} for f in files),
        "french": sum(f["lang"] == "fr" for f in files),
        "duplicates": sum(f["status"] == "duplicate" for f in files),
        "evidence": sum(f["status"] == "evidence" for f in files),
    }

    OUT.write_text(
        json.dumps({"source": "Data/_inventory.csv", "summary": summary, "files": files}, indent=1, ensure_ascii=False)
        + "\n",
        encoding="utf-8",
    )
    print(f"wrote {OUT.relative_to(ROOT)}: {summary}")


if __name__ == "__main__":
    main()
