---
name: skill_canvas_mindtap_domain
description: >
  LMS quirks: graded classifier, masters protection, session model, known failure modes.
---

# Canvas / MindTap Domain Knowledge

## MindTap "graded" classifier (Hard rule 46)
- In the CHCP kit, "graded" means `gradable === true` ONLY.
- NEVER substring-match on "scorable" or any other field.
- This is the canonical bug class for course-readiness audits.

## MindTap masters
- Original "do not use" masters have been DELETED from the upstream account (2026-04-30).
- Only working duplicates remain.
- Master-protection doctrine: softened post-deletion. Canvas masters unchanged.

## Canvas masters
- Still under strict protection. Never touch a master Canvas course without explicit permission.

## Per-user Canvas session
- Each teammate has their own browser session daemon (chcp-team-agent-canvas-session@<user>).
- Sessions are NOT shared — Kelly's Canvas auth is in Kelly's session daemon.
- Session expiry is a known issue (Week 3 E5 audit).

## Known failure modes
- Apostrophe garble in Canvas content (Round 4 fix in canvas_send.sh).
- MindTap silent drops in bulkRenameActivities (Round 2 fix).
- Canvas link validation gaps (ported from iMac V1).