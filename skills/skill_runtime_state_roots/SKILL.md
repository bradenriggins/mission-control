---
name: skill_runtime_state_roots
description: >
  state/ is split between source-controlled product memory, live application data, generated reports, backups, health probes, logs, credentials-adjacent. Know which is which.
---

# Runtime State Roots & Ownership

**Canonical refs:**
- `/opt/chcp-team-agent-kit/docs/planning/reference/ops/STATE-OWNERSHIP.md`
- `/opt/chcp-team-agent-kit/docs/planning/reference/ops/RUNTIME-STATE-ROOTS.md`

## Why this matters
`state/` mixes source-controlled product memory, live application data, generated reports, backups, health probes, logs, and credentials-adjacent files. Touching the wrong category causes leaks, lost state, or git pollution.

## Categories
- **Source-controlled (commit OK):** product memory schemas, doctrine, seed data.
- **Live app data (NEVER commit):** active job rows, sidecar runtime, session state, audit ledger.
- **Generated reports (per-user):** state/reports/<user>/ — Meridian-emitted artifacts.
- **Backups:** state/backups/ + /var/lib/mission-control/backups/.
- **Health probes:** state/demo-readiness/, state/reliability/.
- **Credentials-adjacent:** /etc/chcp-team-agent/, /etc/cloudflared/, vault — NEVER in state/.

## Guardrails
- `scripts/operations/runtime_state_inventory.py` runs as part of `make ops-guardrails`.
- `state/` is git-ignored as a runtime root; `git ls-files state` returns zero.
- New job/state substrates require updating `docs/planning/reference/ops/JOB-SUBSTRATE-MAP.md` + the inventory allowlist together.

## When in doubt
Read STATE-OWNERSHIP.md before adding a new state file or moving an existing one.