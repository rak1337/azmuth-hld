---
name: azmuth-hld-security
description: Review Azmuth HLD data boundaries, external integrations or resource-exhaustion risks.
---

# azmuth-hld-security

Read docs/09-engineering/SECURITY.md and the owning feature gate. Identify actual data classes and trust boundaries. Check tenant scope, source/secret redaction, bounded graph/ingestion parsing and simulation budgets. External accounts, uploads and providers need task authorization; repository ingestion remains deferred. Write concrete findings against changed behavior, not a generic checklist. Test relevant denial and isolation paths before claiming controls operational.

Paths above are relative to the Azmuth HLD repository root. Read the referenced canonical files rather than copying policies into this skill.
