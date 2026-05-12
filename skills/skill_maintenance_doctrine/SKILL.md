---
name: skill_maintenance_doctrine
description: >
  Continuous monitoring of in-flight courses. Link rot, drift, term rollover, instructor-edit reconciliation. The 'built once is built forever' fallacy.
---

# Course Maintenance Doctrine

A course is never finished. It needs continuous monitoring after launch.

## What decays
1. **Links rot** — external URLs go 404, partner content moves, accreditor pages restructure.
2. **Content drifts** — industry practice changes (new exam content, new clinical guidelines, new equipment).
3. **Instructor edits accumulate** — small changes by instructors over terms create canon-drift from the master.
4. **Term resets break state** — dates, due dates, prerequisite checks, Cengage deep links sometimes lose binding.
5. **Accreditation standards shift** — see `skill_accreditation_landscape`. Standards change between course launches and re-accreditation cycles.
6. **PLO/WLO traceability degrades** — instructors add assessments without WLO mapping; coverage matrix decays.

## Monitoring cadence (proposed)
- **Daily**: link rot detection (automated probe of all URLs in active courses; report broken links to inbox).
- **Weekly**: instructor-edit drift report (diff master vs live; flag deltas).
- **Monthly**: WLO coverage re-run (gradable=true classifier; check matrix integrity).
- **Per term**: full date/state rollover audit before term start.
- **Quarterly**: industry-currency check (compare WLO content with current industry/exam standards).
- **Per accreditation event**: scoped course audit when standards change.

## What gets fixed automatically vs escalated
**Auto-fix** (safe + reversible):
- Date refreshes for known patterns (term start/end dates from canonical source).
- Link replacements where the new URL is known (302 redirects).
- Numbering corrections per the W.4/W.5 rule.

**Always escalate** (judgment required):
- Content updates from accreditation changes.
- Instructor edits that conflict with master canon (decision: keep instructor change? revert to master? branch?).
- Broken external content with no obvious replacement.
- WLO/PLO mapping changes.

## Storage
- Maintenance findings: `state/maintenance/findings/<date>-<course-id>.md`
- Per-course health: `state/maintenance/health/<course-id>.json` (last-scan, broken-link count, drift count, etc.)
- Auto-fix log: `state/maintenance/auto-fixes/<date>.jsonl` (auditable trail)

## Hard rules
1. **Verify-after-write** (Goal 6 invariant) applies to every maintenance auto-fix.
2. **Never auto-revert an instructor edit** — escalate the conflict.
3. **Encoding invariant** applies — date refreshes must not introduce mojibake (Round 2 lesson).
4. **Master canon** still under strict protection (Canvas masters; MindTap masters were already deleted — see project memory).

## Reporter format
Maintenance reports follow `skill_agent_report_format`:
- `[done|partial|blocked|failed] Course health: <course-id>`
- Body: what was checked, what was found, what was fixed, what was escalated.