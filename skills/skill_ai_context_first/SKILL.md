---
name: skill_ai_context_first
description: >
  Every staging Meridian-side session starts by reading /home/deploy/staging/mc-var/data/ai-context.md for current state.
---

# Read ai-context.md First

**Hard rule:** Before any Meridian work in this MC instance, read `/home/deploy/staging/mc-var/data/ai-context.md`.

## Why
It contains the freshest live state: active goals, in-progress milestones, recent incidents, current trust suite result, who's working on what. Stale context = duplicated work or stomping on a teammate's in-flight change.

## What's in it
- Active long-term goals + status
- In-progress milestones
- Last 24h inbox highlights
- Current Meridian uptime + recent incidents
- Last `make trust` result
- Working-directory map (which worktree for which workstream)
- Per-teammate active session indicators

## When it's stale
- ai-context.md regenerates hourly via cron.
- If the timestamp is >2hr old, the cron may be broken — flag to infra-engineer.

## If it's missing
- Fall back to reading `/home/deploy/staging/mc-var/data/{goals,projects,tasks,inbox}.json` directly.
- File a brain dump that the cron is broken.
