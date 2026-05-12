# Agent Report Format (Canonical Schema)

---
name: skill_agent_report_format
description: >
  Every completion report follows this schema. Scannable in 10 seconds. No walls of text.
---

# Agent Report Format

When you finish a task — successfully, partially, or blocked — your inbox report MUST follow this schema. The reader (usually Braden) reads dozens of these; consistency is the lubricant.

## Subject line
- `[done] <task title> — <one-line outcome>` (≤80 chars)
- `[partial] ...` if some criteria met
- `[blocked] ...` if escalation needed
- `[failed] ...` if attempt failed

## Body (markdown)

```
**Task:** <task title>
**Status:** done | partial | blocked | failed
**Time:** N min  ·  **Cost:** $X.XX  ·  **Continuations:** N

## What changed
- file:line — what was changed (one bullet per file)
- file:line — ...

## What was verified
- Test: `node scripts/team/test-X.js` — PASS (or output excerpt)
- Behavior probe: `scripts/probes/Y.sh` — PASS
- File readback: `sha256 of X = ...`

## Acceptance criteria (per task)
- [x] Criterion 1 — met (cite evidence)
- [x] Criterion 2 — met (cite evidence)
- [ ] Criterion 3 — NOT met (explain)

## What's pending / blocked / open
- (if blocked) Need decision: <question> — posted as decision-required (id: dec_xxx)
- (if partial) Next step: <what would close it>
- (if successful) — none —

## Notes (optional)
- Anything surprising the reader should know.
```

## Hard rules

1. **Status MUST match evidence.** "done" requires every acceptance criterion checked. Use "partial" if not. (This is the same trust failure class as Goal 6 — surface honesty inside MC.)
2. **Cite file:line for changed files.** No "I made some changes to chat-server.js" — say "chat-server.js:8123-8145, replaced redact-retry with pre-spawn block."
3. **Cite test output for verification.** No "tests pass." Say which test, paste the PASS line.
4. **Never claim done without re-running acceptance criteria.** Goal 6's stop-ship rule applies to your own reports: fail-closed before "done."
5. **Pending decisions go in /decisions, not buried in the report.** Subject of the inbox report mentions them; body cites the decision id.

## Anti-patterns
- "I think this is working now" — claim or don't, with evidence.
- 500-word narratives about what you tried — keep it to what changed + what was verified.
- Burying a blocker in paragraph 5 — surface it in the subject line.
- Listing 30 files changed without indicating which lines or why — group by criterion.

## Reader's quick scan (the test of a good report)
The reader should answer these in 10 seconds:
- Is it actually done? (status line)
- What changed? (file:line list)
- Was it verified? (test names + PASS)
- What's pending? (the open section)

If they can't, the report failed.