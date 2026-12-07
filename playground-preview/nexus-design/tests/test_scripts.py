"""Unit tests for the nexus-design scripts. Run: python3 -m unittest discover -s tests -v"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = os.path.normpath(os.path.join(os.path.dirname(__file__), ".."))
SCRIPTS = os.path.join(ROOT, "scripts")
FIX = os.path.join(ROOT, "tests", "fixtures")
sys.path.insert(0, SCRIPTS)

import contrast  # noqa: E402
import nexus_spring  # noqa: E402
import slop_scan  # noqa: E402
import vqs  # noqa: E402
import validate_skill  # noqa: E402


class SpringTests(unittest.TestCase):
    def test_matches_apple_documented_example(self):
        # developer.apple.com/documentation/swiftui/spring: Spring(duration: 0.5, bounce: 0.3) -> (1.0, 157.9, 17.6)
        p = nexus_spring.spring_params(0.5, 0.3)
        self.assertAlmostEqual(p["stiffness"], 157.9, places=1)
        self.assertAlmostEqual(p["damping"], 17.6, places=1)
        self.assertEqual(p["mass"], 1.0)

    def test_inverse_example(self):
        # Spring(mass: 1, stiffness: 100, damping: 10) -> duration 0.63, bounce 0.5
        import math
        duration = 2 * math.pi / math.sqrt(100)
        bounce = 1 - 10 * duration / (4 * math.pi)
        self.assertAlmostEqual(duration, 0.63, places=2)
        self.assertAlmostEqual(bounce, 0.5, places=2)
        p = nexus_spring.spring_params(duration, bounce)
        self.assertAlmostEqual(p["stiffness"], 100, places=6)
        self.assertAlmostEqual(p["damping"], 10, places=6)

    def test_step_response_ends_at_one_and_overshoots_only_with_bounce(self):
        for d, b in [(0.5, 0.0), (0.35, 0.12), (0.55, 0.28)]:
            t = nexus_spring.settle_time(d, b)
            self.assertLess(abs(nexus_spring.position(t, d, b) - 1), 0.001)
        peak0 = max(nexus_spring.position(i / 1000, 0.5, 0.0) for i in range(2000))
        peak3 = max(nexus_spring.position(i / 1000, 0.5, 0.3) for i in range(2000))
        self.assertLessEqual(peak0, 1.0 + 1e-9)
        self.assertGreater(peak3, 1.02)

    def test_rejects_unsettling_springs(self):
        with self.assertRaises(ValueError):
            nexus_spring.settle_time(0.5, 0.99)
        with self.assertRaises(ValueError):
            nexus_spring.spring_params(0.5, -0.2)

    def test_css_linear_shape(self):
        easing, ms = nexus_spring.css_linear(0.5, 0.0)
        self.assertTrue(easing.startswith("linear(0, ") and easing.endswith(", 1)"))
        self.assertGreater(ms, 500)


class ContrastTests(unittest.TestCase):
    def test_extremes(self):
        self.assertAlmostEqual(contrast.ratio("#000000", "#FFFFFF"), 21.0, places=2)
        self.assertAlmostEqual(contrast.ratio("#777777", "#777777"), 1.0, places=6)

    def test_uikit_secondary_label_measured_value(self):
        r = contrast.ratio("rgba(60,60,67,0.6)", "#FFFFFF")
        self.assertAlmostEqual(r, 3.44, delta=0.02)

    def test_accent_fill_meets_aa(self):
        hig = json.load(open(os.path.join(ROOT, "tokens", "apple-hig.json")))
        ic_blue = hig["color"]["system"]["Blue"]["increasedContrastLight"]
        self.assertGreaterEqual(contrast.ratio("#FFFFFF", ic_blue), 4.5)
        self.assertLess(contrast.ratio("#FFFFFF", hig["color"]["system"]["Blue"]["light"]), 4.5)

    def test_thresholds(self):
        self.assertEqual(contrast.required(17, False), 4.5)
        self.assertEqual(contrast.required(18, False), 3.0)
        self.assertEqual(contrast.required(12, True), 4.5)
        self.assertEqual(contrast.required(13.99, True), 4.5)
        self.assertEqual(contrast.required(14, True), 3.0)
        self.assertEqual(contrast.required(17.99, False), 4.5)
        self.assertEqual(contrast.main(["#888", "#fff", "--size", "10", "--bold"]), 1)

    def test_token_pairs_pass(self):
        self.assertEqual(contrast.token_check(os.path.join(ROOT, "tokens", "nexus.css")), 0)


class SlopScanTests(unittest.TestCase):
    def rules(self, path):
        fs, _ = slop_scan.scan_file(path)
        return {f["rule"] for f in fs}, fs

    def test_bad_fixture_flags_every_pattern(self):
        rules, _ = self.rules(os.path.join(FIX, "slop-bad.html"))
        expected = {"ai-gradient", "gradient-text", "huge-heading", "glow-shadow", "glass-without-backdrop",
                    "infinite-animation", "random-font", "sf-font-file", "emoji-icon", "tailwind-glow",
                    "tailwind-gradient", "sparkle-copy", "uniform-radius"}
        self.assertTrue(expected.issubset(rules), f"missing: {expected - rules}")

    def test_good_fixture_is_clean(self):
        rules, fs = self.rules(os.path.join(FIX, "slop-good.css"))
        self.assertEqual(fs, [])

    def test_allow_annotation(self):
        with tempfile.NamedTemporaryFile("w", suffix=".css", delete=False) as fh:
            fh.write(".spinner { animation: spin 1s infinite; } /* nexus-allow: infinite-animation progress indicator */\n")
        try:
            rules, _ = self.rules(fh.name)
            self.assertNotIn("infinite-animation", rules)
        finally:
            os.unlink(fh.name)

    def test_skill_own_code_is_clean(self):
        rc = slop_scan.main([os.path.join(ROOT, "components"), os.path.join(ROOT, "examples"), "--fail-on", "minor", "--json"])
        self.assertEqual(rc, 0)


class VQSTests(unittest.TestCase):
    def test_normalises_na_categories(self):
        card = json.load(open(os.path.join(FIX, "scorecard-pass.json")))
        res = vqs.compute(card, FIX)
        # 84 of 90 possible (motion excluded) -> 93.3
        self.assertAlmostEqual(res["total"], 93.3, places=1)
        self.assertEqual(res["status"], "PASS")
        self.assertEqual(res["excluded"], ["motion"])

    def test_refuses_without_evidence(self):
        card = json.load(open(os.path.join(FIX, "scorecard-pass.json")))
        card["evidence"] = ["does-not-exist.png"]
        with self.assertRaises(SystemExit):
            vqs.compute(card, FIX)

    def test_refuses_partly_missing_evidence(self):
        card = json.load(open(os.path.join(FIX, "scorecard-pass.json")))
        card["evidence"] = ["evidence.png", "does-not-exist.png"]
        with self.assertRaises(SystemExit):
            vqs.compute(card, FIX)

    def test_listed_but_missing_audit_report_blocks(self):
        card = json.load(open(os.path.join(FIX, "scorecard-pass.json")))
        card["audit_report"] = "nexus-audit/report.json"
        with self.assertRaises(SystemExit):
            vqs.compute(card, FIX)

    def test_web_requires_audit_and_a_declared_platform(self):
        card = json.load(open(os.path.join(FIX, "scorecard-pass.json")))
        card["platform"] = "web"
        with self.assertRaisesRegex(SystemExit, "requires audit_report"):
            vqs.compute(card, FIX)
        del card["platform"]
        with self.assertRaisesRegex(SystemExit, "declare platform"):
            vqs.compute(card, FIX)

    def test_refuses_non_images_and_truncated_png(self):
        card = json.load(open(os.path.join(FIX, "scorecard-pass.json")))
        shot = Path(FIX, "evidence.png").read_bytes()
        with tempfile.TemporaryDirectory() as tmp:
            card["evidence"] = ["evidence.png"]
            for contents in (b"<html></html>", shot[:33], shot[:-4]):
                Path(tmp, "evidence.png").write_bytes(contents)
                with self.assertRaisesRegex(SystemExit, "invalid PNG"):
                    vqs.compute(card, tmp)

    def test_audit_report_needs_full_evidence_matrix(self):
        card = json.load(open(os.path.join(FIX, "scorecard-pass.json")))
        with tempfile.TemporaryDirectory() as tmp:
            card.update(platform="web", audit_report="report.json")
            sizes = [[390, 844], [1440, 900]]
            runs = []
            for size in sizes:
                for scheme in ("light", "dark"):
                    for state in ("default", "reduced-transparency", "increased-contrast"):
                        name = f"{size[0]}-{scheme}-{state}"
                        shot = f"{name}.png"
                        shutil.copyfile(Path(FIX, "evidence.png"), Path(tmp, shot))
                        runs.append(dict(name=name, scheme=scheme, state=state, viewport=size, screenshot=shot))
            card["evidence"] = [runs[0]["screenshot"]]

            def score(entries):
                Path(tmp, "report.json").write_text(json.dumps(dict(runs=entries, viewports=sizes, critical=[])))
                return vqs.compute(card, tmp)

            self.assertEqual(score(runs)["status"], "PASS")
            missing = score(runs[:-1])
            self.assertEqual(missing["status"], "FAIL")
            self.assertIn("audit:evidence-matrix:no 1440x900 dark increased-contrast run", missing["critical"])
            self.assertEqual(score(runs[:6])["status"], "FAIL")
            self.assertEqual(score(runs[:-1] + [dict(runs[-1], screenshot=runs[1]["screenshot"])])["status"], "FAIL")
            Path(tmp, runs[-1]["screenshot"]).write_text("not a screenshot")
            self.assertEqual(score(runs)["status"], "FAIL")
            Path(tmp, "report.json").write_text("{}")
            with self.assertRaises(SystemExit):
                vqs.compute(card, tmp)

    def test_critical_defect_blocks_release(self):
        card = json.load(open(os.path.join(FIX, "scorecard-pass.json")))
        card["critical_defects"] = ["emoji used as tab icons"]
        self.assertEqual(vqs.compute(card, FIX)["status"], "FAIL")

    def test_rejects_out_of_range_and_missing(self):
        card = json.load(open(os.path.join(FIX, "scorecard-pass.json")))
        card["categories"]["typography"]["score"] = 16
        with self.assertRaises(SystemExit):
            vqs.compute(card, FIX)
        card = json.load(open(os.path.join(FIX, "scorecard-pass.json")))
        del card["categories"]["iconography"]
        with self.assertRaises(SystemExit):
            vqs.compute(card, FIX)


class TokenTests(unittest.TestCase):
    def setUp(self):
        self.hig = json.load(open(os.path.join(ROOT, "tokens", "apple-hig.json")))

    def test_hig_facts(self):
        body = self.hig["typography"]["dynamicType"]["iOS, iPadOS Dynamic Type sizes"]["Large (default)"]["Body"]
        self.assertEqual((body["size_pt"], body["leading_pt"]), (17, 22))
        self.assertEqual(self.hig["accessibility"]["controlSize"]["iOS, iPadOS"]["default"], "44x44 pt")
        self.assertEqual(self.hig["typography"]["platformTextSize"]["iOS, iPadOS"]["minimum_pt"], 11)
        for name, entry in self.hig["color"]["system"].items():
            for k in ("light", "dark", "increasedContrastLight", "increasedContrastDark"):
                self.assertRegex(entry[k], r"^#[0-9A-F]{6}$", f"{name}.{k}")

    def test_generated_files_fresh(self):
        for script in ("build_tokens.py", "embed_shaders.py"):
            r = subprocess.run([sys.executable, os.path.join(SCRIPTS, script), "--check"], capture_output=True, text=True)
            self.assertEqual(r.returncode, 0, r.stderr)

    def test_extractor_reproduces_committed_tokens_from_cache(self):
        cache = os.path.join(ROOT, "..", "_research-cache")
        if not os.path.exists(os.path.join(cache, "hig-typography.json")):
            self.skipTest("no local HIG cache (network extraction not run in tests)")
        out = tempfile.mktemp(suffix=".json")
        subprocess.run([sys.executable, os.path.join(SCRIPTS, "extract_hig_tokens.py"), "--cache", cache, "--out", out], check=True, capture_output=True)
        a = json.load(open(out)); b = self.hig
        a.pop("extracted"); b = dict(b); b.pop("extracted")
        self.assertEqual(a, b)
        os.unlink(out)

    def test_icon_map_names_exist_in_bundled_lucide_subset_when_present(self):
        icons = json.load(open(os.path.join(ROOT, "tokens", "icon-map.json")))["icons"]
        bundled = {f[:-4] for f in os.listdir(os.path.join(ROOT, "assets", "icons", "lucide")) if f.endswith(".svg")}
        used_in_examples = {"navigation", "layers", "search", "mic", "user", "house", "coffee", "fuel", "utensils", "train-front",
                            "ellipsis", "share", "info", "triangle-alert", "chevron-right", "moon", "wifi", "bluetooth", "bell", "star", "settings"}
        self.assertTrue(used_in_examples.issubset(bundled), used_in_examples - bundled)
        self.assertGreaterEqual(len(icons), 80)


class MapPaletteTests(unittest.TestCase):
    """Canvas text is invisible to DOM audits: check the map label palette against its halo directly."""
    def test_canvas_labels_meet_aa_against_halo(self):
        import re
        src = open(os.path.join(ROOT, "examples", "maps-glass", "map.js"), encoding="utf-8").read()
        for mode in ("light", "dark"):
            block = re.search(mode + r": \{(.*?)\}", src, re.S).group(1)
            pal = dict(re.findall(r"(\w+): '([^']+)'", block))
            halo = contrast.composite(contrast.parse(pal["halo"]), contrast.parse(pal["land"]))
            halo_hex = "#%02X%02X%02X" % tuple(round(v) for v in halo)
            for key in ("label", "district", "parkLabel", "waterLabel", "poiCafe", "poiFood", "poiTransit", "poiMuseum"):
                r = contrast.ratio(pal[key], halo_hex)
                self.assertGreaterEqual(r, 4.5, f"{mode}.{key} {pal[key]} on halo {halo_hex}: {r:.2f}")
            for key in ("poiCafe", "poiFood", "poiTransit", "poiMuseum"):  # pin fill vs land: non-text 3:1
                self.assertGreaterEqual(contrast.ratio(pal[key], pal["land"]), 3.0, f"{mode}.{key} pin vs land")


class SkillTests(unittest.TestCase):
    def test_skill_validates(self):
        self.assertEqual(validate_skill.check(ROOT), [])

    def test_review_guides_use_canonical_requirements(self):
        read = lambda name: Path(ROOT, name).read_text()
        for name in ("SKILL.md", "AGENTS.md", "references/layout.md"):
            self.assertIn("visual-review.md#1-capture-evidence", read(name), name)
            self.assertIn("minimalism.md#budgets-per-screen-nexus-preset", read(name), name)
        review = read("references/visual-review.md")
        self.assertIn("minimalism.md#budgets-per-screen-nexus-preset", review)
        for name in ("SKILL.md", "AGENTS.md", "references/layout.md", "references/visual-review.md"):
            self.assertNotRegex(read(name), r"≤ *9 sizes|primary action per screen region")
        self.assertIn("≤ 4", read("references/minimalism.md"))

    def test_design_intelligence_and_reference_review_are_reachable(self):
        skill = Path(ROOT, "SKILL.md").read_text()
        workflow, router = skill.split("## Router", 1)
        self.assertLess(workflow.index("references/design-intelligence.md"), workflow.index("Choose tokens"))
        self.assertIn("visual-review.md#apple-reference-review", workflow)
        self.assertIn("references/apple-reference-system.md", router)

        design = Path(ROOT, "references/design-intelligence.md").read_text()
        review = Path(ROOT, "references/visual-review.md").read_text()
        self.assertIn("(apple-reference-system.md)", design)
        self.assertIn("(apple-reference-system.md)", review)
        self.assertIn("(visual-review.md#apple-reference-review)", design)
        index = Path(ROOT, "references/apple-reference-system.md").read_text()
        sections = re.findall(r"\]\((apple-reference-[a-z]+\.md)\)", index)
        self.assertEqual(len(sections), 3)
        ids = []
        for section in sections:
            body = Path(ROOT, "references", section).read_text()
            rows = [line for line in body.splitlines() if re.match(r"^\| [CFI]\d+ ·", line)]
            self.assertTrue(rows, section)
            for row in rows:
                self.assertEqual(row.count("|"), 5, row)
                self.assertIn("](https://", row)
                ids.append(re.match(r"^\| ([CFI]\d+)", row)[1])
        self.assertEqual(len(ids), len(set(ids)))
        scenarios = Path(ROOT, "references/design-scenarios.md").read_text()
        self.assertEqual(len(re.findall(r"^### [1-4]\.", scenarios, re.M)), 4)

    def test_node_requirement_matches_locked_playwright_and_docs(self):
        package = json.loads(Path(ROOT, "package.json").read_text())
        locked = json.loads(Path(ROOT, "package-lock.json").read_text())["packages"]
        minimum = package["engines"]["node"]
        for name in ("", "node_modules/playwright", "node_modules/playwright-core"):
            self.assertEqual(locked[name]["engines"]["node"], minimum)
        for name in ("SKILL.md", "README.md", "../README.md"):
            self.assertIn(f"Node.js {minimum.removeprefix('>=')}+", Path(ROOT, name).read_text())

    def test_validator_rejects_bad_name(self):
        d = tempfile.mkdtemp()
        sk = os.path.join(d, "Bad_Name")
        os.makedirs(sk)
        open(os.path.join(sk, "SKILL.md"), "w").write("---\nname: Bad_Name\ndescription: x\n---\nbody\n")
        errs = validate_skill.check(sk)
        self.assertTrue(any("invalid name" in e for e in errs))
        shutil.rmtree(d)


if __name__ == "__main__":
    unittest.main()
