#!/usr/bin/env python3
"""Repository integrity check: project-state references, local Markdown links and skill adapters.

This replaced the preparation-only guard when BOOT-001 resumed implementation; see
docs/10-project/tasks/BOOT-001.md. It is not an application test and not a review attestation, and it
cannot prove harness obedience.
"""
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
errors = []

SKIP_PARTS = {".git", ".worktrees", "node_modules", "target", "dist", "coverage", ".venv", "__pycache__"}


def require(condition, message):
    if not condition:
        errors.append(message)


state = json.loads((ROOT / "PROJECT_STATE.yaml").read_text())
require(state["schema_version"] == 1, "Unsupported project-state schema")
milestone_file = state["project"]["milestone_file"]
require((ROOT / milestone_file).is_file(), f"Missing state reference: {milestone_file}")
for name, reference in state.get("reviews", {}).items():
    if isinstance(reference, str):
        require((ROOT / reference).is_file(), f"Missing review reference {name}: {reference}")

assignments = json.loads((ROOT / "coordination" / "ASSIGNMENTS.json").read_text())
require(assignments["schema_version"] == 1, "Unsupported assignments schema")
require(isinstance(assignments.get("assignments"), list), "Assignments must be a list")
for assignment in assignments.get("assignments", []):
    for field in ["task_id", "owner", "base_sha", "branch", "worktree", "status"]:
        require(field in assignment, f"Assignment missing field: {field}")

for path in ROOT.rglob("*.md"):
    if SKIP_PARTS.intersection(path.parts):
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

for adapter in ["CLAUDE.md", "DEEPSEEK.md", ".cursor/rules/azmuth-hld.mdc"]:
    require("AGENTS.md" in (ROOT / adapter).read_text(), f"Adapter missing canonical entry: {adapter}")

if errors:
    print("Repository integrity FAILED:\n" + "\n".join(f"- {error}" for error in errors))
    sys.exit(1)
print("Repository integrity passed: state references, local links, skill adapters and assignments.")
print("Not a substitute for application checks or Codex review.")
