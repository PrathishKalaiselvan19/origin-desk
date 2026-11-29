"""Stage 4/5 - write the collections, the two deliverable records, and the
demo pages: a QR-code Digital Product Passport for AMB-230 and a CUSMA
input-tracker view. Every field links to its source document.
"""
import html as H
import json
import shutil
from pathlib import Path

CSS = """
body{font-family:-apple-system,Segoe UI,sans-serif;margin:0;background:#f6f7f9;color:#17181a}
.wrap{max-width:880px;margin:0 auto;padding:32px 20px 60px}
h1{font-size:26px;margin-bottom:2px}.sub{color:#5b6270;font-size:14px;margin-bottom:24px}
table{border-collapse:collapse;width:100%;background:#fff;border:1px solid #e3e5e8;border-radius:8px}
th,td{text-align:left;padding:10px 12px;font-size:13px;border-bottom:1px solid #edeff1;vertical-align:top}
th{background:#17181a;color:#fff;font-weight:600}
tr:last-child td{border-bottom:none}
a{color:#0a5bd3;text-decoration:none}a:hover{text-decoration:underline}
.tag{display:inline-block;padding:2px 8px;border-radius:10px;font-size:11px;font-weight:600}
.good{background:#e1f7e8;color:#0a6b2d}.warn{background:#fdeccd;color:#8a5a00}.bad{background:#fdd9d7;color:#a52019}
.flag{background:#e8e9ec;color:#454a53}.cy{background:#f7f7cf;color:#6d6312}
.meta{font-size:12.5px;color:#5b6270;margin:6px 0 18px}
.two{display:flex;gap:14px;align-items:center}
.badge{border:1px solid #e3e5e8;background:#fff;border-radius:10px;padding:12px 16px;font-size:13px}
.disc{border-left:4px solid #c33;background:#fff;border-radius:8px;padding:10px 14px;margin:8px 0;font-size:13.5px}
.disc b{font-size:13px}
footer{margin-top:28px;color:#8b919b;font-size:11.5px}
"""

_buckets = {}
set_bucket_map = _buckets.update


def evidence_href(src):
    """Pure path to the evidence copy; sheet/row hints stay in the display label."""
    pure = src.split("#")[0]
    return f"evidence/{_buckets.get(pure, '01_CORE_TRACK2')}/{pure}"


def evidence_label(src):
    base = src.split("#")[0].split("/")[-1]
    frag = src.split("#")[1] if "#" in src else None
    return H.escape(base) + (f" <i>({H.escape(frag)})</i>" if frag else "")

def write_collections(all_records, out_dir):
    out_dir = Path(out_dir)
    (out_dir / "collections").mkdir(parents=True, exist_ok=True)
    kinds = {}
    for r in all_records:
        kinds.setdefault(r["kind"], []).append(r)
    for kind, recs in kinds.items():
        (out_dir / "collections" / f"{kind}.json").write_text(
            json.dumps(recs, indent=1, ensure_ascii=False))
    (out_dir / "collections" / "index.json").write_text(
        json.dumps({k: len(v) for k, v in sorted(kinds.items())}, indent=1))
    return {k: len(v) for k, v in kinds.items()}


def write_json(obj, path):
    Path(path).write_text(json.dumps(obj, indent=1, ensure_ascii=False))


def passport_html(dpp, discrepancies, qr_path="qr_amb230.png"):
    rows = []
    for f in dpp["fields"]:
        value = f["value"]
        if isinstance(value, (dict, list)):
            value = json.dumps(value, ensure_ascii=False)
        badge = '<span class="tag good">done</span>'
        if f.get("status") == "open":
            badge = '<span class="tag bad">open</span>'
        elif f.get("status") and f["status"] != "done":
            badge = f'<span class="tag warn">{H.escape(str(f["status"]))}</span>'
        srcs = " · ".join(f'<a href="{evidence_href(s)}" target="_blank">{evidence_label(s)}</a>'
                          for s in f["sources"]) or "<i>open item</i>"
        note = f'<div class="meta">{H.escape(f["note"])}</div>' if f.get("note") else ""
        rows.append(f"<tr><td><b>{H.escape(str(f['field']))}</b>{note}</td>"
                    f"<td>{H.escape(str(value))}</td><td>{badge}</td><td>{srcs}</td></tr>")
    return f"""<!doctype html><html><head><meta charset="utf-8">
<title>Digital Product Passport - AMB-230</title><style>{CSS}</style></head><body><div class="wrap">
<h1>Digital Product Passport - AMB-230</h1>
<div class="sub">TIG-welded aluminium sensor bracket · buyer {H.escape(dpp['buyer'])} · order {H.escape(dpp['order'])}</div>
<div class="two">
  <div class="badge"> &#9679; Every field links to its source document.<br>
  &#9679; Computed values are marked and show their method.<br>
  &#9679; Open items are stated honestly, with next steps.</div>
  <img src="{qr_path}" width="96" height="96" alt="QR to this passport"/>
</div>
<table><tr><th style="width:210px">Field</th><th>Value</th><th style="width:80px">Status</th><th style="width:150px">Sources</th></tr>
{''.join(rows)}
</table>
<h3 style="margin-top:26px">Flags raised for human review</h3>
{''.join(f'<div class="disc"><b>{H.escape(d["title"])}</b> - {H.escape(d["finding"])}</div>' for d in discrepancies)}
<footer>Avonbrook Precision Works (Example) Inc. - fictitious company created for K-Dub Hacks 2026. Pipeline output; all values pending human verification.</footer>
</div></body></html>"""


def tracker_html(products, cusma_cert, discrepancies):
    sections = []
    for part in ("AMB-220", "AMB-240"):
        p = products[part]
        rows = []
        for i in p["inputs"]:
            bucket = i["origin_bucket"]
            tag = {"CA": '<span class="tag good">CA</span>', "US": '<span class="tag good">US</span>',
                   "MX": '<span class="tag good">MX</span>',
                   "nonregional": '<span class="tag bad">NON-CUSMA</span>',
                   "unknown": '<span class="flag tag">UNKNOWN</span>'}[bucket]
            srcs = " · ".join(f'<a href="{evidence_href(s)}" target="_blank">{evidence_label(s)}</a>'
                              for s in i["evidence"])
            gaps = f'<div class="meta" style="color:#a52019">{H.escape("; ".join(i["gaps"]))}</div>' if i["gaps"] else ""
            rows.append(f"<tr><td><code>{H.escape(i['input_pn'])}</code></td><td>{H.escape(str(i['description']))}{gaps}</td>"
                        f"<td>{H.escape(str(i['supplier']))}</td><td>{tag}</td><td>{H.escape(str(i['hs_suggested']) or '-')}</td>"
                        f"<td>{i['ext_cost_cad']:.2f}</td><td>{srcs}</td></tr>")
        sections.append(f"""
<h2 style="margin-top:34px">{part} - {H.escape(str(p['summary'].get('name','')))} <span style="font-weight:400;color:#5b6270;font-size:15px">({H.escape(str(p['summary'].get('customer','')))})</span></h2>
<div class="meta">Material cost CAD {p['material_total_cad']} · origin split {H.escape(json.dumps(p['origin_cost_split_cad']))} ·
<b>risk share (non-CUSMA + unknown): {int(round((p['risk_share'] or 0)*100))}%</b></div>
<table><tr><th>Input</th><th style="width:190px">Description</th><th>Supplier</th><th>Origin</th><th>HS (sugg.)</th><th>Ext CAD</th><th>Evidence</th></tr>
{''.join(rows)}
</table>""")
    return f"""<!doctype html><html><head><meta charset="utf-8"><title>CUSMA content tracker</title><style>{CSS}</style></head>
<body><div class="wrap">
<h1>CUSMA content tracker - input evidence map</h1>
<div class="sub">Existing blanket certification APW-CUSMA-2026-01 claims origin criterion B for AMB-220 and AMB-240
(ref PO 4500012877, blanket 2026-09-01 to 2027-08-31). This map shows what the evidence actually supports - and where it does not.</div>
<div class="badge">&#9679; AI suggested, human confirms: no formula here certifies anything legally.<br>
&#9679; Green rows trace to supplier invoices, MTRs and CUSMA certifications on file.</div>
{''.join(sections)}
<h3 style="margin-top:26px">Discrepancies and risks</h3>
{''.join(f'<div class="disc"><b>{H.escape(d["title"])}</b> <span class="tag cy">{H.escape(d["severity"])}</span><br>{H.escape(d["finding"])}</div>' for d in discrepancies)}
<footer>Avonbrook Precision Works (Example) Inc. - fictitious company created for K-Dub Hacks 2026. Pipeline output; pending human verification.</footer>
</div></body></html>"""


def index_html():
    return f"""<!doctype html><html><head><meta charset="utf-8"><title>Avonbrook Track 2 demo</title><style>{CSS}</style></head>
<body><div class="wrap"><h1>Avonbrook Track 2 - trade data pipeline</h1>
<div class="sub">Manufacturing AI · K-Dub Hacks 2026 · Track 2 "Your Data, Working for You"</div>
<div class="badge" style="max-width:620px">
<a href="amb230_passport.html">1. Digital Product Passport - AMB-230 (QR page, every field cited)</a><br><br>
<a href="cusma_tracker.html">2. CUSMA content tracker - AMB-220 / AMB-240 input evidence map</a><br><br>
<a href="pipeline_report.json">3. Machine-readable pipeline report (collections index, discrepancy list)</a>
</div></div></body></html>"""


def package_demo(demo_dir, evidence_src, passport, tracker, index, qr_url, report, names):
    demo = Path(demo_dir)
    demo.mkdir(parents=True, exist_ok=True)
    ev = demo / "evidence"
    if ev.exists():
        shutil.rmtree(ev)
    shutil.copytree(evidence_src, ev)          # full bucketed filter tree
    (demo / "amb230_passport.html").write_text(passport)
    (demo / "cusma_tracker.html").write_text(tracker)
    (demo / "index.html").write_text(index)
    shutil.copy(names["report"], demo / "pipeline_report.json")
    import qrcode
    img = qrcode.make(qr_url)
    img.save(demo / "qr_amb230.png")
    return demo / "index.html"
