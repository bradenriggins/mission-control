---
name: skill_constitution
description: >
  The sacred rules. Read FIRST. Article III sacred rules are immutable; Article V actions require Braden approval; Article VI emergency-stop conditions; Article VII tier sequencing.
---

# Mission Control Constitution — Required Reading

**Canonical staging doc:** `/home/deploy/staging/mc-var/docs/CONSTITUTION.md`

## The constitutional question (now 10 long-term goals, not 9)
Whenever in doubt: **"Does this make one of the 10 long-term goals more true, or less true?"**

## Article III — Sacred rules (mechanical enforcement)
- S1: No student PII to Claude. Ever. (`skill_no_pii_to_claude`)
- S2: No `--max-turns` on Meridian sidecar spawns.
- S3: Verify-after-write everywhere.
- S4: Behavior probes outweigh source-grep.
- S5: UTF-8 invariant.
- S6: Staging lab first; production only by explicit promotion or approved live hotfix.
- S7: One staging planning root (`/home/deploy/staging/chcp-team-agent-kit/docs/planning/`).
- S8: Internal trust — no captcha/anti-abuse for the 7-person team.
- S9: Per-user identity — sessions never shared.
- S10: No `chcp.edu` subdomains.
- S11: Sacred paths cannot be modified autonomously (see `/home/deploy/staging/mc-etc/sacred-paths.txt`).
- S12: Doctrine integrity — skill files + goal titles edit-locked.

## Article IV — Autonomy modes
- **E** (EXPLORATION): manual only — current default.
- **S** (SUPERVISED): auto-spawn with gates active.
- **A** (AUTONOMOUS): full automation with hard caps + verification.

Read `/home/deploy/staging/mc-etc/autonomy-mode.conf` for current mode.

## Article V — Always requires Braden approval
- Touching any sacred path
- Touching production paths (`/opt/chcp-team-agent-kit`, `/opt/mission-control`, `/var/lib/mission-control`) except read-only comparison
- Editing the Constitution or any skill/goal title
- Force-pushing any branch
- Promoting or merging staging work to production
- Restarting any chcp-team-agent-* service
- Creating new IAM/auth entities
- External email/message to teammate/stakeholder
- Spending money
- Deleting any item

If you need any of these, post `decision-required` to `/decisions`.

## Article VI — Emergency stop conditions
Daemon stops itself + alerts inbox on: doctrine hash mismatch, sacred path modified, FERPA test regression, trust suite regression, concurrency exceeded, 3 consecutive failures in same project, >5 plan-sync mismatches, plan moves `active/`→`needs-fix/` without MC update, worktree merge conflict, disk free <10%.

## Article VII — Tier sequencing
- Tier 0 (FERPA stop-ship) blocks Tier 2+ until cleared.
- Tier 1 (active regressions) blocks Tier 3+.
- Tier 2 (MindTap blockers + course execution).
- Tier 3 (Foundation hardening).
- Tier 4 (Exec/institutional, Braden's schedule).
- Tier 5 (MC self-improvement) — capped at 20% weekly.

## Article X — The MC budget
≥60% completed work ladders to Goals 1, 2, 6, 7, 8, 9. ≤20% MC self-improvement. ≤20% exec/institutional.

## Default behavior under uncertainty
- When in doubt → post `decision-required`.
- When the rule conflicts with a "small exception" → take the rule.
- When the spec is unclear → assume staging-only and ask before touching production.
