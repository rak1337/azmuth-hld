#!/usr/bin/env python3
"""Repository integrity check: state references, links, skill adapters and document structure.

This replaced the preparation-only guard when BOOT-001 resumed implementation; see
docs/10-project/tasks/BOOT-001.md. It is not an application test and not a review attestation, and it
cannot prove harness obedience. The documentation-structure rules it enforces are stated
in docs/README.md.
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
for field in ["handoff", "pending_work"]:
    reference = state.get(field)
    require(isinstance(reference, str) and (ROOT / reference).is_file(),
            f"Missing state reference {field}: {reference}")
current_task = state.get("current_task")
require(isinstance(current_task, str) and (ROOT / "docs" / "10-project" / "tasks" / f"{current_task}.md").is_file(),
        f"Missing current task packet: {current_task}")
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
    if SKIP_PARTS.intersection(path.relative_to(ROOT).parts):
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
for adapter in [".agents/skills", ".claude/skills"]:
    for link in (ROOT / adapter).iterdir():
        require(link.name in {folder.name for folder in (ROOT / "skills").iterdir() if folder.is_dir()},
                f"Stale skill adapter: {adapter}/{link.name}")

for adapter in ["CLAUDE.md"]:
    require("AGENTS.md" in (ROOT / adapter).read_text(), f"Adapter missing canonical entry: {adapter}")


# --- documentation structure (rules stated in docs/README.md) ---
DOCS = ROOT / "docs"
STATUS_RE = re.compile(r"^(?:\*\*Status:\*\*|Status:)", re.M)
LONG_DOCS_OK = {"docs/00-product/BLUEPRINT.md", "docs/reference/ORIGINAL_BRIEF.md"}
MAX_DOC_LINES = 1200

doc_paths = sorted(DOCS.rglob("*.md"))
index_text = {path: path.read_text() for path in doc_paths if path.name == "README.md"}

for path in doc_paths:
    rel = path.relative_to(ROOT)
    text = path.read_text()
    require(bool(STATUS_RE.search("\n".join(text.split("\n")[:20]))),
            f"Missing status header in {rel} (see docs/README.md structure rules)")
    line_count = len(text.split("\n"))
    require(line_count <= MAX_DOC_LINES or str(rel) in LONG_DOCS_OK,
            f"Document over {MAX_DOC_LINES} lines needs justification: {rel} ({line_count})")
    if path.name == "README.md":
        continue
    candidates = [DOCS / "README.md", path.parent / "README.md", path.parent.parent / "README.md"]
    if not any(idx.is_file() and path.name in index_text.get(idx, "") for idx in candidates):
        errors.append(f"Unindexed document: {rel} (add it to docs/README.md or a directory README.md)")

adr_on_disk = {path.name.split("-")[1] for path in (DOCS / "10-project" / "decisions").glob("ADR-*.md")}
adr_in_state = {entry.split("-")[1] for entry in state.get("decisions", [])}
require(adr_on_disk == adr_in_state,
        f"ADR files and PROJECT_STATE decisions disagree: files only {sorted(adr_on_disk - adr_in_state)}, "
        f"state only {sorted(adr_in_state - adr_on_disk)}")

backlog = (DOCS / "10-project" / "BACKLOG.md").read_text()
for packet in sorted((DOCS / "10-project" / "tasks").glob("*.md")):
    if packet.name != "README.md":
        require(packet.stem in backlog, f"Task packet not listed in BACKLOG.md: {packet.name}")

for folder in sorted((ROOT / "skills").iterdir()):
    if folder.is_dir():
        require(folder.name in (ROOT / "skills" / "INDEX.md").read_text(),
                f"Skill not listed in skills/INDEX.md: {folder.name}")

if errors:
    print("Repository integrity FAILED:\n" + "\n".join(f"- {error}" for error in errors))
    sys.exit(1)
print("Repository integrity passed: state references, links, skill adapters, assignments and doc structure.")
print("Not a substitute for application checks or Codex review.")
