# No --max-turns on Meridian Spawns

---
name: skill_no_max_turns
description: >
  Never cap Claude Code turn count in the CHCP Team Agent Kit. Cap concurrency, never turns.
---

# No --max-turns on Meridian / Mission Control Spawns

**Hard rule:** Do NOT pass `--max-turns` to any `claude -p` invocation in the kit, in MC's autopilot daemon, or in any sidecar.

## Why
Capping turn count causes Meridian to truncate mid-work, surface false `done`, or leave partial state — the exact trust-failure class Round 2 closed. The Max subscription has no metered $ billing, so there's no cost reason to cap.

## How to apply
- If a spawn helper has a `--max-turns` flag, set it to `null` or remove it entirely. Don't just raise it.
- Cap concurrency (number of parallel sessions), not turn depth.
- If you see a session "looping forever," that's a separate bug — fix the loop, don't cap the turns.

## What CAN be capped
- Max parallel agents (3 is the current MC default).
- Per-task max continuations (5 is the current MC default).
- Wall-clock timeout (90 min in MC daemon).