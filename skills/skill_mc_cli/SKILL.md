# mc CLI — Tools You Can Use From Bash

---
name: skill_mc_cli
description: >
  Spawned agents have Bash. Use `mc <cmd>` to read state, capture brain dumps, post reports, see pending decisions, check health.
---

# mc CLI — Tools Available From Your Bash Tool

Every agent spawned by MC has the Bash tool available. The `mc` CLI is at `/usr/local/bin/mc`. Use it.

## When to use mc commands during your work

- **Before claiming done**: `mc status` to see if other in-progress work might conflict.
- **When stuck**: `mc decisions` to see if your blocker is already pending; `mc inbox --unread` to see if someone reported related state.
- **For visibility**: `mc plan <substr>` to read the linked plan in less for your task's milestone.
- **For governance**: `mc drift` to confirm your work is on-roadmap before continuing.
- **For health context**: `mc health` to see if Meridian's underlying state is sane.

## Capture
- `mc jot "thought"` — quick brain dump while working. Use for ideas that aren't in scope of your current task. Don't expand scope; capture and continue.

## When NOT to use
- Don't use `mc decide` — only Braden answers decisions.
- Don't use `mc task <title>` to create tasks during your session unless explicitly scoped — file as brain dump instead and let triage happen.
- Don't run `mc sync` or `mc drift` to "see if anything's off" if it's not your task. governance-auditor owns those.

## Common patterns

```bash
# At task start
mc health | head -20                  # what's the state?
mc plan <milestone-substr>            # read the plan

# Mid-task, idea arrives
mc jot "while in chat-server, noticed X — might be Goal 7 work"

# Before claiming done
mc status                             # verify nothing else changed
# then run your acceptance-criterion tests
```

## What's NOT in the CLI yet
- Playing/stopping spawns (use MC UI for now)
- Updating tasks (use the API directly with vault session)
- Editing skills/goals/Constitution (sacred — see Article V)