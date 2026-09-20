#!/usr/bin/env python3
"""Knowledge entry check: validates every entry in content/ against docs/03-knowledge/ENTRY_SCHEMA.md.

This is a content check, not an application test and not a review attestation. It reads text only: no
network, no imports outside the Python 3 standard library, no writes. It proves structure, not truth --
it cannot tell whether a cited URL is live or a sentence is accurate.

Exit code 1 means the schema is violated (a FAIL). Warnings, NOT_APPLICABLE and UNKNOWN outcomes are
reported and do not fail the run; they are the honest residue the schema cannot settle.

Usage:
    python3 scripts/check_knowledge.py [entry.md ...]
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
CONTENT = ROOT / "content"

REQUIRED_HEADER = [
    "id",
    "title",
    "category",
    "status",
    "schema_version",
    "source_verification",
    "example_topology_node",
    "summary",
]
ALLOWED_CATEGORIES = {
    # The product's node kinds (packages/contracts/src/system-graph.ts) ...
    "service",
    "worker",
    "database",
    "cache",
    "queue",
    "load_balancer",
    "external",
    # ... plus non-node categories.
    "pattern",
    "practice",
    "case_study",
}
ALLOWED_STATUS = {"DRAFT", "REVIEWED", "SUPERSEDED"}
ALLOWED_VERIFICATION = {"VERIFIED", "PARTIAL", "UNVERIFIED"}
# Node ids of the built-in example topology in docs/10-project/tasks/UI-002.md.
EXAMPLE_NODES = {"cdn", "lb", "api", "cache", "primary", "replica", "queue", "worker", "NOT_APPLICABLE"}
REQUIRED_SECTIONS = [
    "Explanation",
    "Use cases",
    "Strengths",
    "Tradeoffs",
    "Failure modes",
    "Applicability",
    "Alternatives",
    "Sources",
]
OPTIONAL_SECTIONS = ["Case studies"]
APPLICABILITY_LABELS = ["period", "scale", "constraints", "version_scope"]
SOURCE_KEYS = [
    "url",
    "title",
    "publisher",
    "publication_date",
    "accessed_date",
    "claim_linkage",
    "freshness",
]
CASE_STUDY_LABELS = ["company_subsystem", "period", "scale", "constraints", "decision", "outcome"]
ALLOWED_FRESHNESS = {"CURRENT", "AGING", "STALE", "UNKNOWN"}

ID_RE = re.compile(r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")
CLAIM_MARKER_RE = re.compile(r"\[claim:\s*([a-z0-9]+(?:-[a-z0-9]+)*)\]")
SECTION_RE = re.compile(r"^##[ \t]+(.+?)[ \t]*$")
SUBSECTION_RE = re.compile(r"^###[ \t]+(.+?)[ \t]*$")
PLACEHOLDER_RE = re.compile(r"^(tbd|todo|n/?a|none|\?+|-+)$", re.I)

MIN_SUMMARY_CHARS = 40
MIN_SECTION_CHARS = 80
MIN_SECTION_LINES = 2

failures = []
warnings = []
outcomes = []  # (entry_label, outcome, detail)


def fail(entry, message):
    failures.append(f"{entry}: {message}")


def warn(entry, message):
    warnings.append(f"{entry}: {message}")


def outcome(entry, kind, detail):
    outcomes.append((entry, kind, detail))


def rel(path):
    try:
        return str(path.relative_to(ROOT))
    except ValueError:
        return str(path)


def parse_mapping(lines, entry, context):
    """Parse `key: value` lines. Returns (mapping, duplicate_keys)."""
    mapping = {}
    duplicates = []
    for line in lines:
        if not line.strip():
            continue
        if ":" not in line:
            fail(entry, f"{context} line is not `key: value`: {line.strip()!r}")
            continue
        key, _, value = line.partition(":")
        key = key.strip()
        value = value.strip()
        if key in mapping:
            duplicates.append(key)
        mapping[key] = value
    return mapping, duplicates


def split_sections(text):
    """Return (header_lines, [(heading, body_lines, start_index)])."""
    lines = text.splitlines()
    header = []
    sections = []
    current = None
    for index, line in enumerate(lines):
        match = SECTION_RE.match(line)
        if match:
            current = (match.group(1), [], index)
            sections.append(current)
            continue
        if current is None:
            header.append(line)
        else:
            current[1].append(line)
    return header, sections


def check_source_record(entry, src_id, lines, seen_src_ids, seen_urls, body_before_sources):
    if src_id in seen_src_ids:
        fail(entry, f"duplicate source record id: {src_id}")
    seen_src_ids.add(src_id)
    record, duplicates = parse_mapping(lines, entry, f"source {src_id}")
    for key in duplicates:
        fail(entry, f"source {src_id} repeats key: {key}")
    for key in SOURCE_KEYS:
        if key not in record:
            fail(entry, f"source {src_id} missing required key: {key}")
        elif not record[key] or PLACEHOLDER_RE.match(record[key]):
            fail(entry, f"source {src_id} has empty or placeholder `{key}`")
    for key in record:
        if key not in SOURCE_KEYS:
            fail(entry, f"source {src_id} has unknown key `{key}` (schema version 1)")

    url = record.get("url", "")
    if url:
        if not re.match(r"^https?://[^\s/]+\.[^\s/]+", url):
            fail(entry, f"source {src_id} url is not an absolute http(s) URL with a dotted host: {url!r}")
        elif url in seen_urls:
            fail(entry, f"source {src_id} repeats a url already cited: {url}")
        else:
            seen_urls.add(url)

    if "title" in record and len(record["title"]) < 3:
        fail(entry, f"source {src_id} title is too short to identify the page")

    published = record.get("publication_date", "")
    if published and published != "UNKNOWN" and not DATE_RE.match(published):
        fail(entry, f"source {src_id} publication_date must be YYYY-MM-DD or UNKNOWN: {published!r}")
    if published == "UNKNOWN":
        outcome(entry, "UNKNOWN", "source record with no publication date stated by the page")

    accessed = record.get("accessed_date", "")
    if accessed and not DATE_RE.match(accessed):
        fail(entry, f"source {src_id} accessed_date must be YYYY-MM-DD: {accessed!r}")

    linkage = record.get("claim_linkage", "")
    if linkage:
        tokens = [t.strip() for t in linkage.split(",") if t.strip()]
        if not tokens:
            fail(entry, f"source {src_id} claim_linkage lists no claims")
        for token in tokens:
            if not ID_RE.match(token):
                fail(entry, f"source {src_id} claim_linkage token is not kebab-case: {token!r}")
            elif token not in CLAIM_MARKER_RE.findall(body_before_sources):
                fail(entry, f"source {src_id} links claim `{token}` but no [claim: {token}] marker exists")

    freshness = record.get("freshness", "")
    if freshness and freshness not in ALLOWED_FRESHNESS:
        fail(entry, f"source {src_id} freshness must be one of {sorted(ALLOWED_FRESHNESS)}: {freshness!r}")
    elif freshness == "STALE":
        warn(entry, f"source {src_id} is marked STALE; the entry must say so in Applicability")
    if not record.get("publisher"):
        fail(entry, f"source {src_id} has no publisher (use UNKNOWN if the page states none)")


def check_case_studies(entry, body):
    records = []
    current = None
    for line in body:
        match = SUBSECTION_RE.match(line)
        if match:
            current = (match.group(1), [])
            records.append(current)
        elif current is not None:
            current[1].append(line)
    if not records:
        fail(entry, "`## Case studies` section has no `### <slug>` record")
        return
    for name, lines in records:
        labels, _ = parse_mapping([l for l in lines if l.strip().startswith("-")], entry,
                                  f"case study {name}")
        values = {k.lstrip("- ").strip(): v for k, v in labels.items()}
        for label in CASE_STUDY_LABELS:
            if not values.get(label):
                fail(entry, f"case study {name} missing or empty `{label}`")


def check_entry(path):
    entry = rel(path)
    text = path.read_text()
    header_lines, sections = split_sections(text)

    if not text.startswith("# "):
        fail(entry, "must open with a level-1 heading `# <ID> — <Title>`")
    if not header_lines or not header_lines[0].startswith("# "):
        fail(entry, "header is missing")

    header, header_duplicates = parse_mapping(header_lines[1:], entry, "header")
    for key in header_duplicates:
        fail(entry, f"header repeats key: {key}")
    for key in REQUIRED_HEADER:
        if key not in header:
            fail(entry, f"header missing required field: {key}")
        elif not header[key] or PLACEHOLDER_RE.match(header[key]):
            fail(entry, f"header field `{key}` is empty or a placeholder")

    entry_id = header.get("id", "")
    if entry_id:
        if not ID_RE.match(entry_id):
            fail(entry, f"id is not stable kebab-case: {entry_id!r}")
        if path.parent == CONTENT or CONTENT in path.parents:
            if path.stem != entry_id:
                fail(entry, f"id `{entry_id}` does not match filename stem `{path.stem}`")

    category = header.get("category", "")
    if category and category not in ALLOWED_CATEGORIES:
        fail(entry, f"category `{category}` is not allowed: {sorted(ALLOWED_CATEGORIES)}")
    if category and CONTENT in path.parents and path.parent != CONTENT:
        if path.parent.name != category:
            fail(entry, f"directory `{path.parent.name}` does not match category `{category}`")

    status = header.get("status", "")
    if status and status not in ALLOWED_STATUS:
        fail(entry, f"status must be one of {sorted(ALLOWED_STATUS)}: {status!r}")

    if header.get("schema_version") and header["schema_version"] != "1":
        fail(entry, f"unsupported schema_version: {header['schema_version']!r}")

    verification = header.get("source_verification", "")
    if verification and verification not in ALLOWED_VERIFICATION:
        fail(entry, f"source_verification must be one of {sorted(ALLOWED_VERIFICATION)}: {verification!r}")

    node = header.get("example_topology_node", "")
    if node:
        if node not in EXAMPLE_NODES:
            fail(entry, f"example_topology_node `{node}` is not an example-topology node id")
        elif node == "NOT_APPLICABLE":
            outcome(entry, "NOT_APPLICABLE", "entry informs no node in the built-in example topology")

    summary = header.get("summary", "")
    if summary and len(summary) < MIN_SUMMARY_CHARS:
        fail(entry, f"summary is shorter than {MIN_SUMMARY_CHARS} characters")

    headings = [heading for heading, _, _ in sections]
    for heading in headings:
        if heading not in REQUIRED_SECTIONS and heading not in OPTIONAL_SECTIONS:
            fail(entry, f"unexpected section `## {heading}` (schema version 1 allows only the fixed set)")
    positions = []
    for required in REQUIRED_SECTIONS:
        if required not in headings:
            fail(entry, f"missing required section: `## {required}`")
        else:
            positions.append((required, headings.index(required)))
    if positions != sorted(positions, key=lambda pair: pair[1]):
        fail(entry, f"required sections are out of order: {[name for name, _ in positions]}")

    bodies = {heading: body for heading, body, _ in sections}

    # A `###` heading is only legal inside Sources (source records) and Case studies (case records).
    # Without this rule a mis-levelled `### Case studies` silently reads as "no case studies".
    for heading, body, _ in sections:
        if heading in ("Sources", "Case studies"):
            continue
        stray = [line.strip() for line in body if SUBSECTION_RE.match(line)]
        if stray:
            fail(entry, f"unexpected sub-heading inside `## {heading}`: {stray[0]!r}")

    sources_index = next((i for i, (h, _, _) in enumerate(sections) if h == "Sources"), None)
    if sources_index is not None:
        body_before_sources = "\n".join(
            "\n".join(body) for heading, body, _ in sections[:sources_index]
        )
    else:
        body_before_sources = "\n".join(header_lines)

    for required in REQUIRED_SECTIONS:
        body = bodies.get(required)
        if body is None:
            continue
        joined = "\n".join(body)
        non_blank = [line for line in body if line.strip()]
        content_chars = len(re.sub(r"\s", "", joined))
        if content_chars < MIN_SECTION_CHARS or len(non_blank) < MIN_SECTION_LINES:
            fail(entry, f"section `## {required}` is empty or a stub "
                        f"({content_chars} content characters, {len(non_blank)} non-empty lines)")

    applicability = "\n".join(bodies.get("Applicability", []))
    for label in APPLICABILITY_LABELS:
        match = re.search(rf"^-[ \t]*{label}:[ \t]*(.*)$", applicability, re.M)
        if not match:
            fail(entry, f"Applicability is missing the `- {label}:` line")
        elif not match.group(1).strip() or PLACEHOLDER_RE.match(match.group(1).strip()):
            fail(entry, f"Applicability `- {label}:` is empty or a placeholder")
        elif match.group(1).strip() == "UNKNOWN":
            outcome(entry, "UNKNOWN", f"Applicability `{label}` is UNKNOWN")

    if "Case studies" in bodies:
        check_case_studies(entry, bodies["Case studies"])
    else:
        outcome(entry, "NOT_APPLICABLE", "no case studies declared")

    source_body = bodies.get("Sources", [])
    records = []
    current = None
    for line in source_body:
        match = SUBSECTION_RE.match(line)
        if match:
            current = (match.group(1), [])
            records.append(current)
        elif current is not None:
            current[1].append(line)
        elif line.strip():
            fail(entry, f"text outside any `### SRC-n` record in Sources: {line.strip()!r}")
    if not records:
        fail(entry, "Sources has no `### SRC-n` record")
    seen_src_ids = set()
    seen_urls = set()
    for src_id, lines in records:
        if not re.match(r"^SRC-\d+$", src_id):
            fail(entry, f"source record heading must be `### SRC-<n>`: `### {src_id}`")
        check_source_record(entry, src_id, lines, seen_src_ids, seen_urls, body_before_sources)

    markers = set(CLAIM_MARKER_RE.findall(body_before_sources))
    linked = set()
    for src_id, lines in records:
        record, _ = parse_mapping(lines, entry, f"source {src_id}")
        for token in record.get("claim_linkage", "").split(","):
            token = token.strip()
            if token:
                linked.add(token)
    unlinked = sorted(markers - linked)
    if unlinked:
        warn(entry, f"claims with no source linkage: {', '.join(unlinked)}")

    if not failures or not any(f.startswith(entry + ":") for f in failures):
        outcome(entry, "PASS", f"{len(records)} source record(s), {len(markers)} claim marker(s)")


def main(argv):
    if argv:
        paths = [Path(arg).resolve() for arg in argv]
    else:
        paths = sorted(CONTENT.rglob("*.md")) if CONTENT.is_dir() else []
        paths = [p for p in paths if p.name != "README.md"]

    if not paths:
        print("Knowledge check FAILED:\n- no entries found under content/")
        return 1

    ids = {}
    for path in paths:
        if not path.is_file():
            failures.append(f"{rel(path)}: not a file")
            continue
        before = len(failures)
        check_entry(path)
        entry = rel(path)
        if len(failures) == before:
            print(f"PASS {entry}")
        else:
            print(f"FAIL {entry}")
        text = path.read_text()
        match = re.search(r"^id:[ \t]*(.+)$", text, re.M)
        if match:
            entry_id = match.group(1).strip()
            ids.setdefault(entry_id, []).append(entry)

    for entry_id, files in sorted(ids.items()):
        if len(files) > 1:
            failures.append(f"duplicate entry id `{entry_id}` in: {', '.join(files)}")

    for warning in warnings:
        print(f"WARNING {warning}")
    grouped = {}
    for entry, kind, detail in outcomes:
        if kind != "PASS":
            grouped[(entry, kind, detail)] = grouped.get((entry, kind, detail), 0) + 1
    for (entry, kind, detail), count in grouped.items():
        suffix = f" (x{count})" if count > 1 else ""
        print(f"{kind} {entry}: {detail}{suffix}")

    passes = sum(1 for _, kind, _ in outcomes if kind == "PASS")
    print(f"Knowledge check: {passes} entry/entries pass, {len(warnings)} warning(s), "
          f"{len(failures)} failure(s).")

    if failures:
        print("Knowledge validation FAILED:\n" + "\n".join(f"- {message}" for message in failures))
        return 1
    print("Knowledge validation passed: entry schema, sections, applicability labels, source records "
          "and claim linkage.")
    print("Not a substitute for review, and it does not fetch cited URLs.")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
