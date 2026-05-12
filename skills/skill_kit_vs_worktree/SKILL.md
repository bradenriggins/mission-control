---
name: skill_kit_vs_worktree
description: >
  Live kit (/opt/chcp-team-agent-kit) is hotfixes only. Non-urgent work goes in /opt/chcp-team-agent-kit-worktrees/<branch>/.
---

# Kit vs Worktree: Where to Work

**Hard rule:** Default to a worktree. The live kit is for hotfixes only.

## Live kit
- Path: `/opt/chcp-team-agent-kit`
- Branch: `polish/fleet-fixes-2026-05-01` (current production branch)
- Used by: all running sidecars (chcp-team-agent-chat@*, etc.)
- **Touch only for hotfixes.** Any change here affects the live team immediately.

## Worktrees
- Path: `/opt/chcp-team-agent-kit-worktrees/<name>`
- Each is an isolated checkout on its own branch.
- Existing MC worktrees:
  - `mc-reliability` (branch `mc/reliability`) — Goal 1: Reliability work
  - `mc-monitor` (branch `mc/monitor`) — Goal 3: Monitor Omniscience work
- Create a new one with `git worktree add` when a workstream needs isolation.

## How to apply
- Branch off `polish/fleet-fixes-2026-05-01` for new work.
- cd into the worktree before any edit.
- Test in the worktree, then merge to the live branch when ready (humans approve).
- Don't run two concurrent sessions in the same worktree — they'll race.

## When in doubt
- "Is this urgent enough to risk affecting the live team right now?" If no → worktree.