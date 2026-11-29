#!/usr/bin/env python3
"""Assemble site/data for the static Origin Desk site (Vercel-hostable).

Reads the pipeline's real outputs (out/*.json) and writes:
  site/data/desk.json           per-part view model (verdict, inputs, todos, HS, stepper)
  site/data/amb230_dpp.json    the AMB-230 passport record
  site/data/discrepancies.json the 10 findings
  site/data/pipeline_report.json
  site/data/verified.json      human approvals (names + timestamps)
Run after the pipeline:  .venv/bin/python make_site.py
"""
import json
import shutil
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent
OUT = ROOT / "out"
SITE_DATA = ROOT / "site" / "data"
SITE_DATA.mkdir(parents=True, exist_ok=True)

REGIONS = ("CA", "US", "MX")

DISC_PARTS = {
    "HS classification disagreement on live CUSMA certification": ["AMB-220", "AMB-240"],
    "DPP draft mass disagrees with engineering sources": ["AMB-230"],
    "Gusset origin unknown - supplier refuses to certify": ["AMB-240"],
    "Criterion-B exposure on AMB-240": ["AMB-240"],
    "Stale ERP BOM contradicts engineering Rev C": ["AMB-220"],
    "304 stainless origin: three sources disagree": [],
    "Possible duplicate payment - INV-88412": [],
    "Supplier qualification risk: Alumarel ISO renewal postponed": ["AMB-230", "AMB-240"],
    "Byte-identical duplicate in the archive root": [],
    "PII file present in the corpus": [],
}

DISC_TODO = {
    "HS classification disagreement on live CUSMA certification": (
        "Confirm the HS code",
        "Your documents use two different codes. We suggest one below - you decide."),
    "Gusset origin unknown - supplier refuses to certify": (
        "Get origin proof from Bayline",
        "The distributor refuses to certify the gusset's origin (stock, multiple sources)."),
    "Criterion-B exposure on AMB-240": (
        "Decide how the Taiwan parts are treated",
        "Clevis kits and isolator pads are non-CUSMA inputs; the tariff-shift argument is a judgment call."),
    "Stale ERP BOM contradicts engineering Rev C": (
        "Sync the ERP with engineering Rev C",
        "The ERP BOM export still lists the old bolt; certify from engineering data, not the ERP."),
    "Supplier qualification risk: Alumarel ISO renewal postponed": (
        "Ask Alumarel for their renewal plan",
        "Your main aluminium supplier's ISO renewal is postponed - qualification risk on both tracks."),
    "DPP draft mass disagrees with engineering sources": (
        "Fix the passport mass value",
        "Paul's draft says 1.24 kg; the spec sheet and BOM say 1.42 kg."),
}

DPP_TODO = {
    "Recycled content": ("Get lot-level recycled content",
                         "The buyer rejected the typical 30% - they want values for the actual aluminium lots, with the supplier's document."),
    "Origin & metal traceability": ("Find where the metal was cast",
                                    "Requires the French datasheet from Alumarel - queued for the FR pass, not dropped."),
    "Substances of concern": ("Request the substances-of-concern declaration", "Ask Alumarel for the formal declaration."),
    "Lot / batch reference": ("Tie the order to its lots",
                              "Connect the 400-unit order to traveller and receiving-log lots (OCR'd in the live demo)."),
    "Carbon footprint": ("Confirm the carbon method with the supplier",
                         "Per-unit value is derived (factor x mass); the buyer asks for methodology and source."),
}


def load(name):
    p = OUT / name
    return json.loads(p.read_text()) if p.exists() else None


def part_view(part, tracker, dpp=None):
    p = tracker["products"][part]
    inputs = []
    proven = 0
    for i in p["inputs"]:
        bucket = i.get("origin_bucket") or ("CA" if i.get("origin_stated", "").startswith("Canada") else "?")
        ev = [e for e in i.get("evidence", []) if e]
        has_doc = len(ev) > 1  # more than the engineering BOM itself
        consumable = any("consumable" in (str(x).lower()) for x in [i.get("description", ""), " ".join(i.get("notes", []))])
        if bucket in REGIONS and has_doc and not consumable:
            proof, tone = "Proven", "ok"
            proven += 1
        elif consumable:
            proof, tone = "Missing", "bad"
        elif bucket in ("unknown", ""):
            proof, tone = "Missing" if not has_doc else "Not proven", "bad"
        else:
            proof, tone = "Not proven", "bad"
        inputs.append({
            "input": i["input_pn"], "description": i.get("description"),
            "supplier": i.get("supplier"),
            "made_in": (i.get("origin_stated") or "Unknown"),
            "ext_cost_cad": i.get("ext_cost_cad"),
            "proof": proof, "tone": tone,
            "evidence": ev,
        })
    split = p.get("origin_cost_split_cad", {})
    total = sum(split.values()) or 1
    regional = sum(v for k, v in split.items() if k in REGIONS)
    return {
        "part": part,
        "name": (p.get("summary") or {}).get("name") or part,
        "customer": (p.get("summary") or {}).get("customer"),
        "verdict": "NOT YET",
        "inputs": inputs,
        "proven": {"x": proven, "y": len(inputs)},
        "regional_pct": round(100 * regional / total),
        "material_total_cad": p.get("material_total_cad"),
        "split": split,
    }


def main():
    tracker = load("cusma_tracker.json")
    dpp = load("amb230_dpp.json")
    discs = load("discrepancies.json")
    report = load("pipeline_report.json")
    verified = load("verified.json")

    parts = {}
    for part in ("AMB-220", "AMB-240"):
        v = part_view(part, tracker)
        todos = []
        for d in discs or []:
            for dp in DISC_PARTS.get(d["title"], []):
                if dp == part and d["title"] in DISC_TODO:
                    t, s = DISC_TODO[d["title"]]
                    todos.append({"title": t, "sub": s, "tag": d["severity"]})
        # consumables without declarations
        cons = [i for i in v["inputs"] if i["proof"] == "Missing" and (i.get("ext_cost_cad") or 0) > 2]
        if cons:
            todos.insert(0, {
                "title": f"Get origin proof from {cons[0]['supplier']}",
                "sub": "Consumables (powder coat, weld wire) have no supplier declaration on file.",
                "tag": "medium"})
        v["todos"] = todos
        v["hs"] = {
            "options": [
                {"code": "7326.90", "suggested": True,
                 "desc": "Other articles of iron or steel. Fits welded, powder-coated mounts sold on their own.",
                 "used_in": "certification APW-CUSMA-2026-01 · engineering costing · Wen's HS notes"},
                {"code": "8431.39", "suggested": False,
                 "desc": "Parts of lifting and handling machinery. Only fits if the mount is made solely for the customer's machine.",
                 "used_in": "Brennick purchase order 4500012877 · EDI 850"},
            ],
            "docs_checked": 5,
        }
        parts[part] = v

    if dpp:
        # AMB-230 inputs from the engineering BOM (same table as the metal parts)
        bom = []
        coll = OUT / "collections" / "bom_line.json"
        if coll.exists():
            for r in json.loads(coll.read_text()):
                if r.get("parent") == "AMB-230":
                    supplier = r.get("supplier")
                    origin = r.get("origin")
                    pn = r.get("input_pn")
                    proof = "Proven" if supplier == "Alumarel" else ("Missing" if (r.get("ext_cost") or 0) > 3 else "Not proven")
                    bom.append({
                        "input": pn, "description": r.get("description"), "supplier": supplier,
                        "made_in": origin, "ext_cost_cad": r.get("ext_cost"),
                        "proof": proof, "tone": "ok" if proof == "Proven" else "bad",
                        "evidence": [r.get("source") or "04_Engineering/BOMs/AMB_Series_Engineering_BOMs_2026.xlsx#AMB-230"],
                    })
        fields = dpp.get("fields", [])
        backed = [f for f in fields if f.get("sources") and (f.get("status") in (None, "done", "derived - methodology per fiche technique"))]
        todos = []
        for f in fields:
            st = f.get("status")
            if st not in (None, "done") and f["field"] in DPP_TODO:
                t, s = DPP_TODO[f["field"]]
                todos.append({"title": t, "sub": s, "tag": "high" if st == "open" else "medium"})
        mass_note = dpp.get("mass_conflict")
        if mass_note:
            todos.insert(0, {"title": "Fix the passport mass value", "sub": mass_note, "tag": "high"})
        parts["AMB-230"] = {
            "part": "AMB-230",
            "name": "TIG-welded aluminium sensor bracket",
            "customer": "Lindqvist & Haag Industriebedarf GmbH (Bremen, Germany)",
            "verdict": "NOT YET",
            "is_dpp": True,
            "dpp": {"backed": len(backed), "fields": len(fields),
                    "buyer": dpp.get("buyer"), "order": dpp.get("order")},
            "todos": todos,
            "hs": {"options": [
                {"code": "7616.99", "suggested": True,
                 "desc": "Other articles of aluminium. Fits a welded aluminium bracket sold on its own.",
                 "used_in": "engineering spec sheet · costing workbook"},
            ], "docs_checked": 3},
            "inputs": bom, "proven": {"x": len(backed), "y": len(fields)},
            "regional_pct": None,
        }

    desk = {
        "generated_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "files_read": 193,
        "parts": parts,
        "hs_conflict_note": "Two codes appear across your documents. We suggest, you decide - it is not a customs ruling.",
        "approvals": [{"what": k, "by": v.get("by"), "at": v.get("at")}
                      for k, v in (verified or {}).items()],
    }
    (SITE_DATA / "desk.json").write_text(json.dumps(desk, indent=1))
    for src in ("amb230_dpp.json", "discrepancies.json", "pipeline_report.json", "verified.json"):
        p = OUT / src
        if p.exists():
            shutil.copy2(p, SITE_DATA / src)
    print("site data written:", ", ".join(p.name for p in SITE_DATA.iterdir()))
    print("parts:", {k: {"proven": v["proven"], "todos": len(v.get("todos", []))} for k, v in parts.items()})


if __name__ == "__main__":
    main()
