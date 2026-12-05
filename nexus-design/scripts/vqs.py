#!/usr/bin/env python3
"""Visual Quality Score (0-100) calculator. Criteria: references/visual-review.md.

Input: a JSON scorecard written by the reviewer AFTER looking at real screenshots:
{
  "target": "examples/maps-glass",
  "evidence": ["nexus-audit/mobile-light-default.png", "..."],   # REQUIRED, files must exist
  "audit_report": "nexus-audit/report.json",                     # optional, from visual_audit.mjs
  "categories": {
    "typography":    {"score": 13, "notes": "..."},              # score within 0..max
    "iconography":   {"score": 9},
    "composition":   {"score": 13},
    "geometry":      {"score": 9},
    "materials":     {"score": 17},                              # or {"na": true, "reason": "..."}
    "motion":        {"na": true, "reason": "static screenshots only"},
    "accessibility": {"score": 9},
    "anti_slop":     {"score": 10}
  },
  "critical_defects": ["..."]                                     # reviewer-found blockers
}

Rules enforced here:
  * No evidence files -> refuses to score (exit 4).
  * N/A categories are excluded and the total is normalised to 100.
  * Any critical defect (reviewer list or audit report 'critical') -> status FAIL regardless of score.
  * Pass threshold: 90.
"""
from __future__ import annotations

import argparse
import json
import os
import sys

MAX = {"typography": 15, "iconography": 10, "composition": 15, "geometry": 10,
       "materials": 20, "motion": 10, "accessibility": 10, "anti_slop": 10}
THRESHOLD = 90.0


def compute(card: dict, base_dir: str = ".") -> dict:
    evidence = card.get("evidence") or []
    existing = [e for e in evidence if os.path.exists(os.path.join(base_dir, e))]
    if not existing:
        raise SystemExit("vqs: no existing screenshot/video evidence listed; scores without visual evidence are not allowed")
    cats = card.get("categories", {})
    unknown = set(cats) - set(MAX)
    if unknown:
        raise SystemExit(f"vqs: unknown categories {sorted(unknown)}")
    missing = set(MAX) - set(cats)
    if missing:
        raise SystemExit(f"vqs: every category needs a score or an explicit na with reason; missing {sorted(missing)}")
    got = 0.0
    possible = 0
    rows = []
    for name, mx in MAX.items():
        c = cats[name]
        if c.get("na"):
            if not c.get("reason"):
                raise SystemExit(f"vqs: category {name} marked na without a reason")
            rows.append((name, None, mx, c.get("reason")))
            continue
        s = float(c["score"])
        if not 0 <= s <= mx:
            raise SystemExit(f"vqs: {name} score {s} outside 0..{mx}")
        got += s
        possible += mx
        rows.append((name, s, mx, c.get("notes", "")))
    if possible == 0:
        raise SystemExit("vqs: all categories are na")
    total = round(got / possible * 100, 1)
    critical = list(card.get("critical_defects") or [])
    rep = card.get("audit_report")
    if rep and os.path.exists(os.path.join(base_dir, rep)):
        with open(os.path.join(base_dir, rep), encoding="utf-8") as fh:
            audit = json.load(fh)
        critical += [f"audit:{c.get('run')}:{c.get('kind')}" for c in audit.get("critical", [])]
    status = "PASS" if total >= THRESHOLD and not critical else "FAIL"
    return {"total": total, "status": status, "threshold": THRESHOLD, "critical": critical, "rows": rows,
            "evidence": existing, "excluded": [r[0] for r in rows if r[1] is None]}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("scorecard")
    ap.add_argument("--json", action="store_true")
    a = ap.parse_args(argv)
    with open(a.scorecard, encoding="utf-8") as fh:
        card = json.load(fh)
    res = compute(card, os.path.dirname(os.path.abspath(a.scorecard)))
    if a.json:
        print(json.dumps(res, indent=1))
    else:
        print(f"Visual Quality Score: {res['total']}/100  ->  {res['status']} (threshold {res['threshold']})")
        for name, s, mx, note in res["rows"]:
            shown = "n/a" if s is None else f"{s:g}/{mx}"
            print(f"  {name:<14} {shown:<8} {note}")
        if res["critical"]:
            print("  critical defects (block release):")
            for c in res["critical"]:
                print(f"    - {c}")
        print(f"  evidence: {len(res['evidence'])} file(s)")
    return 0 if res["status"] == "PASS" else 5


if __name__ == "__main__":
    sys.exit(main())
