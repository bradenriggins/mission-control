# Planning Tree — Canonical Plan Location

---
name: skill_planning_tree
description: >
  /home/deploy/staging/chcp-team-agent-kit/docs/planning/ is the staging planning root. Never fork plans elsewhere.
---

# Meridian Planning Tree

**Canonical staging root:** `/home/deploy/staging/chcp-team-agent-kit/docs/planning/`

This Mission Control instance plans and executes against staging. Production planning paths are comparison/reference only unless Braden explicitly asks to promote a staging result.

## Structure
- `active/` — current plans still relevant. Subfolders: compliance, platform, product, mindtap, productivity, saas, lifecycle, maintenance, accreditation.
- `needs-fix/` — implemented features with concrete failing tests/regressions.
- `implemented/` — shipped plans kept as references (do NOT re-execute).
- `reference/` — design refs, ops baselines, historical foundation docs, strategy.

## Index files (read these first)
- `ACTIVE-PLAN-INDEX.md` — current priority order, what's active vs. implemented vs. regressed.
- `IMPLEMENTATION-STATUS-2026-05-11.md` — fresh audit: which plans are implemented, partial, failing, backlog.

## Rules (from docs/planning/README.md)
1. New plans go under `docs/planning/active/<domain>/`.
2. When a plan is implemented, move it to `docs/planning/implemented/` with evidence in the index.
3. If a feature exists but has a failing regression, move it to `docs/planning/needs-fix/`.
4. Do NOT keep duplicate planning mirrors outside this staging tree (no `/home/deploy` root dumps, `Meridian/_plans`, `docs/implementation-plans`, `docs/superpowers/plans`, `projects/*/docs/plans`).
5. Operational runbooks (not plans) stay under `docs/operations/`.

## New subfolders (post-2026-05-11 absorption)
- `active/lifecycle/` — PLAN/QA/MAINTAIN phase capabilities (Goal 8)
- `active/maintenance/` — link rot, instructor drift (Goal 8 phase 4)
- `active/accreditation/` — accreditor registry, change detection (Goal 9)

## Mission Control mirror
Every active plan has a corresponding milestone in Mission Control. Milestone titles reference the plan filename. The plan doc is the source of truth; MC milestones/tasks are the actionable surface + status visibility.

When a plan moves from active → implemented in the planning tree, update the MC milestone to `status: completed`.

## Promotion note
When staging plan work is ready for production, create a promotion task rather than editing production directly. The promotion task must cite the staging plan, changed files, verification evidence, expected production impact, and rollback notes.
