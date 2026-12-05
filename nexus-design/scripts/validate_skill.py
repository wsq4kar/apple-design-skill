#!/usr/bin/env python3
"""Validate the nexus-design skill (or any Agent Skill directory).

Checks (Agent Skills spec, https://agentskills.io/specification):
  * SKILL.md exists, YAML frontmatter delimited by ---, only allowed top-level keys
  * name: 1-64 chars, ^[a-z0-9]+(-[a-z0-9]+)*$, equals the directory name
  * description: 1-1024 chars; compatibility <= 500 chars; metadata is a string map
  * SKILL.md body < 500 lines (spec recommendation)
Skill-specific checks:
  * every relative markdown link and every backticked repo path in *.md resolves
  * JSON files parse; generated files are fresh (tokens/nexus.css, shaders.generated.js)
  * required directories exist

  python3 scripts/validate_skill.py [SKILL_DIR]
Exit 0 when valid, 1 otherwise. Standard library only (a tiny YAML subset parser is included).
"""
from __future__ import annotations

import json
import os
import re
import subprocess
import sys

ALLOWED = {"name", "description", "license", "compatibility", "metadata", "allowed-tools"}
NAME_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
PATH_PREFIXES = ("references/", "platforms/", "scripts/", "tokens/", "shaders/", "components/", "examples/",
                 "research/", "assets/", "tests/")
REQUIRED_DIRS = ["references", "platforms", "tokens", "shaders", "components", "examples", "scripts", "tests", "research"]


def parse_frontmatter(text: str):
    if not text.startswith("---\n"):
        raise ValueError("SKILL.md must start with '---' frontmatter")
    end = text.find("\n---", 4)
    if end < 0:
        raise ValueError("frontmatter not closed with '---'")
    block = text[4:end]
    data: dict = {}
    current = None
    for raw in block.splitlines():
        if not raw.strip() or raw.lstrip().startswith("#"):
            continue
        if raw.startswith((" ", "\t")):
            if current is None or not isinstance(data.get(current), dict):
                raise ValueError(f"unexpected indentation: {raw!r}")
            k, _, v = raw.strip().partition(":")
            data[current][k.strip()] = v.strip().strip('"').strip("'")
            continue
        k, sep, v = raw.partition(":")
        if not sep:
            raise ValueError(f"bad frontmatter line: {raw!r}")
        k, v = k.strip(), v.strip()
        if v == "":
            data[k] = {}
            current = k
        else:
            data[k] = v.strip('"').strip("'") if (v[:1] in "\"'") else v
            current = k
    return data, text[end + 4:]


def check(skill_dir: str) -> list[str]:
    errs: list[str] = []
    skill_dir = os.path.abspath(skill_dir)
    path = os.path.join(skill_dir, "SKILL.md")
    if not os.path.exists(path):
        return ["SKILL.md missing"]
    text = open(path, encoding="utf-8").read()
    try:
        fm, body = parse_frontmatter(text)
    except ValueError as e:
        return [str(e)]
    extra = set(fm) - ALLOWED
    if extra:
        errs.append(f"unknown frontmatter keys: {sorted(extra)}")
    name = fm.get("name", "")
    if not isinstance(name, str) or not (1 <= len(name) <= 64) or not NAME_RE.match(name):
        errs.append(f"invalid name {name!r}")
    if name != os.path.basename(skill_dir):
        errs.append(f"name {name!r} must match directory {os.path.basename(skill_dir)!r}")
    desc = fm.get("description", "")
    if not isinstance(desc, str) or not (1 <= len(desc) <= 1024):
        errs.append(f"description must be 1-1024 chars (got {len(desc) if isinstance(desc, str) else 'non-string'})")
    comp = fm.get("compatibility")
    if comp is not None and (not isinstance(comp, str) or not (1 <= len(comp) <= 500)):
        errs.append("compatibility must be 1-500 chars")
    meta = fm.get("metadata")
    if meta is not None and not (isinstance(meta, dict) and all(isinstance(v, str) for v in meta.values())):
        errs.append("metadata must be a map of strings")
    if len(text.splitlines()) >= 500:
        errs.append(f"SKILL.md has {len(text.splitlines())} lines (keep < 500)")

    for d in REQUIRED_DIRS:
        if not os.path.isdir(os.path.join(skill_dir, d)):
            errs.append(f"missing directory {d}/")

    # links and backticked paths in markdown
    for root, dirs, files in os.walk(skill_dir):
        dirs[:] = [x for x in dirs if x not in {"node_modules", ".git", "nexus-audit"}]
        for f in files:
            if not f.endswith(".md"):
                continue
            fp = os.path.join(root, f)
            content = open(fp, encoding="utf-8").read()
            rel_dir = os.path.dirname(fp)
            for m in re.finditer(r"\]\(([^)\s#]+)(#[^)]*)?\)", content):
                target = m.group(1)
                if re.match(r"^[a-z]+:", target):
                    continue
                if not os.path.exists(os.path.normpath(os.path.join(rel_dir, target))):
                    errs.append(f"{os.path.relpath(fp, skill_dir)}: broken link {target}")
            for m in re.finditer(r"`([^`\s]+)`", content):
                p = m.group(1).rstrip(".,;:")
                if not p.startswith(PATH_PREFIXES) or any(ch in p for ch in "<>*{}|"):
                    continue
                cand = p.split(" ")[0].split("→")[0]
                cand = re.sub(r":\d+$", "", cand.split("::")[0])
                if not os.path.exists(os.path.join(skill_dir, cand)):
                    errs.append(f"{os.path.relpath(fp, skill_dir)}: referenced path not found: {cand}")

    for root, dirs, files in os.walk(os.path.join(skill_dir, "tokens")):
        for f in files:
            if f.endswith(".json"):
                try:
                    json.load(open(os.path.join(root, f), encoding="utf-8"))
                except json.JSONDecodeError as e:
                    errs.append(f"tokens/{f}: invalid JSON ({e})")

    for script in ("build_tokens.py", "embed_shaders.py"):
        sp = os.path.join(skill_dir, "scripts", script)
        if os.path.exists(sp):
            r = subprocess.run([sys.executable, sp, "--check"], capture_output=True, text=True)
            if r.returncode != 0:
                errs.append(f"{script} --check: {r.stderr.strip() or r.stdout.strip()}")
    return errs


def main(argv=None):
    argv = argv if argv is not None else sys.argv[1:]
    d = argv[0] if argv else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
    errs = check(d)
    if errs:
        print("INVALID:")
        for e in errs:
            print("  - " + e)
        return 1
    print(f"valid skill: {os.path.basename(os.path.abspath(d))}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
