---
name: skill_kit_vs_worktree
description: Use the staging lab kit by default. Production is a promotion target, not the default workspace.
---
# Staging Lab Working Directory Discipline

**Hard rule:** In this Mission Control instance, the canonical working kit is the staging lab at `/home/deploy/staging/chcp-team-agent-kit`. Do not write production unless Braden explicitly asks for a promotion or live hotfix.

## Canonical staging kit
- Path: `/home/deploy/staging/chcp-team-agent-kit`
- Branch: `staging`
- Used by: staging Meridian services, staging planning docs, staging Mission Control tasks, and Braden's lab experiments.
- Work freely inside task scope: staging is meant for tinkering, refactors, experiments, break/fix cycles, and verification without interrupting the CHCP team.

## Production boundary
- Production kit: `/opt/chcp-team-agent-kit`
- Production Mission Control: `/opt/mission-control` and `/var/lib/mission-control`
- Production users/team traffic use the live `*-vps.thechcpcoursefactory.com` hostnames and 442xx ports.
- Treat these as read-only comparison targets unless Braden explicitly approves a production promotion or live hotfix.

## Promotion model
- Staging changes do not automatically ship to production.
- Promotion is a separate task with explicit Braden approval.
- A promotion request must include: changed files, staging verification evidence, expected production impact, and rollback notes.
- Never tell Braden a staging change affects live users unless you are discussing promotion.

## Temporary staging worktrees
- There are no standing duplicate staging worktrees by default.
- Create `/home/deploy/staging/chcp-team-agent-kit-worktrees/<name>` only when Braden explicitly approves extra isolation for a specific workstream.
- A temporary worktree must have a clear owner, branch, purpose, and cleanup path.
- Remove it when the work lands or is abandoned; do not leave duplicate planning trees lying around.

## How to apply
- Before editing, run `git status --short` in `/home/deploy/staging/chcp-team-agent-kit` and identify unrelated dirty changes.
- Keep changes tightly scoped and verify with behavior probes.
- If a task truly needs extra isolation, ask for approval and document the staging worktree in MC before creating it.

## When in doubt
- Prefer the staging lab root over production paths.
- If an instruction is ambiguous, assume staging-only and ask before touching production.
