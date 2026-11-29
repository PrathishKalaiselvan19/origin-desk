#!/usr/bin/env python3
"""Avonbrook Track 2 pipeline - one command from raw data room to demo pages.

  python run.py                       # deterministic tier (no key needed)
  python run.py --llm                 # + Spur GLM 5.3 upgrade pass (needs .env)

Inputs:  --data   the extracted data room   (default ~/Downloads/99_Misc_extract)
         --triage the triage outputs        (default ~/Downloads/99_Misc_triage)
Outputs: out/collections/*.json, out/amb230_dpp.json, out/cusma_tracker.json,
         out/discrepancies.json, out/pipeline_report.json, demo/*.html
"""
import argparse
import json
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from avonbrook import extract, graph, output
from avonbrook.helpers import load_manifest, ocr_sidecar_text, validate
from avonbrook.llm import LLM, llm_classify

HOME = Path.home()


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", default=str(HOME / "Downloads/99_Misc_extract"))
    ap.add_argument("--triage", default=str(HOME / "Downloads/99_Misc_triage"))
    ap.add_argument("--filter", default=str(HOME / "Downloads/99_Misc_filter"))
    ap.add_argument("--out", default="out")
    ap.add_argument("--demo", default="demo")
    ap.add_argument("--qr-url", default="https://avonbrook.example/passport/AMB-230")
    ap.add_argument("--llm", action="store_true", help="enable the LLM tier (needs SPUR_API_KEY/SPUR_BASE_URL)")
    args = ap.parse_args()

    t0 = time.time()
    data = Path(args.data).expanduser()
    triage = Path(args.triage).expanduser()
    out = Path(args.out)
    out.mkdir(exist_ok=True)

    llm = LLM()
    print(f"[llm] {llm.status()}")

    manifest = load_manifest(triage)
    print(f"[1] manifest: {len(manifest)} files")

    coll = {}
    coll["invoice"] = extract.extract_invoices(manifest, data)
    coll["purchase_order"] = extract.extract_purchase_orders(manifest, data)
    coll["edi_doc"] = extract.parse_edi(manifest, data)
    bom_lines, products = extract.parse_engineering_boms(data)
    coll["bom_line"] = bom_lines
    coll["cost_row"] = extract.parse_costing(data)
    coll["tracker_input"] = extract.parse_origin_tracker(data)
    coll["dpp_draft_row"] = extract.parse_dpp_draft(data)
    coll["sec232_row"] = extract.parse_sec232(data)
    coll["cert"] = extract.parse_cusma_certs(data) + extract.inventory_plant_certs(manifest, data)
    coll["mill_cert"] = extract.parse_mtrs(manifest, triage)
    coll["ap_entry"], ap_header = extract.parse_ap_register(data)
    coll["email"] = extract.extract_emails(manifest, data)
    print("[2] deterministic extraction: " + ", ".join(f"{k}={len(v)}" for k, v in coll.items()))

    # ---- LLM tier (optional): upgrade fuzzy records with GLM 5.3
    llm_records = []
    if args.llm and llm.enabled:
        for m in manifest:
            if m["ext"] not in (".pdf", ".docx", ".eml") or m["top_folder"] not in ("02_Sales", "03_Purchasing", "05_Trade"):
                continue
            text = (m.get("text") or "") + "\n" + (m.get("ocr_text") or "")
            if len(text.strip()) < 80:
                continue
            res = llm_classify(llm, text, m["path"])
            if res:
                res["source"] = m["path"]
                llm_records.append(res)
        print(f"[2b] LLM tier: {llm.calls} model calls, {llm.failures} failures, {len(llm_records)} records upgraded")
    elif args.llm and not llm.enabled:
        sys.stderr.write("[llm] --llm requested but no API key/base URL in .env; continuing deterministic-only\n")

    bad = validate([r for rs in coll.values() for r in rs])
    if bad:
        print(f"[!] {len(bad)} records rejected: {bad[:3]}{'...' if len(bad) > 3 else ''}")

    # ---- Stage 3: graphs + deliverables + discrepency checks
    focus = {}
    for part in ("AMB-220", "AMB-240"):
        focus[part] = graph.assemble_product(part, products.get(part, {}), bom_lines, coll["tracker_input"], coll["cost_row"])
    dpp = graph.build_dpp_amb230(products, bom_lines, coll["dpp_draft_row"],
                                [c for c in coll["cert"] if c.get("cert_type", "").startswith(("welding", "iso"))])
    discs = graph.run_checks(focus, products, coll["tracker_input"],
                             coll["cert"], coll["edi_doc"], coll["mill_cert"],
                             coll["cert"], [ *coll["ap_entry"] ], data, manifest,
                             dupes_path=Path(args.triage).expanduser() / "duplicates.txt")
    print(f"[3] discrepancy checks: {len(discs)} findings")

    # ---- Stage 4/5: write collections, JSON records, demo pages
    counts = output.write_collections([r for rs in coll.values() for r in rs], out)
    output.write_json(dpp, out / "amb230_dpp.json")
    output.write_json({"cusma_cert_refs": [c["source"] for c in coll["cert"] if c.get("cert_no")],
                       "products": focus}, out / "cusma_tracker.json")
    output.write_json(discs, out / "discrepancies.json")
    report = {
        "generated_utc": datetime.now(timezone.utc).isoformat(timespec="seconds"),
        "data_room": str(data),
        "files_seen": len(manifest),
        "collections": counts,
        "llm": {"enabled": llm.enabled, "model": llm.model, "calls": llm.calls, "failures": llm.failures},
        "llm_records": llm_records,
        "discrepancies": discs,
        "dpp_open_fields": [f["field"] for f in dpp["fields"] if f.get("status") not in (None, "done")],
        "ap_register_88412_rows": [e["row"] for e in coll["ap_entry"] if e.get("interesting")],
        "ap_register_header": ap_header,
        "runtime_s": round(time.time() - t0, 1),
    }
    output.write_json(report, out / "pipeline_report.json")

    import csv as _csv
    with open(triage / "manifest_curated.csv", newline="") as f:
        output.set_bucket_map({r["path"]: r["bucket"] for r in _csv.DictReader(f)})

    passport = output.passport_html(dpp, discs)
    index = output.index_html()
    tracker = output.tracker_html(focus, [c for c in coll["cert"] if c.get("cert_no")], discs)
    idx = output.package_demo(args.demo, Path(args.filter), passport, tracker, index,
                              args.qr_url, report,
                              {"report": out / "pipeline_report.json"})

    print(f"[4] collections -> {out / 'collections'}  ({sum(counts.values())} records)")
    print(f"[5] demo  -> {idx}")
    print(f"    DPP fields: {sum(1 for f in dpp['fields'] if f.get('status') in (None,'done'))} done / "
          f"{sum(1 for f in dpp['fields'] if f.get('status') not in (None,'done'))} open/honest")
    print(f"    discrepancies: " + ", ".join(f"{d['severity']}: {d['title']}" for d in discs))
    print(f"done in {report['runtime_s']}s")


if __name__ == "__main__":
    main()
