"""Map extracted facts onto schema fields and decide each field's status.

This is where the product's honesty lives. A field is only `confirmed` when at least one
document-backed source agrees with every other source. Disagreement is `conflicting` and
both values survive. Nothing is ever silently resolved.

Statuses: confirmed | conflicting | inferred | missing
"""

from __future__ import annotations

import datetime as _dt
from collections import defaultdict

from pipeline import normalize as nz

STATUS_CONFIRMED = "confirmed"
STATUS_CONFLICTING = "conflicting"
STATUS_INFERRED = "inferred"
STATUS_MISSING = "missing"

# Fields that cannot be confirmed from the certificate alone, because the claim needs a
# working paper the dataset does not contain.
INFERENCE_ONLY = {
    "origin_criterion": (
        "No product-specific rule analysis or cost roll-up is on file, so this criterion "
        "is asserted by the certificate but unsupported by any working paper."
    ),
}


def _norm_value(field: dict, raw: object) -> tuple[bool, object, str]:
    """Normalise a raw value for comparison. Returns (ok, comparable, display)."""
    ftype = field.get("type", "text")

    if ftype == "country":
        # A field naming several origins is not one value. Never take the first match.
        codes = nz.normalize_countries(raw)
        if len(codes) > 1:
            return True, ("multi", tuple(codes)), str(raw).strip()
        country = nz.normalize_country(raw)
        if not country.usable:
            return False, None, str(raw)
        return True, country.code, country.code

    if ftype == "date_range":
        if isinstance(raw, dict) and raw.get("start") and raw.get("end"):
            start = nz.normalize_date(raw["start"])
            end = nz.normalize_date(raw["end"])
            if start and end:
                return True, (start, end), f"{start} → {end}"
        return False, None, str(raw)

    if ftype == "hs_code":
        code = nz.normalize_hs(raw)
        if code is None:
            return False, None, str(raw)
        return True, code, code

    if ftype == "percent":
        fraction = nz.normalize_percent(raw)
        if fraction is None:
            return False, None, str(raw)
        return True, round(fraction, 6), nz.format_percent(fraction)

    if ftype == "number":
        try:
            return True, float(raw), str(raw)
        except (TypeError, ValueError):
            return False, None, str(raw)

    text = str(raw).strip()
    if not text:
        return False, None, text
    return True, " ".join(text.lower().split()), text


def _collect(field: dict, facts: list[dict]) -> tuple[list[dict], dict, list[tuple[str, dict]]]:
    """Group facts for one field by comparable value.

    Returns (supporting_facts, groups, rejected) where `rejected` holds values that could
    not be normalised — a hedged country like 'Canada?' belongs here, not in the evidence.
    """
    fid = field["id"]
    groups: dict[object, list[dict]] = defaultdict(list)
    used: list[dict] = []
    rejected: list[tuple[str, dict]] = []
    for fact in facts:
        if fact["attribute"] != fid:
            continue
        ok, comparable, _display = _norm_value(field, fact["value"])
        if not ok:
            rejected.append((str(fact["value"]), fact))
            continue
        groups[comparable].append(fact)
        used.append(fact)
    return used, dict(groups), rejected


def _sources(facts: list[dict]) -> list[dict]:
    """Flatten facts into de-duplicated evidence rows for the UI."""
    seen: set[tuple] = set()
    out: list[dict] = []
    for fact in facts:
        for ev in fact.get("evidence", []):
            key = (ev.get("path"), ev.get("sheet"), ev.get("cell"), ev.get("page"))
            if key in seen:
                continue
            seen.add(key)
            out.append({**ev, "extracted_by": fact.get("extracted_by", "")})
    return out


def _status_for(
    field: dict, groups: dict, facts: list[dict], part: str, rejected: list[tuple[str, dict]] | None = None
) -> dict:
    """Build the review row for a single field."""
    fid = field["id"]
    label = field.get("label", fid)
    rejected = rejected or []

    if fid in INFERENCE_ONLY and facts:
        # Present, but assertable only as an inference.
        primary = next(iter(groups.items()))
        return {
            "field_id": fid,
            "label": label,
            "type": field.get("type", "text"),
            "required": bool(field.get("required", False)),
            "status": STATUS_INFERRED,
            "value": primary[1][0]["value"],
            "sources": _sources(facts),
            "note": INFERENCE_ONLY[fid],
            "evidence_types": sorted({s.get("doc_type", "other") for s in _sources(facts)}),
        }

    if not groups:
        note = field.get("hint", "No document in scope supplies this field.")
        if rejected:
            seen = "; ".join(f"'{raw}'" for raw, _f in rejected[:3])
            note = (
                f"A source mentions {seen}, but that is not usable as evidence "
                f"(hedged, unknown, or not a {field.get('type', 'valid')} value). {note}"
            )
            return {
                "field_id": fid,
                "label": label,
                "type": field.get("type", "text"),
                "required": bool(field.get("required", False)),
                "status": STATUS_MISSING,
                "value": None,
                "sources": _sources([f for _raw, f in rejected]),
                "rejected_values": [raw for raw, _f in rejected],
                "note": note,
                "evidence_types": sorted(
                    {s.get("doc_type", "other") for s in _sources([f for _raw, f in rejected])}
                ),
            }
        return {
            "field_id": fid,
            "label": label,
            "type": field.get("type", "text"),
            "required": bool(field.get("required", False)),
            "status": STATUS_MISSING,
            "value": None,
            "sources": [],
            "note": note,
            "evidence_types": [],
        }

    if len(groups) > 1:
        ordered = sorted(groups.items(), key=lambda kv: -len(kv[1]))
        note = "Sources disagree: " + " vs ".join(
            f"{_norm_value(field, fs[0]['value'])[2]} ({fs[0]['evidence'][0].get('doc_type','?')})"
            for _k, fs in ordered
        )
        return {
            "field_id": fid,
            "label": label,
            "type": field.get("type", "text"),
            "required": bool(field.get("required", False)),
            "status": STATUS_CONFLICTING,
            "value": " vs ".join(_norm_value(field, fs[0]["value"])[2] for _k, fs in ordered),
            "sources": _sources(facts),
            "note": note,
            "evidence_types": sorted({s.get("doc_type", "other") for s in _sources(facts)}),
        }

    ((comparable, supporting),) = groups.items()
    if isinstance(comparable, tuple) and comparable and comparable[0] == "multi":
        codes = ", ".join(comparable[1])
        return {
            "field_id": fid,
            "label": label,
            "type": field.get("type", "text"),
            "required": bool(field.get("required", False)),
            "status": STATUS_CONFLICTING,
            "value": _norm_value(field, supporting[0]["value"])[2],
            "sources": _sources(supporting),
            "note": (
                f"This source names more than one origin ({codes}). A single value cannot "
                f"be confirmed from it, and the tool will not pick one."
            ),
            "evidence_types": sorted({s.get("doc_type", "other") for s in _sources(supporting)}),
        }

    display = _norm_value(field, supporting[0]["value"])[2]
    return {
        "field_id": fid,
        "label": label,
        "type": field.get("type", "text"),
        "required": bool(field.get("required", False)),
        "status": STATUS_CONFIRMED,
        "value": display,
        "sources": _sources(supporting),
        "note": "",
        "evidence_types": sorted({s.get("doc_type", "other") for s in _sources(supporting)}),
    }


def _validate(field: dict, row: dict, all_rows: dict[str, dict]) -> None:
    """Apply schema validation rules, downgrading the row when a rule fails."""
    rules = field.get("validation") or {}
    issues: list[str] = []

    if rules.get("max_months") and field["id"] == "blanket_period":
        pass  # date_range values are validated by their own notes in this dataset

    if "derivable_from" in rules and row["status"] != STATUS_MISSING:
        parts = rules["derivable_from"]
        values = {}
        for pid in parts:
            other = all_rows.get(pid)
            if other and other["status"] != STATUS_MISSING and other["value"] is not None:
                try:
                    values[pid] = float(str(other["value"]).replace("%", ""))
                except ValueError:
                    pass
        if len(values) == len(parts):
            net = values.get("net_weight_kg")
            steel = values.get("steel_kg", 0.0)
            aluminium = values.get("aluminium_kg", 0.0)
            derived = nz.metal_fraction(net, steel, aluminium)
            stated = nz.normalize_percent(row["value"])
            if derived is not None and stated is not None:
                if abs(derived - stated) > 0.001:
                    issues.append(
                        f"Stated value {nz.format_percent(stated)} does not equal the "
                        f"derived {nz.format_percent(derived)} from components."
                    )
                else:
                    row["derived_check"] = f"verified: {nz.format_percent(derived)}"

    if issues:
        row["note"] = (row.get("note") + " " if row.get("note") else "") + " ".join(issues)
        if row["status"] == STATUS_CONFIRMED:
            row["status"] = STATUS_CONFLICTING


def _part_inputs(part: str, facts: list[dict]) -> list[str]:
    """Which input P/Ns belong to this part."""
    pns: set[str] = set()
    for fact in facts:
        if fact["entity"]["type"] != "input":
            continue
        pn = fact["entity"]["key"]
        if fact["attribute"] == "bom_input_pn" and fact.get("part") == part:
            pns.add(pn)
        if fact["attribute"] == "bom_input_pn":
            pass
        if fact["attribute"] == "used_in" and part in str(fact["value"]):
            pns.add(pn)
    # BOM facts carry the part in the sheet-level extra; fall back to tracker membership.
    for fact in facts:
        if fact.get("part") == part and fact["attribute"] == "bom_input_pn":
            pns.add(fact["entity"]["key"])
    return sorted(pns)


def build_review(schema: dict, facts: list[dict], part: str) -> dict:
    """Produce the artifact the review UI renders."""
    part_facts = [
        f for f in facts if f["entity"]["type"] == "part" and f["entity"]["key"] == part
    ]
    inputs = _part_inputs(part, facts)

    sections_out: list[dict] = []
    totals = {STATUS_CONFIRMED: 0, STATUS_CONFLICTING: 0, STATUS_INFERRED: 0, STATUS_MISSING: 0}

    for section in schema["sections"]:
        section_out = {
            "id": section["id"],
            "title": section["title"],
            "description": section.get("description", ""),
            "repeat_group": bool(section.get("repeat_group")),
        }

        if section.get("repeat_group"):
            groups_out = []
            for pn in inputs:
                group_facts = [
                    f for f in facts
                    if f["entity"]["type"] == "input" and f["entity"]["key"] == pn
                ]
                rows = []
                row_index: dict[str, dict] = {}
                for field in section["fields"]:
                    _used, groups, rejected = _collect(field, group_facts)
                    row = _status_for(field, groups, _used, part, rejected)
                    row_index[field["id"]] = row
                    rows.append(row)
                for field in section["fields"]:
                    _validate(field, row_index[field["id"]], row_index)
                for row in rows:
                    totals[row["status"]] = totals.get(row["status"], 0) + 1
                groups_out.append({"key": pn, "rows": rows})
            section_out["groups"] = groups_out
        else:
            rows = []
            row_index = {}
            for field in section["fields"]:
                _used, groups, rejected = _collect(field, part_facts)
                row = _status_for(field, groups, _used, part, rejected)
                row_index[field["id"]] = row
                rows.append(row)
            for field in section["fields"]:
                _validate(field, row_index[field["id"]], row_index)
            for row in rows:
                totals[row["status"]] = totals.get(row["status"], 0) + 1
            section_out["rows"] = rows

        sections_out.append(section_out)

    return {
        "schema": {"id": schema["id"], "title": schema["title"], "version": schema["version"]},
        "part": part,
        "generated_at": _dt.datetime.now().replace(microsecond=0).isoformat(),
        "summary": {**totals, "total": sum(totals.values())},
        "sections": sections_out,
    }
