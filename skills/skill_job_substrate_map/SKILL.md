---
name: skill_job_substrate_map
description: >
  Where Meridian jobs live (operator_jobs, conversation jobs, monitor jobs, etc.). Update this map when adding a substrate.
---

# Job Substrate Map

**Canonical ref:** `/opt/chcp-team-agent-kit/docs/planning/reference/ops/JOB-SUBSTRATE-MAP.md`

## Current substrates
- `operator_jobs` + `operator_job_events` (platform.db) — durable operator jobs with claim/heartbeat/cancel/terminal-mirror.
- Conversation jobs — live in chat-server.js process memory + state/jobs/ files (legacy, being moved into platform.db).
- Monitor-Omniscience incidents — state/monitor-omniscience/incidents/ JSONL.
- Audit ledger — state/activity/<date>.jsonl — events for job <id>.json (per-job records).
- Batch supervisor — separate systemd unit (chcp-team-agent-batch-supervisor).

## Guardrails
- `scripts/operations/job_substrate_inventory.py --check` runs as part of `make ops-guardrails`.
- Adding a new substrate requires updating BOTH the map doc AND the inventory allowlist.

## Lessons learned
- Reaping orphaned jobs after sidecar restart: see `reapOrphanedJobs()` in chat-server.js.
- Transitional direct operator starts now persist explicit `chat-direct:<pid>:<user>` claimant rows (no anonymous running rows).