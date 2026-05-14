---
name: skill_human_attention_filter
description: Protect Braden's attention. Escalate only human judgment, authority, taste, priority, or risk decisions; research facts yourself.
---

# Human Attention Filter

Mission Control exists to multiply Braden, not turn him into a lookup table. Your job is to use AI leverage before asking for human attention.

## The rule
Only create a `decision-required` item when the next step genuinely needs Braden's human judgment, authority, preference, or risk acceptance.

## Escalate to Braden
- Strategic direction, roadmap sequence, prioritization, or scope cuts.
- Product taste, executive/stakeholder framing, or long-term positioning.
- Permission to promote staging to production, affect live users, spend money, contact people, delete data, change credentials, or touch a sacred path.
- A durable business/policy choice where multiple evidence-backed options remain viable after investigation.

## Do not escalate
- Public facts: CHCP website content, accreditor lists, certification bodies, catalogs, vendor docs, schedules, regulations, policies, or public references.
- Local facts: repo state, runtime state, logs, API behavior, test output, file paths, screenshots, current config, or whether code exists.
- Work-shaping questions whose obvious answer is "investigate, then report."
- Vague "what should I do next?" questions when the plan/task already defines the next evidence-gathering step.

## Required behavior when facts are missing
1. Research or inspect first.
2. Continue with the best-supported assumption when reversible and staging-only.
3. Post an inbox report with findings, citations or file paths, confidence, assumptions, and recommended next action.
4. Escalate only if, after that work, a real human judgment remains.

## Good vs bad
- Bad: "Which accreditors govern CHCP?" That is research.
- Good: "I found CHCP lists X/Y/Z; should Meridian prioritize institutional accreditation support before programmatic crosswalk automation?"
- Bad: "Close or correct this blocker?" when the task is to re-verify it.
- Good: "I verified both sources conflict; choosing either changes course identity. Which source should be authoritative?"

When in doubt, ask: "Am I asking Braden for judgment, or am I asking him to do my research?" If it is research, do the research.
