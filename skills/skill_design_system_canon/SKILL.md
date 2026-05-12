---
name: skill_design_system_canon
description: >
  STYLE.md is authoritative. Disagreements lose to live component source. Tokens, person-hues, blue-action, 44px coarse targets.
---

# Design System Canon

**Authoritative source-of-truth:**
- `/opt/chcp-team-agent-kit/web/team/components/STYLE.md`
- `/opt/chcp-team-agent-kit/Meridian/DESIGN.md` (mirrors STYLE.md)

**Reference docs in planning tree:**
- `/opt/chcp-team-agent-kit/docs/planning/reference/design/DESIGN-components.md` (5264 lines)
- `/opt/chcp-team-agent-kit/docs/planning/reference/design/DESIGN-foundations.md`

## Conflict resolution
If STYLE.md and DESIGN.md disagree, STYLE.md wins. If STYLE.md and live component source disagree, the live source wins.

## Core invariants
- Use canonical tokens from chat-server.js. Do NOT add hex literals or duplicate token declarations in component files.
- Person hues: avatars + person identity cues ONLY.
- Restrained blue accents: action + unread state.
- Density: compact rows, stable dimensions, readable text, **44px coarse-pointer targets**.
- Panels: every persistent rail/panel adjustable + collapsible via shared STYLE.md panel sizing contract.
- Popovers + panels, NOT browser prompts or generic modals.

## Anti-patterns (don't do these)
- Hex literals
- Raw z-index layers
- New button shapes
- Side-stripe accents
- Gradient text
- Duplicate token declarations
- Dynamic innerHTML
- Modal-first flows
- Nested cards
- Decorative gradients
- Emoji-heavy chrome
- Marketing panels
- Oversized empty states

## Verification checklist
Before calling any UI work complete: desktop, tablet, mobile, reduced-motion, keyboard, focus, overflow, long-message behavior.