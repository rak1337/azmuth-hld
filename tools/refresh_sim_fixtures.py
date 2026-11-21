"""Refresh the engine constants echoed in the recorded simulate fixtures.

A recorded fixture is a real engine response, kept so the surface's parsers are tested against what
Rust sends. Its run results stay as recorded, but the envelope also echoes two compiled constants
(`not_modelled`, from NOT_MODELLED, and `bounds`). `not_modelled` goes stale whenever the engine's
list changes. This rewrites only that field, from the committed schema export, and leaves every other
byte alone, keeping each file's own escaping and trailing whitespace. `--check` fails instead of writing, for CI.

    cargo run -q -p azmuth-hld-simulation --example export_trace_schema
    python3 tools/refresh_sim_fixtures.py [--check]
"""

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
FIXTURES = ROOT / "frontend/src/sim/fixtures"
NOT_MODELLED = json.loads((ROOT / "shared/contracts/schema/simulation-not-modelled.json").read_text())


# The recorded forms in use: compact or two-space indented, with or without non-ASCII escaped.
FORMS = [
    {"ensure_ascii": ascii_only, **layout}
    for layout in ({"separators": (",", ":")}, {"indent": 2})
    for ascii_only in (False, True)
]


def encode(value, form, ending):
    return json.dumps(value, **form) + ending


def main():
    check = "--check" in sys.argv[1:]
    stale = []
    for path in sorted(FIXTURES.glob("*.json")):
        text = path.read_text()
        fixture = json.loads(text)
        ending = text[len(text.rstrip()):]
        forms = [form for form in FORMS if encode(fixture, form, ending) == text]
        if not forms:
            sys.exit(f"{path.name} is not in a recorded form this script can rewrite byte for byte; refusing to rewrite it")
        if "not_modelled" not in fixture or fixture["not_modelled"] == NOT_MODELLED:
            continue
        stale.append(path.name)
        if not check:
            fixture["not_modelled"] = NOT_MODELLED
            path.write_text(encode(fixture, forms[0], ending))
    if check and stale:
        sys.exit(f"{len(stale)} fixtures echo an old not_modelled list; run tools/refresh_sim_fixtures.py")
    print(f"{'stale' if check else 'refreshed'}: {len(stale)}")


if __name__ == "__main__":
    main()
