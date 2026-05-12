# No Student PII to Claude (Stop-Ship Doctrine)

---
name: skill_no_pii_to_claude
description: >
  Absolute rule: no student PII or student-identifying education-record content may reach Claude. Redact-and-retry is NOT acceptable. Fail-closed before spawn.
---

# No Student PII to Claude — Stop-Ship Doctrine

**Status:** Stop-ship rule. Do NOT enable real student-connected Claude workflows in demo, pilot, or production until docs/planning/active/compliance/03-ferpa-no-pii-to-claude-gap-closure.md is closed and the relevant tests pass.

## The non-negotiable rule
No student PII or student-identifying education-record content may reach Claude.

## "Student PII" includes
- Direct identifiers: names, emails, phone, address, usernames, profile URLs
- Indirect identifiers: SIS IDs, Canvas user IDs, Cengage/MindTap IDs, LTI claims, enrollment IDs, submission IDs
- Education records: rosters, enrollments, gradebook rows, submissions, attempts, observer links, accommodations
- File names, screenshots, OCR text, browser DOM, clipboard/download state, exported reports w/ identifiers
- Small-cohort rows, exact score vectors, unique timestamps that allow linkage
- Any "sanitized" claim unless Meridian generated + stamped the payload through a trusted local adapter

## Allowed
- Synthetic data
- Formally reviewed de-identified data
- Meridian-generated stamped safe payloads from trusted local adapters

## Still active risk areas
- Any Claude-bound helper that accepts assembled context must block before spawn unless the input is a Meridian-stamped safe payload.
- Redaction is for local storage/display containment, not permission to send student records to Claude.
- Safe Canvas and Cengage/MindTap adapters are still required before full student analytics utility is unlocked.
- New prompt sources (memory, pad, bulletins, mentions, claims, recipes, uploads, reports, monitor evidence) remain adversarial-review surfaces.

## Required behavior
Fail-closed BEFORE Claude spawn. No redact-then-spawn pattern for real student data.

## Tests of record
- `node scripts/team/test-student-privacy-boundary.js` — passes
- `node scripts/team/test-help-monitor.js` — passes (safe evidence redaction OK)
- `node scripts/team/test-job-events-runtime.js` — passes as of 2026-05-12
- `node scripts/team/test-summary-generator.js` — passes as of 2026-05-12
- `node scripts/team/test-mode-tools-no-bare-bash.js` — passes as of 2026-05-12

## Official refs
- https://studentprivacy.ed.gov/content/personally-identifiable-information-education-records
- https://studentprivacy.ed.gov/ferpa

## Planning tree
- `docs/planning/active/compliance/03-ferpa-no-pii-to-claude-gap-closure.md` (emergency active)
- `docs/planning/active/compliance/04-ferpa-adversarial-loophole-audit-2026-05-11.md`
- `docs/planning/active/compliance/05-ferpa-adversarial-audit-pass2-2026-05-11.md` (pass-2)
