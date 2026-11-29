"""Score the pipeline against eval/golden.json.

Two numbers matter and they are not interchangeable:

  must_pass  behaviour that already works. Any failure is a regression — do not trade
             these for gains on targets.
  targets    known weaknesses worth fixing. This is what an improvement run maximises.

Usage:
    .venv\\Scripts\\python.exe tools\\score.py            # rebuild, then score
    .venv\\Scripts\\python.exe tools\\score.py --no-run   # score existing artifacts
    .venv\\Scripts\\python.exe tools\\score.py --json     # machine-readable, for a loop
"""

from __future__ import annotations

import argparse
import json
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
GOLDEN = ROOT / "eval" / "golden.json"
ARTIFACTS = ROOT / "artifacts"
_VENV_PYTHON = ROOT / ".venv" / "Scripts" / "python.exe"
# Windows uses a venv; CI runs on the runner's own interpreter.
PYTHON = _VENV_PYTHON if _VENV_PYTHON.exists() else Path(sys.executable)


def build(part: str) -> Path:
    """Run the pipeline for one part and keep its review file."""
    subprocess.run(
        [str(PYTHON), "pipeline/run.py", "--part", part, "--quiet"],
        cwd=ROOT,
        check=True,
        capture_output=True,
        text=True,
    )
    target = ARTIFACTS / f"review-{part}.json"
    shutil.copy(ARTIFACTS / "review.json", target)
    return target


def _rows(review: dict) -> dict[tuple[str | None, str], dict]:
    """Index rows by (group key, field id) and (None, field id) for non-repeat sections."""
    out: dict[tuple[str | None, str], dict] = {}
    for section in review.get("sections", []):
        for row in section.get("rows") or []:
            out[(None, row["field_id"])] = row
        for group in section.get("groups", []):
            for row in group.get("rows") or []:
                out[(group["key"], row["field_id"])] = row
    return out


def check(assertion: dict, rows: dict) -> tuple[bool, str]:
    """Evaluate one assertion. Returns (passed, reason)."""
    key = (assertion.get("entity"), assertion["field"])
    row = rows.get(key)
    if row is None:
        return False, f"no row for {key}"

    expected = assertion.get("status")
    if expected == "missing_or_conflicting":
        if row["status"] not in ("missing", "conflicting"):
            return False, f"status {row['status']} is neither missing nor conflicting"
    elif expected and row["status"] != expected:
        return False, f"status {row['status']} != {expected}"

    # value may be a string or a dict; str() first, never join over a string (that would
    # iterate its characters and break every substring check).
    text = str(row.get("value") or "").lower()
    for needle in assertion.get("value_contains", []):
        if needle.lower() not in text:
            return False, f"value missing {needle!r}"

    note = (row.get("note") or "").lower()
    for needle in assertion.get("note_contains", []):
        if needle.lower() not in note:
            return False, f"note missing {needle!r}"

    for banned in assertion.get("evidence_excludes", []):
        if any(str(src.get("path", "")).endswith(banned) for src in row.get("sources", [])):
            return False, f"cites excluded document {banned}"

    return True, "ok"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--no-run", action="store_true", help="score existing artifacts")
    parser.add_argument("--json", action="store_true", help="machine-readable output")
    parser.add_argument("--verbose", action="store_true")
    parser.add_argument(
        "--heldout",
        action="store_true",
        help="ALSO score the held-out set. Do not use this while tuning; it is the check "
        "that the improvement generalises rather than fitting the visible assertions.",
    )
    args = parser.parse_args(argv)

    golden = json.loads(GOLDEN.read_text(encoding="utf-8"))
    tiers = ["must_pass", "targets"] + (["heldout"] if args.heldout else [])
    results: dict[str, list[dict]] = {tier: [] for tier in tiers}

    for part in golden["parts"]:
        path = ARTIFACTS / f"review-{part}.json"
        if not args.no_run:
            path = build(part)
        if not path.exists():
            print(f"missing {path} — run without --no-run", file=sys.stderr)
            return 2
        rows = _rows(json.loads(path.read_text(encoding="utf-8")))

        for tier in tiers:
            for assertion in golden.get(tier, []):
                if assertion["part"] != part:
                    continue
                passed, reason = check(assertion, rows)
                results[tier].append(
                    {"id": assertion["id"], "part": part, "passed": passed, "reason": reason}
                )

    def tally(tier: str) -> tuple[int, int]:
        items = results[tier]
        return sum(1 for i in items if i["passed"]), len(items)

    counts = {tier: tally(tier) for tier in tiers}
    mp_pass, mp_total = counts["must_pass"]
    total_pass = sum(c[0] for c in counts.values())
    total = sum(c[1] for c in counts.values())
    score = round(total_pass / max(1, total) * 100, 1)

    if args.json:
        payload: dict = {
            tier: {"passed": counts[tier][0], "total": counts[tier][1], "items": results[tier]}
            for tier in tiers
        }
        payload["score"] = score
        payload["regressions"] = [i["id"] for i in results["must_pass"] if not i["passed"]]
        print(json.dumps(payload, indent=2))
        return 0 if mp_pass == mp_total else 1

    print()
    for tier in tiers:
        label = "heldout" if tier == "heldout" else tier
        print(f"  {label:9}  {counts[tier][0]}/{counts[tier][1]}")
    print(f"  score      {score}%\n")

    for tier in tiers:
        for item in results[tier]:
            if item["passed"] and not args.verbose:
                continue
            mark = "PASS" if item["passed"] else "FAIL"
            print(f"  [{mark}] {tier:9} {item['id']:26} {item['reason']}")

    regressions = [i for i in results["must_pass"] if not i["passed"]]
    if regressions:
        print(f"\n  {len(regressions)} regression(s) — these were working and must be fixed.\n")

    if args.heldout:
        held = [i for i in results["heldout"] if not i["passed"]]
        if held:
            print(f"  {len(held)} held-out check(s) failed: the change did not generalise.\n")

    return 0 if mp_pass == mp_total else 1


if __name__ == "__main__":
    raise SystemExit(main())
