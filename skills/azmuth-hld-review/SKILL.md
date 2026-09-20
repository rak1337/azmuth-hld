---
name: azmuth-hld-review
description: Perform Azmuth HLD pre-code or post-code review, and respond to recorded findings.
---

# azmuth-hld-review

Review inspects the artifact, not the summary. This skill absorbed the former
`azmuth-hld-review-response` skill.

## Read first

- `docs/09-engineering/REVIEW_POLICY.md`
- The task packet, the plan it names, prior reviews and the governing ADRs
- The actual base and candidate diff, and the recorded evidence

## Do

- Verify evidence rather than trusting the implementer's account of it.
- Check the plan against what was built: missing acceptance, contract drift, untested behaviour,
  unhandled failure paths, and privacy or resource risks.
- Report findings with stable IDs, severity, `path:line` references and the validation that would settle
  each one.
- Use `docs/10-project/templates/REVIEW.md` and give an explicit verdict.
- When responding to findings: record fixed, disputed or deferred for every ID with supporting evidence;
  fix within approved scope; commit the corrected candidate; rerun the impacted checks; request re-review.
- Preserve unresolved findings in the handoff.

## Do not

- Do not impersonate a Codex attestation. Only a Codex reviewer may issue the required one; other models
  may prepare supplementary findings.
- Do not rewrite or dismiss a reviewer's verdict.
- Do not treat a code change as covered by an earlier approval; a change invalidates an approval bound to
  the previous revision.
- Do not approve coverage you did not inspect.

## Done means

A verdict is recorded against an exact SHA, every finding has a disposition, and the next reader can tell
what remains open without asking.
