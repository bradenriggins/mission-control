---
name: skill_meridianctl
description: >
  Deploy manifests, drain semantics, health surface. Known regression: meridianctl deploy --drain has shell bugs that bypass enforcement.
---

# meridianctl Deploy + Health

**Canonical ref:** `/opt/chcp-team-agent-kit/docs/planning/reference/ops/DEPLOY-MANIFEST-AND-HEALTH.md`

## Deploy manifest (Plan 15 work)
`meridianctl deploy --plan --json` now emits:
- Release ID
- Git SHA
- Unit hashes
- Migration version
- Pre/postflight commands

## Health surface
`scripts/operations/health_surface_inventory.py` documents health ownership. Now reports Canvas + MindTap LMS socket state.

## Known regression (Productivity Batch 3)
`meridianctl deploy --drain` has shell bugs that can:
- Bypass drain enforcement
- Report success despite local errors

## Drain semantics (when fixed)
- Active sidecars finish current jobs before being killed.
- New jobs queue until drain completes.
- Drain reports per-unit status (drained/timeout/error).

## Guardrail
`make ops-guardrails` runs the inventories. Included in `make check`.