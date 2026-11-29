"""MCP server over the review artifacts.

Lets another party's agent ask "does this part qualify under CUSMA?" and get an answer
that carries its own evidence and its own uncertainty. It wraps artifacts/review.json —
there is no second source of truth.

This tool deliberately never returns a bare "yes". It returns the status of each claim and
the documents behind it, because the officer, not the agent, makes the determination.
"""

from __future__ import annotations

import json
from pathlib import Path

from mcp.server.mcpserver import MCPServer

ROOT = Path(__file__).resolve().parent.parent
ARTIFACTS = ROOT / "artifacts"
REVIEW = ARTIFACTS / "review.json"

DISCLAIMER = (
    "This is an evidence summary, not a customs or legal determination. "
    "Every field below carries its status and its source documents."
)

mcp = MCPServer("avonbrook-origin")


def _load(path: Path) -> dict:
    if not path.exists():
        raise FileNotFoundError(
            f"{path} missing — run: .venv\\Scripts\\python.exe pipeline\\run.py --part AMB-220"
        )
    return json.loads(path.read_text(encoding="utf-8"))


def _all_rows(review: dict) -> list[dict]:
    rows: list[dict] = []
    for section in review.get("sections", []):
        rows.extend(section.get("rows") or [])
        for group in section.get("groups", []):
            rows.extend(group.get("rows") or [])
    return rows


@mcp.tool()
def list_parts() -> dict:
    """List the parts that have a review package, with their coverage counts."""
    review = _load(REVIEW)
    return {
        "parts": [
            {
                "part": review["part"],
                "schema": review["schema"]["id"],
                "summary": review["summary"],
            }
        ]
    }


@mcp.tool()
def get_review(part: str) -> dict:
    """Return every field for a part: value, status (confirmed/conflicting/inferred/missing),
    and how many source documents support it."""
    review = _load(REVIEW)
    if part != review["part"]:
        return {"error": f"no package for {part}", "available": [review["part"]]}
    fields = [
        {
            "field": row["field_id"],
            "label": row["label"],
            "value": row["value"],
            "status": row["status"],
            "source_count": len(row["sources"]),
            "note": row.get("note", ""),
        }
        for row in _all_rows(review)
    ]
    return {
        "part": review["part"],
        "disclaimer": DISCLAIMER,
        "summary": review["summary"],
        "fields": fields,
    }


@mcp.tool()
def get_field_evidence(part: str, field_id: str) -> dict:
    """Return the documents behind one field: file, page or sheet/cell, and the quoted text."""
    review = _load(REVIEW)
    if part != review["part"]:
        return {"error": f"no package for {part}", "available": [review["part"]]}
    for row in _all_rows(review):
        if row["field_id"] != field_id:
            continue
        return {
            "field": field_id,
            "label": row["label"],
            "value": row["value"],
            "status": row["status"],
            "note": row.get("note", ""),
            "sources": row["sources"],
        }
    return {
        "error": f"no field {field_id}",
        "available": sorted({r["field_id"] for r in _all_rows(review)}),
    }


@mcp.tool()
def answer_origin_question(part: str) -> dict:
    """Answer 'does this part qualify under CUSMA?', with the evidence and the gaps.

    Returns a verdict of READY / NOT_READY / REVIEW_REQUIRED plus the specific blocking
    fields. Never asserts compliance on the caller's behalf.
    """
    review = _load(REVIEW)
    if part != review["part"]:
        return {"error": f"no package for {part}", "available": [review["part"]]}

    rows = _all_rows(review)
    blocking = [
        {
            "field": r["field_id"],
            "label": r["label"],
            "status": r["status"],
            "note": r.get("note", ""),
        }
        for r in rows
        if r.get("required") and r["status"] in ("missing", "conflicting")
    ]
    needs_review = [
        {"field": r["field_id"], "label": r["label"], "note": r.get("note", "")}
        for r in rows
        if r["status"] == "inferred"
    ]

    if blocking:
        verdict = "NOT_READY"
        reason = (
            f"{len(blocking)} required field(s) are missing supporting evidence or are "
            "contradicted by another source."
        )
    elif needs_review:
        verdict = "REVIEW_REQUIRED"
        reason = (
            "All required evidence is present, but some claims rest on inference and need "
            "a human sign-off."
        )
    else:
        verdict = "READY"
        reason = "Every required field has agreeing document-backed evidence."

    return {
        "part": part,
        "verdict": verdict,
        "reason": reason,
        "blocking_fields": blocking,
        "requires_human_review": needs_review,
        "disclaimer": DISCLAIMER,
        "summary": review["summary"],
    }


if __name__ == "__main__":
    mcp.run()
