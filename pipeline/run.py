"""Pipeline entry point.

    .venv\\Scripts\\python.exe pipeline\\run.py --part AMB-220

Produces artifacts/facts.json and artifacts/review.json. Deterministic: same input bytes
give the same output, with no network calls unless --llm is passed.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

# Support both `python -m pipeline.run` and `python pipeline/run.py`.
if __package__ in (None, ""):
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from pipeline.extract_rules import Fact, extract_all
from pipeline.ingest import find_snippet, ingest_scope, load_inventory
from pipeline.map import build_review

ROOT = Path(__file__).resolve().parent.parent
ARTIFACTS = ROOT / "artifacts"
SCHEMAS = ROOT / "schemas"

# Which documents matter for a CUSMA-origin review. Anything outside this list is either
# irrelevant to origin or actively misleading (99_Misc).
SCOPE_PREFIXES = (
    "Data/Avonbrook/02_Sales/Brennick/",
    "Data/Avonbrook/03_Purchasing/",
    "Data/Avonbrook/04_Engineering/",
    "Data/Avonbrook/05_Trade/",
    "Data/Avonbrook/06_Quality/Records/",
    "Data/Avonbrook/01_Company/Profile/",
)

TEXT_EXTS = {".pdf", ".txt", ".eml", ".edi", ".csv"}


def scope_files(inventory: dict) -> list[str]:
    out = []
    for entry in inventory["files"]:
        path = entry["path"]
        if path.startswith(SCOPE_PREFIXES):
            out.append(path)
    return out


# --------------------------------------------------------------------- certificate parser

_LABEL = re.compile(r"^\d+(?:[–-]\d+)?\.\s*(.+?)\s*$")
_HS = re.compile(r"\b(\d{4}\.\d{2})\b")
_CUST_PN = re.compile(r"\b[A-Z]{3}-[A-Z]{2}-\d{4}\b")
_DATE = re.compile(r"(\d{4}-\d{2}-\d{2})")

_CERT_LABELS = {
    "certifier": "certifier",
    "exporter": "exporter",
    "producer": "producer",
    "importer": "importer",
    "blanket period": "blanket_period",
}


def _is_own_certificate(path: str) -> bool:
    """Only Avonbrook's own blanket certification, not a supplier's."""
    return path.startswith("Data/Avonbrook/05_Trade/CUSMA/") and "apw-cusma" in path.lower()


def _labelled_sections(lines: list[str]) -> dict[str, list[str]]:
    """Split the certificate into its numbered 'N. Label' sections."""
    sections: dict[str, list[str]] = {}
    current: str | None = None
    for line in lines:
        match = _LABEL.match(line)
        if match:
            label = match.group(1).strip().lower()
            # '6–7. Description of goods...' is a table heading, not a scalar field.
            current = label if label in _CERT_LABELS else label
            sections.setdefault(current, [])
            continue
        if current is not None:
            sections[current].append(line)
    return sections


def _goods_rows(lines: list[str], part: str) -> dict | None:
    """Find this part's row inside the goods table."""
    start = None
    for i, line in enumerate(lines):
        if line.strip() == part:
            start = i
            break
    if start is None:
        return None
    block: list[str] = []
    for line in lines[start + 1 :]:
        if line.strip().startswith(("AMB-", "Certification", "Reference")):
            break
        block.append(line.strip())

    customer_pn = next((m.group(0) for l in block for m in [_CUST_PN.search(l)] if m), None)
    hs = next((m.group(1) for l in block for m in [_HS.search(l)] if m), None)
    # The origin criterion is a lone capital letter line in the block.
    criterion = next(
        (l for l in reversed(block) if re.fullmatch(r"[ABCD]", l.strip())), None
    )
    description_lines = [
        l for l in block
        if l and not _CUST_PN.search(l) and not _HS.search(l) and not re.fullmatch(r"[ABCD]", l)
    ]
    return {
        "customer_pn": customer_pn,
        "hs": hs,
        "criterion": criterion,
        "description": " ".join(description_lines)[:200],
        # The block joined with plain spaces is what the page's word stream looks like,
        # so it can be located on the page for highlighting.
        "raw": " ".join(block)[:200],
    }


def parse_certification(paths: list[str], pages_by_path: dict, part: str) -> list[dict]:
    """Extract Avonbrook's own blanket certificate.

    Conservative by design: a field the certificate omits is simply absent, so the mapper
    reports what is really missing rather than filling it from a guess.
    """
    facts: list[Fact] = []
    for path in paths:
        if not _is_own_certificate(path):
            continue
        pages = pages_by_path.get(path)
        if not pages:
            continue
        text = "\n".join(p.text for p in pages)
        if not text.strip():
            continue
        lines = [l.strip() for l in text.splitlines() if l.strip()]
        sections = _labelled_sections(lines)

        def add(attribute: str, value: object, snippet: str, confidence: float = 0.88) -> None:
            facts.append(
                Fact(
                    entity_type="part",
                    entity_key=part,
                    attribute=attribute,
                    value=value,
                    doc_type="certification",
                    path=path,
                    snippet=snippet[:200],
                    page=1,
                    extracted_by="rules:certification",
                    confidence=confidence,
                    extra={"section": "certification"},
                )
            )

        for label, attribute in _CERT_LABELS.items():
            body = sections.get(label)
            if not body:
                continue
            joined = " ".join(body).strip()
            if attribute == "blanket_period":
                dates = _DATE.findall(joined)
                if len(dates) >= 2:
                    add("blanket_period", {"start": dates[0], "end": dates[1]}, joined)
            elif attribute == "producer" and joined.lower().startswith("same as exporter"):
                exporter = " ".join(sections.get("exporter", [])).strip()
                if exporter:
                    # The page literally reads "Same as exporter"; quote that, and resolve
                    # it to the exporter's identity as the value.
                    add("producer", exporter, joined, 0.8)
            else:
                add(attribute, joined, joined)

        goods = _goods_rows(lines, part)
        if goods:
            if goods["hs"]:
                add("hs_classification", goods["hs"], goods["raw"])
            if goods["criterion"]:
                add("origin_criterion", goods["criterion"], goods["raw"])
            if goods["description"]:
                add("description", goods["description"], goods["raw"])
            if goods["customer_pn"]:
                add("customer_part_no", goods["customer_pn"], goods["raw"])

        statement_start = next(
            (i for i, l in enumerate(lines) if l.strip() == "Certification"), None
        )
        if statement_start is not None:
            body = []
            for line in lines[statement_start + 1 :]:
                if line.startswith("Reference"):
                    break
                body.append(line)
            if body:
                joined = " ".join(body)
                add("certification_statement", joined[:400], joined)

        reference = next((l for l in lines if l.startswith("Reference")), None)
        if reference:
            add("reference", reference.split(":", 1)[-1].strip(), reference, 0.8)

        # The certifier block names the signatory; treat it as the signature evidence.
        certifier = " ".join(sections.get("certifier", [])).strip()
        if certifier:
            add("authorized_signature", certifier.split(" Tel.")[0][:160], certifier, 0.75)

    return [f.to_dict() for f in facts]


def parse_order_documents(paths: list[str], pages_by_path: dict, part: str) -> list[dict]:
    """Pull the tariff code an order or invoice asserts for this part.

    These are the documents that actually disagree with the certificate, so they must be
    read independently rather than folded into the certificate's value.
    """
    facts: list[Fact] = []
    for path in paths:
        name = Path(path).name.lower()
        if not name.endswith(".pdf"):
            continue
        if name.startswith("4500") or "po_" in name or "purchase" in name:
            doc_type = "purchase_order"
        elif "inv-" in name or "invoice" in name or "facture" in name:
            doc_type = "invoice"
        else:
            continue

        pages = pages_by_path.get(path)
        if not pages:
            continue
        lines = [
            line.strip()
            for page in pages
            for line in page.text.splitlines()
            if line.strip()
        ]
        if not any(line == part for line in lines):
            continue

        start = lines.index(part)
        block: list[str] = []
        for line in lines[start + 1 :]:
            if line == part or line.startswith(("AMB-", "Order Details", "Subtotal")):
                break
            block.append(line)

        hts = None
        for line in block:
            match = re.fullmatch(r"(\d{4}\.\d{2}(?:\.\d{2})?)", line)
            if match:
                hts = match.group(1)
                break
        if not hts:
            continue

        facts.append(
            Fact(
                entity_type="part",
                entity_key=part,
                attribute="hs_classification",
                value=hts,
                doc_type=doc_type,
                path=path,
                snippet=" | ".join(block)[:200],
                page=1,
                extracted_by=f"rules:{doc_type}",
                confidence=0.85,
                extra={"section": "certification"},
            ).to_dict()
        )
    return facts


# ------------------------------------------------------------------ evidence linking

# Heat numbers, lot numbers and document references as they appear in the tracker,
# e.g. 'MTR heat 418822', 'Bayline decl. May-26', 'CU-26-0611', 'FA-26-0502'.
_TOKEN = re.compile(r"\b(?:\d{5,6}|[A-Z]{2,4}-\d{2}-\d{4})\b")

_EVIDENCE_LINK_FIELDS = {"evidence_on_file", "origin", "melt_cast", "supplier_says", "supplier_cusma_cert"}


def link_evidence_documents(facts: list[dict], pages_by_path: dict) -> int:
    """Attach the document a tracker row names to the fact it supports.

    The tracker's 'Evidence on file' column says things like 'MTR heat 418822'. Following
    that reference to the actual page turns a spreadsheet cell into a traceable chain.
    Only distinctive tokens (five or more digits, or a dotted document number) are used,
    so a year or a quantity cannot create a false link.
    """
    pdfs = [
        (path, pages)
        for path, pages in pages_by_path.items()
        if path.lower().endswith(".pdf")
    ]

    # Collect the tokens each input P/N references, then share the located documents with
    # every fact about that input, so 'Origin' shows the mill certificate too.
    tokens_by_entity: dict[str, set[str]] = {}
    for fact in facts:
        if fact["entity"]["type"] != "input":
            continue
        if fact["attribute"] not in _EVIDENCE_LINK_FIELDS:
            continue
        found = set(_TOKEN.findall(str(fact.get("value", ""))))
        if found:
            tokens_by_entity.setdefault(fact["entity"]["key"], set()).update(found)

    resolved: dict[str, list[dict]] = {}
    for key, tokens in tokens_by_entity.items():
        for token in tokens:
            for path, pages in pdfs:
                for page in pages:
                    pos = page.text.find(token)
                    if pos < 0:
                        continue
                    snippet = page.text[max(0, pos - 60) : pos + len(token) + 60].replace("\n", " ")
                    hit = find_snippet(pages, token, page.number)
                    resolved.setdefault(key, []).append(
                        {
                            "path": path,
                            "doc_type": "mill_certificate" if "mtr" in path.lower() else "document",
                            "snippet": snippet.strip(),
                            "page": page.number,
                            "bbox": [round(v, 5) for v in hit["bbox"]] if hit else None,
                            "method": page.method,
                            "linked_by": f"tracker reference '{token}'",
                        }
                    )
                    break

    linked = 0
    for fact in facts:
        if fact["entity"]["type"] != "input":
            continue
        if fact["attribute"] not in _EVIDENCE_LINK_FIELDS:
            continue
        for ev in resolved.get(fact["entity"]["key"], []):
            if any(existing.get("path") == ev["path"] for existing in fact["evidence"]):
                continue
            fact["evidence"].append(dict(ev))
            linked += 1
    return linked


# ------------------------------------------------------------------------- evidence boxes


def attach_boxes(facts: list[dict], pages_by_path: dict) -> int:
    """Fill in page bounding boxes for facts that carry a snippet but no box."""
    filled = 0
    for fact in facts:
        for ev in fact.get("evidence", []):
            if ev.get("bbox") is not None or not ev.get("snippet"):
                continue
            pages = pages_by_path.get(ev["path"])
            if not pages:
                continue
            hit = find_snippet(pages, ev["snippet"], ev.get("page"))
            if hit:
                ev["bbox"] = [round(v, 5) for v in hit["bbox"]]
                ev["page"] = hit["page"]
                ev["method"] = hit["method"]
                filled += 1
    return filled


# ---------------------------------------------------------------------------------- main


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build the origin review package.")
    parser.add_argument("--part", default="AMB-220")
    parser.add_argument("--schema", default="cusma_origin")
    parser.add_argument("--no-ocr", action="store_true", help="skip OCR (native text only)")
    parser.add_argument("--quiet", action="store_true")
    args = parser.parse_args(argv)

    schema = json.loads((SCHEMAS / f"{args.schema}.json").read_text(encoding="utf-8"))
    inventory = load_inventory()
    paths = scope_files(inventory)

    if not args.quiet:
        print(f"Part: {args.part}   schema: {schema['id']}   scope: {len(paths)} files")

    # 1. Structural extraction.
    facts = extract_all(paths)
    if not args.quiet:
        print(f"  rule facts: {len(facts)}")

    # 2. Page text for PDFs/images (cached after the first run).
    text_paths = [p for p in paths if Path(p).suffix.lower() in TEXT_EXTS or p.lower().endswith((".jpg", ".png"))]
    if args.no_ocr:
        text_paths = [p for p in text_paths if Path(p).suffix.lower() == ".pdf"]
    pages_by_path = ingest_scope(text_paths) if text_paths else {}

    # 3. Certificate fields and evidence boxes.
    cert_facts = parse_certification(paths, pages_by_path, args.part)
    order_facts = parse_order_documents(paths, pages_by_path, args.part)
    facts.extend(cert_facts)
    facts.extend(order_facts)
    linked = link_evidence_documents(facts, pages_by_path)
    filled = attach_boxes(facts, pages_by_path)

    if not args.quiet:
        print(
            f"  certificate facts: {len(cert_facts)}   order facts: {len(order_facts)}"
            f"   linked: {linked}   boxes located: {filled}"
        )

    # 4. Render the source pages the facts point at, then map onto the schema.
    from pipeline.evidence import annotate, render_pages

    rendered = render_pages(facts)
    annotate(facts)
    review = build_review(schema, facts, args.part)

    if not args.quiet:
        print(f"  page images: {rendered}")

    ARTIFACTS.mkdir(parents=True, exist_ok=True)
    (ARTIFACTS / "facts.json").write_text(
        json.dumps({"part": args.part, "facts": facts}, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )
    (ARTIFACTS / "review.json").write_text(
        json.dumps(review, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    summary = review["summary"]
    if not args.quiet:
        print(
            f"\n  confirmed={summary['confirmed']}  conflicting={summary['conflicting']}  "
            f"inferred={summary['inferred']}  missing={summary['missing']}  "
            f"(total {summary['total']})"
        )
        print(f"  wrote {ARTIFACTS / 'review.json'}")

    # Guard the product's core promise.
    bad = [
        row
        for section in review["sections"]
        for row in (section.get("rows") or [])
        if row["status"] == "confirmed" and not row["sources"]
    ]
    if bad:
        print(f"  ERROR: {len(bad)} field(s) confirmed with no evidence", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
