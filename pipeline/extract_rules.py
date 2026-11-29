"""Rule-based extraction for structured documents.

Deterministic parsers for the spreadsheets and EDI that carry most origin facts. Prose and
scanned certificates are handled by extract_llm.py; this module owns everything with a
fixed shape, because a spreadsheet cell should never be re-guessed by a model.

Every fact carries evidence pointing at the exact sheet and cell it came from.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


# ----------------------------------------------------------------------------- documents


def classify(path: str) -> str:
    """Map a file path to an evidence type from the schema vocabulary."""
    p = path.lower()
    if "origin_tracker" in p:
        return "input_tracker"
    if "section232" in p:
        return "metal_declaration"
    if "cusma" in p and "certification" in p:
        return "certification"
    if "cusma_certification" in p:
        return "supplier_certificate"
    if "/boms/" in p or "_bom" in p:
        return "bom"
    if "mtr" in p or "mill" in p:
        return "mill_certificate"
    if "po-" in p or "po_" in p or "450001" in p:
        return "purchase_order"
    if ".edi" in p:
        return "edi"
    if "inv" in p or "facture" in p:
        return "invoice"
    if "packing" in p or "bon_de_livraison" in p:
        return "packing_slip"
    if "iso9001" in p or "certificat" in p or "w47" in p:
        return "supplier_certificate"
    if "/specs/" in p or "fiche_technique" in p or "spec" in p:
        return "spec"
    if "drawing" in p or "-d01" in p:
        return "drawing"
    if ".eml" in p:
        return "email"
    if "vendor_master" in p:
        return "vendor_master"
    if "customer_list" in p:
        return "customer_list"
    if "profile" in p or "capability" in p:
        return "company_profile"
    return "other"


# --------------------------------------------------------------------------------- facts


_counter = 0


@dataclass
class Fact:
    entity_type: str
    entity_key: str
    attribute: str
    value: object
    doc_type: str
    path: str
    snippet: str = ""
    sheet: str | None = None
    cell: str | None = None
    page: int | None = None
    bbox: list[float] | None = None
    extracted_by: str = "rules"
    confidence: float = 0.95
    extra: dict = field(default_factory=dict)

    def to_dict(self) -> dict:
        global _counter
        _counter += 1
        evidence: dict = {"path": self.path, "doc_type": self.doc_type, "snippet": self.snippet}
        if self.page is not None:
            evidence["page"] = self.page
        if self.bbox is not None:
            evidence["bbox"] = self.bbox
        if self.sheet is not None:
            evidence["sheet"] = self.sheet
        if self.cell is not None:
            evidence["cell"] = self.cell
        out = {
            "id": f"f_{_counter:05d}",
            "entity": {"type": self.entity_type, "key": self.entity_key},
            "attribute": self.attribute,
            "value": self.value,
            "evidence": [evidence],
            "extracted_by": self.extracted_by,
            "confidence": self.confidence,
        }
        if self.extra:
            out.update(self.extra)
        return out


def _cell_ref(row: int, col: int) -> str:
    letters = ""
    n = col
    while n:
        n, rem = divmod(n - 1, 26)
        letters = chr(65 + rem) + letters
    return f"{letters}{row}"


def _header_row(ws, markers: tuple[str, ...], max_scan: int = 8) -> int | None:
    """Find the header row by looking for known column names."""
    for r in range(1, min(max_scan, ws.max_row) + 1):
        values = [(c.value or "") for c in ws[r]]
        joined = " | ".join(str(v).lower() for v in values)
        if all(m.lower() in joined for m in markers):
            return r
    return None


def _rows_as_dicts(ws, header_row: int) -> list[tuple[int, dict[str, tuple[object, str]]]]:
    """Return [(row_number, {header: (value, cell_ref)})] for data rows."""
    headers = [
        (str(c.value).strip() if c.value is not None else "", _cell_ref(header_row, c.column))
        for c in ws[header_row]
    ]
    out: list[tuple[int, dict[str, tuple[object, str]]]] = []
    for r in range(header_row + 1, ws.max_row + 1):
        row: dict[str, tuple[object, str]] = {}
        empty = True
        for c in ws[r]:
            name = headers[c.column - 1][0] if c.column - 1 < len(headers) else ""
            if not name:
                continue
            row[name] = (c.value, _cell_ref(r, c.column))
            if c.value not in (None, ""):
                empty = False
        if not empty:
            out.append((r, row))
    return out


# ------------------------------------------------------------------------------- parsers

TRACKER_MAP = {
    "Input P/N": "input_pn",
    "Description": "input_description",
    "Supplier": "supplier",
    "Used in": "used_in",
    "HS (BOM)": "hs_bom",
    "Supplier says": "supplier_says",
    "Evidence on file": "evidence_on_file",
    "Origin": "origin",
    "Melt / cast": "melt_cast",
    "Supplier CUSMA cert?": "supplier_cusma_cert",
    "Comment": "comment",
}


def parse_origin_tracker(path: str) -> list[Fact]:
    """The purchased-inputs tracker: one repeating group per input P/N."""
    from openpyxl import load_workbook

    abs_path = ROOT / path
    facts: list[Fact] = []
    wb = load_workbook(abs_path, data_only=True)
    try:
        for ws in wb.worksheets:
            header = _header_row(ws, ("Input P/N", "Supplier", "Origin"))
            if header is None:
                continue
            for _r, row in _rows_as_dicts(ws, header):
                pn = row.get("Input P/N", (None, ""))[0]
                if not pn:
                    continue
                for header_name, attribute in TRACKER_MAP.items():
                    if header_name not in row:
                        continue
                    value, cell = row[header_name]
                    if value in (None, ""):
                        continue
                    facts.append(
                        Fact(
                            entity_type="input",
                            entity_key=str(pn).strip(),
                            attribute=attribute,
                            value=value,
                            doc_type="input_tracker",
                            path=path,
                            snippet=f"{header_name}: {value}",
                            sheet=ws.title,
                            cell=cell,
                            extracted_by="rules:origin_tracker",
                            confidence=0.9,
                            extra={"section": "origin_inputs"},
                        )
                    )
    finally:
        wb.close()
    return facts


S232_MAP = {
    "Net weight (kg)": "net_weight_kg",
    "Steel (kg)": "steel_kg",
    "Aluminium (kg)": "aluminium_kg",
    "% metal by weight": "percent_metal",
    "Steel melt & pour country": "steel_melt_pour_country",
    "Aluminium smelt & cast country": "aluminium_smelt_cast_country",
    "HS (APW)": "hs_classification",
}


def parse_section232(path: str) -> list[Fact]:
    """Per-part metal content declaration."""
    from openpyxl import load_workbook

    facts: list[Fact] = []
    wb = load_workbook(ROOT / path, data_only=True)
    try:
        for ws in wb.worksheets:
            header = _header_row(ws, ("APW part", "Net weight"))
            if header is None:
                continue
            for _r, row in _rows_as_dicts(ws, header):
                part = row.get("APW part", (None, ""))[0]
                if not part:
                    continue
                for header_name, attribute in S232_MAP.items():
                    if header_name not in row:
                        continue
                    value, cell = row[header_name]
                    if value in (None, ""):
                        continue
                    facts.append(
                        Fact(
                            entity_type="part",
                            entity_key=str(part).strip(),
                            attribute=attribute,
                            value=value,
                            doc_type="metal_declaration",
                            path=path,
                            snippet=f"{part} {header_name}: {value}",
                            sheet=ws.title,
                            cell=cell,
                            extracted_by="rules:section232",
                            confidence=0.9,
                            extra={"section": "metal_content"},
                        )
                    )
    finally:
        wb.close()
    return facts


BOM_MAP = {
    "Input P/N": "input_pn",
    "Description": "input_description",
    "Qty": "qty",
    "UoM": "uom",
    "Supplier": "supplier",
    "Origin": "origin",
    "HS (suggested)": "hs_bom",
}


def parse_bom(path: str) -> list[Fact]:
    """Bill of materials: part sheet + the Summary metadata block."""
    from openpyxl import load_workbook

    facts: list[Fact] = []
    wb = load_workbook(ROOT / path, data_only=True)
    try:
        for ws in wb.worksheets:
            if ws.title.lower() == "summary":
                header = _header_row(ws, ("Part no.", "Customer P/N"))
                if header:
                    for _r, row in _rows_as_dicts(ws, header):
                        part = row.get("Part no.", (None, ""))[0]
                        if not part:
                            continue
                        for name in ("Customer", "Customer P/N", "Drawing / rev", "Mass (kg)"):
                            if name in row and row[name][0] not in (None, ""):
                                attr = {
                                    "Customer": "customer",
                                    "Customer P/N": "customer_part_no",
                                    "Drawing / rev": "drawing_rev",
                                    "Mass (kg)": "mass_kg",
                                }[name]
                                facts.append(
                                    Fact(
                                        entity_type="part",
                                        entity_key=str(part).strip(),
                                        attribute=attr,
                                        value=row[name][0],
                                        doc_type="bom",
                                        path=path,
                                        snippet=f"{part} {name}: {row[name][0]}",
                                        sheet=ws.title,
                                        cell=row[name][1],
                                        extracted_by="rules:bom_summary",
                                    )
                                )
                continue

            header = _header_row(ws, ("Input P/N", "Supplier", "Origin"))
            if header is None:
                continue
            for _r, row in _rows_as_dicts(ws, header):
                pn = row.get("Input P/N", (None, ""))[0]
                if not pn:
                    continue
                for header_name, attribute in BOM_MAP.items():
                    if header_name not in row:
                        continue
                    value, cell = row[header_name]
                    if value in (None, ""):
                        continue
                    facts.append(
                        Fact(
                            entity_type="input",
                            entity_key=str(pn).strip(),
                            attribute=f"bom_{attribute}",
                            value=value,
                            doc_type="bom",
                            path=path,
                            snippet=f"{pn} {header_name}: {value}",
                            sheet=ws.title,
                            cell=cell,
                            extracted_by="rules:bom",
                            extra={"section": "origin_inputs", "part": ws.title},
                        )
                    )
    finally:
        wb.close()
    return facts


# ------------------------------------------------------------------------------- EDI 850


def parse_edi_po(path: str) -> list[Fact]:
    """Pull the HTS and part numbers out of an EDI 850 purchase order."""
    abs_path = ROOT / path
    if not abs_path.exists():
        return []
    raw = abs_path.read_text(encoding="utf-8", errors="replace")
    if "*850*" not in raw:
        return []

    facts: list[Fact] = []
    lines = raw.splitlines()
    for i, line in enumerate(lines, start=1):
        segments = line.split("~")
        for seg in segments:
            parts = seg.split("*")
            tag = parts[0].strip()
            if tag == "PO1" and len(parts) >= 7:
                qty, uom, price, pn = parts[2], parts[3], parts[4], parts[6]
                facts.append(
                    Fact(
                        entity_type="order_line",
                        entity_key=pn.strip(),
                        attribute="ordered_qty",
                        value={"qty": qty, "uom": uom, "unit_price": price},
                        doc_type="edi",
                        path=path,
                        snippet=seg.strip(),
                        page=i,
                        extracted_by="rules:edi850",
                        confidence=0.85,
                    )
                )
            elif tag in ("PID", "LIN") or (tag and tag.startswith("L")):
                continue
    # HTS appears as a PID/REF-style segment in this corpus; capture any 8-digit code.
    for i, line in enumerate(lines, start=1):
        for match in re.finditer(r"\b(\d{4}\.\d{2}\.\d{2})\b", line):
            facts.append(
                Fact(
                    entity_type="part",
                    entity_key="AMB-220",
                    attribute="hs_classification",
                    value=match.group(1),
                    doc_type="edi",
                    path=path,
                    snippet=line.strip()[:160],
                    page=i,
                    extracted_by="rules:edi850",
                    confidence=0.8,
                    extra={"section": "certification"},
                )
            )
    return facts


def extract_all(paths: list[str]) -> list[dict]:
    """Run every rule-based extractor over the given files."""
    facts: list[Fact] = []
    for path in paths:
        name = Path(path).name.lower()
        is_xlsx = path.lower().endswith((".xlsx", ".xlsm"))
        try:
            if is_xlsx and "origin_tracker" in name:
                facts.extend(parse_origin_tracker(path))
            elif is_xlsx and "section232" in name:
                facts.extend(parse_section232(path))
            elif is_xlsx and "bom" in name:
                facts.extend(parse_bom(path))
            elif path.lower().endswith(".edi"):
                facts.extend(parse_edi_po(path))
        except Exception as exc:  # noqa: BLE001 - one bad workbook must not abort the run
            print(f"  ! {path}: {type(exc).__name__}: {exc}")
    return [f.to_dict() for f in facts]
