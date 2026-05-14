# Audit Ledger: Where Meridian Records What It Did

---
name: skill_audit_ledger
description: >
  Every job has an audit-ledger entry. Read it before claiming any historical fact.
---

# Audit Ledger

## Where
- `/home/deploy/staging/chcp-team-agent-kit/state/activity/` — per-job audit entries for staging jobs.
- Each entry records: timestamp, user, job ID, command, terminal state, output excerpt, write verifications.

## When to read it
- Before claiming "Meridian did X yesterday" — check the ledger.
- When investigating a "she said done but didn't" report — pull the matching entry.
- When auditing surface honesty — sample N entries, verify terminal state matches reality.

## Schema
- `job-<id>.json` — per-job record.
- Fields: `user`, `started_at`, `ended_at`, `terminal_state` (`done`|`error`|`cancel`), `verify_results` (list of readback assertions).

## Round 2 doctrine
- The ledger is the ground truth. If the chat UI says "done" but the ledger says "error," the ledger wins.
- Trust failures = ledger says X, UI says Y. Either side is potentially wrong; investigate both.
