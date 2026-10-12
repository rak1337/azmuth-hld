#!/usr/bin/env python3
"""Check workspace paths, reference graph structure and local Markdown links."""
import json
import re
import sys
import tomllib
from pathlib import Path
from urllib.parse import unquote

ROOT = Path(__file__).resolve().parents[1]
errors = []


def require(condition, message):
    if not condition:
        errors.append(message)


manifest = tomllib.loads((ROOT / "Cargo.toml").read_text())
for member in manifest["workspace"]["members"]:
    require((ROOT / member / "Cargo.toml").is_file(), f"Missing Rust member: {member}")
for name, dependency in manifest["workspace"]["dependencies"].items():
    if isinstance(dependency, dict) and "path" in dependency:
        require((ROOT / dependency["path"] / "Cargo.toml").is_file(),
                f"Missing Rust path dependency: {name}")
for directory in ("frontend", "frontend/ui", "shared/contracts"):
    require((ROOT / directory / "package.json").is_file(), f"Missing JS workspace: {directory}")

for name in ("README.md", "AGENTS.md", "LICENSE", "pnpm-lock.yaml",
             "frontend/tests/playwright.config.ts", "frontend/tests/playwright.performance.config.ts",
             "frontend/tests/playwright.benchmark.config.ts"):
    require((ROOT / name).is_file(), f"Missing workspace file: {name}")
require(not list(ROOT.glob("*.ts")), "TypeScript tooling belongs under its owning directory")

examples = sorted((ROOT / "shared/examples").glob("*.json"))
require(len(examples) == 6, "Expected the six reference architecture documents")
for path in examples:
    try:
        graph = json.loads(path.read_text())
        require(graph["schema_version"] in {"0.2.0", "0.3.0"}, f"Wrong graph version: {path.name}")
        node_ids = [node["id"] for node in graph["nodes"]]
        edge_ids = [edge["id"] for edge in graph["edges"]]
        require(len(node_ids) == len(set(node_ids)), f"Duplicate node IDs: {path.name}")
        require(len(edge_ids) == len(set(edge_ids)), f"Duplicate edge IDs: {path.name}")
        for edge in graph["edges"]:
            require(edge["source"] in node_ids and edge["target"] in node_ids,
                    f"Dangling edge {edge['id']}: {path.name}")
    except (ValueError, KeyError, TypeError) as error:
        errors.append(f"Invalid example {path.name}: {error}")

skills = sorted(path for path in (ROOT / "tools/skills").iterdir() if path.is_dir())
require({path.name for path in skills} == {"frontend-design", "web-design-guidelines"},
        "Keep the two selected skills in one canonical directory")
for skill in skills:
    entry = skill / "SKILL.md"
    require(entry.is_file(), f"Missing skill entry: {skill.name}")
    if entry.is_file():
        require(entry.read_text().startswith("---\n"), f"Missing skill metadata: {skill.name}")

# Source-control documentation only; dependency/cache trees are intentionally excluded.
markdown = [ROOT / "README.md", ROOT / "AGENTS.md", *[s / "SKILL.md" for s in skills]]
for path in markdown:
    if not path.is_file():
        continue
    text = re.sub(r"```.*?```", "", path.read_text(), flags=re.S)
    for target in re.findall(r"\]\(([^)]+)\)", text):
        if "://" in target or target.startswith(("#", "mailto:")):
            continue
        target = unquote(target.split("#")[0].strip("<>"))
        require((path.parent / target).exists(), f"Broken link in {path.relative_to(ROOT)}: {target}")

if errors:
    print("Repository checks failed:\n- " + "\n- ".join(errors))
    sys.exit(1)
print("Repository checks passed: workspace paths, six reference graphs, skills and local links.")
print("Graph semantics and generated contract drift are checked by Rust and contracts:check.")
