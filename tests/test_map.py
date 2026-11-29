"""Mapping contract tests.

The product's promise is that a field is never shown as proven unless it is. These tests
pin that down: confirmed needs a source, conflicting keeps both values, and an unsupported
origin criterion can never come out as confirmed.
"""

from __future__ import annotations

from pipeline.map import build_review

SCHEMA = {
    "id": "test_schema",
    "title": "Test",
    "version": "1.0.0",
    "sections": [
        {
            "id": "certification",
            "title": "Certification",
            "fields": [
                {"id": "hs_classification", "label": "HS", "type": "hs_code", "required": True},
                {"id": "origin_criterion", "label": "Criterion", "type": "text", "required": True},
                {"id": "importer", "label": "Importer", "type": "text", "required": True},
            ],
        }
    ],
}


def _fact(attribute: str, value: object, doc_type: str, path: str = "doc.pdf") -> dict:
    return {
        "id": f"f_{attribute}_{doc_type}_{value}",
        "entity": {"type": "part", "key": "AMB-220"},
        "attribute": attribute,
        "value": value,
        "evidence": [{"path": path, "doc_type": doc_type, "snippet": str(value), "page": 1}],
        "extracted_by": "rules:test",
        "confidence": 0.9,
    }


def _rows(review: dict) -> dict[str, dict]:
    out: dict[str, dict] = {}
    for section in review["sections"]:
        for row in section.get("rows", []):
            out[row["field_id"]] = row
    return out


def test_absent_field_is_missing_not_blank() -> None:
    review = build_review(SCHEMA, [], "AMB-220")
    rows = _rows(review)
    assert rows["importer"]["status"] == "missing"
    assert rows["importer"]["sources"] == []
    assert rows["importer"]["note"]


def test_single_source_confirms() -> None:
    facts = [_fact("importer", "Brennick Material Handling Inc.", "certification")]
    rows = _rows(build_review(SCHEMA, facts, "AMB-220"))
    assert rows["importer"]["status"] == "confirmed"
    assert len(rows["importer"]["sources"]) == 1


def test_disagreeing_sources_conflict_and_both_survive() -> None:
    facts = [
        _fact("hs_classification", "7326.90", "certification", "cert.pdf"),
        _fact("hs_classification", "8431.39", "purchase_order", "po.pdf"),
    ]
    row = _rows(build_review(SCHEMA, facts, "AMB-220"))["hs_classification"]
    assert row["status"] == "conflicting"
    assert "7326.90" in row["value"] and "8431.39" in row["value"]
    paths = {source["path"] for source in row["sources"]}
    assert paths == {"cert.pdf", "po.pdf"}


def test_agreeing_sources_confirm() -> None:
    facts = [
        _fact("hs_classification", "7326.90", "certification", "cert.pdf"),
        _fact("hs_classification", "7326.90.90", "invoice", "inv.pdf"),  # same at 6 digits
    ]
    row = _rows(build_review(SCHEMA, facts, "AMB-220"))["hs_classification"]
    assert row["status"] == "confirmed"


def test_origin_criterion_is_never_confirmed() -> None:
    # The certificate asserts 'B', but no working paper exists in the dataset.
    facts = [_fact("origin_criterion", "B", "certification")]
    row = _rows(build_review(SCHEMA, facts, "AMB-220"))["origin_criterion"]
    assert row["status"] == "inferred"
    assert "working paper" in row["note"]


def test_every_confirmed_row_has_a_source() -> None:
    facts = [
        _fact("importer", "Brennick", "certification"),
        _fact("hs_classification", "7326.90", "certification"),
    ]
    review = build_review(SCHEMA, facts, "AMB-220")
    for section in review["sections"]:
        for row in section.get("rows", []):
            if row["status"] == "confirmed":
                assert row["sources"], f"{row['field_id']} confirmed with no evidence"
