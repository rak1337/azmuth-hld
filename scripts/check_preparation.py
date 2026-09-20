#!/usr/bin/env python3
"""Check preparation integrity only; not an application test or review attestation."""
import json
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
errors = []

def require(condition, message):
    if not condition:
        errors.append(message)

state = json.loads((ROOT / "PROJECT_STATE.yaml").read_text())
require(state["schema_version"] == 1, "Unsupported project-state schema")
require(state["authorization"]["application_implementation"] == "PAUSED",
        "Preparation-only check must be replaced in the reviewed bootstrap when work resumes")
require(state["metrics"]["application_tasks_done"] == 0, "Preparation must not claim implemented tasks")
for link in [state["project"]["milestone_file"], state["reviews"]["preparation"]]:
    require((ROOT / link).is_file(), f"Missing state reference: {link}")
assignments = json.loads((ROOT / "coordination/ASSIGNMENTS.json").read_text())
require(assignments["assignments"] == [], "Unexpected active application assignments during preparation")
for base in ["apps", "crates", "packages"]:
    for path in (ROOT / base).rglob("*"):
        require(not path.is_file() or path.name == "README.md", f"Unexpected application artifact: {path.relative_to(ROOT)}")
for name in ["Cargo.toml", "package.json"]:
    require(not (ROOT / name).exists(), f"Unexpected application manifest: {name}")
for path in ROOT.rglob("*.md"):
    if ".git" in path.parts:
        continue
    text = path.read_text()
    # Local Markdown links only; remote sources and blueprint code examples are not fetched.
    text = re.sub(r"```.*?```", "", text, flags=re.S)
    for target in re.findall(r"\]\(([^)]+)\)", text):
        if "://" in target or target.startswith(("#", "mailto:")):
            continue
        target = target.split("#")[0]
        require((path.parent / target).exists(), f"Broken link in {path.relative_to(ROOT)}: {target}")
for folder in sorted((ROOT / "skills").iterdir()):
    if not folder.is_dir():
        continue
    text = (folder / "SKILL.md").read_text()
    require(text.startswith("---\n"), f"Missing skill frontmatter: {folder.name}")
    require(f"name: {folder.name}\n" in text and "description: " in text,
            f"Invalid skill metadata: {folder.name}")
    for adapter in [".agents/skills", ".claude/skills"]:
        require((ROOT / adapter / folder.name).resolve() == folder.resolve(),
                f"Broken skill adapter: {adapter}/{folder.name}")
for adapter in ["CLAUDE.md", "DEEPSEEK.md", ".cursor/rules/visulog.mdc"]:
    require("AGENTS.md" in (ROOT / adapter).read_text(), f"Adapter missing canonical entry: {adapter}")
if errors:
    print("Preparation validation FAILED:\n" + "\n".join(f"- {error}" for error in errors))
    sys.exit(1)
print("Preparation validation passed: state, local links, skill adapters, and no application artifacts.")
print("Not verified: app behavior, native harness discovery, live coordination, remote CI or branch protection.")
