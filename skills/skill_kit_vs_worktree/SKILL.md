---
name: skill_kit_vs_worktree
description: Use the canonical VPS kit. Do not create duplicate worktrees unless Braden explicitly approves one for isolation.
---
# Kit Working Directory Discipline

**Hard rule:** The canonical CHCP kit is /opt/chcp-team-agent-kit. Do not assume duplicate worktrees exist.

## Canonical kit
- Path: `/opt/chcp-team-agent-kit`
- Branch: `polish/fleet-fixes-2026-05-01` (current production branch)
- Used by: running Meridian/CHCP services and planning docs.
- Work carefully: verify before and after writes, avoid broad refactors, and do not stomp unrelated dirty changes.

## Temporary worktrees
- There are no standing MC worktrees by default.
- Create `/opt/chcp-team-agent-kit-worktrees/<name>` only when Braden explicitly approves isolation for a specific workstream.
- A temporary worktree must have a clear owner, branch, purpose, and cleanup path.
- Remove it when the work lands or is abandoned; do not leave duplicate planning trees lying around.

## How to apply
- Before editing, run `git status --short` in the canonical kit and identify unrelated dirty changes.
- Keep changes tightly scoped and verify with behavior probes.
- If a task truly needs isolation, ask for approval and document the worktree in MC before creating it.

## When in doubt
- Prefer one canonical source of truth over duplicate trees.
- If isolation and source-of-truth discipline conflict, ask Braden before writing.
