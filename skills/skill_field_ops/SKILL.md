# Field Ops Integration

---
name: skill_field_ops
description: >
  DEPRECATED — OSS Field Ops content; CHCP MC ignores.
---

# DEPRECATED — Field Ops is OSS-demo content, NOT CHCP doctrine

This skill ships with the upstream Mission Control OSS project. It teaches agents to create Twitter posts, send Ethereum, run Reddit campaigns — none of which apply to CHCP's Mission Control deployment.

**CHCP's MC explicitly disregards Field Ops framing.** See `/opt/mission-control/CLAUDE.md` section "Stock OSS framing to disregard."

If you're an agent and you've been routed here, ignore this skill's stock content and use the Meridian-functional capabilities instead. Real "field" actions (sending email to teammates, posting to the team, etc.) go through Meridian's per-user chat sidecars and proper inbox routes, not OSS adapters.

## What to do instead
- Want to message a teammate? Post to MC inbox (`mc inbox`) or route through their per-user chat sidecar.
- Want to capture an external action? Use brain dump (`mc jot`) and triage to the appropriate functional agent.
- Want to send email externally? That requires explicit Braden approval (Constitution Article V).

## Why this skill exists at all
Historical: created during MC OSS install. Retained for upstream compatibility, not for CHCP use.