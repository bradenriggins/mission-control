# Drift Detection — Stay on Roadmap

---
name: skill_drift_detection
description: >
  Daily check that work ladders to the 9 long-term goals. Surface off-roadmap activity to inbox. Constitution Article VIII.
---

# Drift Detection

**Script:** `/usr/local/bin/mc-drift-report.sh` (daily cron when in Mode S+).

## What counts as drift (Constitution Article VIII)
- **D1** Tasks completed in past 7d not laddering to a long-term goal.
- **D2** Tasks created in past 7d without milestoneId.
- **D3** Brain dumps unprocessed >14d (over the 5 threshold).
- **D4** Pending decisions unanswered >7d.
- **D5** In-progress long-term goals with no task activity in 14d.
- **D6** MC self-improvement >20% of completed work in past 7d (Article X budget violation).

## When you (an agent) might cause drift
- Triaging a brain dump to a task without picking an existing milestone or creating one with parent-goal link.
- Marking a task done without re-verifying acceptance criteria.
- Working on tangential "while I'm in there" cleanup that's not in the task scope.
- Adding new tasks during a session that aren't on the roadmap.

## What to do instead
- If you discover related work that's not on the roadmap, file it as a brain dump for triage. Don't expand scope mid-task.
- If you can't make progress without breaking scope, post `decision-required` and stop.