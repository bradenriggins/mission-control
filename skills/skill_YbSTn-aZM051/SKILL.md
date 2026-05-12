---
name: skill_runtime_routing
description: >
  When to use Claude / Codex / tandem / dual-review runtime per task. Resolution order + per-agent defaults + override examples.
---

# Skill: Runtime Routing — when to use Claude vs Codex vs tandem vs dual-review

Mission Control supports four runtime backends per task:

1. **claude** (default) — single Claude Code session.
2. **codex** — single Codex CLI session (`/usr/bin/codex exec --json`).
3. **tandem** — Claude + Codex in PARALLEL on the same prompt; both results compared against acceptance criteria. Task only marks complete if BOTH succeed.
4. **dual-review** — producer runs first (defaults to Claude), then reviewer (Codex) re-validates against acceptance criteria with the producer's output as context. Task only completes on `VERDICT: PASS` from reviewer.

## Resolution order

`task.runtime` (per-task override) → `agent.preferredRuntime` (agent default) → `"claude"` (system fallback).

Set per-task with `mc task "title" --runtime <mode>` or in the task body's `runtime` field.

## When to use each

### claude (default)
- Long-form synthesis: planning docs, exec decks, roadmaps, PLO/WLO design.
- Open-ended research / qualitative analysis.
- Anything requiring nuanced judgement, narrative flow, or stakeholder framing.
- Tool-heavy multi-step work (Read, Edit, Write, Bash, WebFetch).

### codex
- Tight code-edit loops: regex sweeps, mojibake hunts, link-rot patches, drift detection.
- Quick refactors with clear acceptance criteria.
- Single-file scripts and well-defined transformations.
- When throughput matters more than long-context synthesis.

### tandem (parallel cross-check)
- Independent audits (governance-auditor) — two pairs of eyes catch what one misses.
- QA passes (course-qa-engineer) — independent verdicts = better signal.
- Any task where surfacing **disagreement** between the runtimes is itself the value.
- Cost: 2× tokens per run, but parallel so latency is roughly max(claude, codex).

### dual-review (sequential producer → reviewer)
- Safety-critical changes: FERPA, sacred paths, sudoers, systemd unit files.
- Reliability work: writePaths, snapshot retention, watchdog logic.
- MindTap classifier work (gradable === true only).
- Production course orchestration touching all 31 courses.
- Reviewer reads relevant code itself; doesn't trust producer's summary.
- Reviewer writes `VERDICT: PASS — <reason>` or `VERDICT: FAIL — <reason>`.

## Default by agent (preferredRuntime)

| Agent                              | Runtime       | Why                                          |
| ---------------------------------- | ------------- | -------------------------------------------- |
| reliability-engineer               | dual-review   | safety-critical reliability                  |
| monitor-engineer                   | dual-review   | monitors must be reliable                    |
| encoding-cop                       | codex         | tight regex/text loops                       |
| infra-engineer                     | dual-review   | systemd, security — must verify              |
| roadmap-strategist                 | claude        | long-form planning + narrative               |
| team-success-engineer              | claude        | qualitative + UX                             |
| canvas-mindtap-specialist          | dual-review   | MindTap classifier (graded == true only)     |
| session-resilience-engineer        | dual-review   | watchdog + continuation logic                |
| exec-narrative-writer              | claude        | exec deck writing                            |
| compliance-engineer                | dual-review   | FERPA stop-ship                              |
| course-execution-engineer          | dual-review   | production course orchestration              |
| governance-auditor                 | tandem        | independent audits                           |
| curriculum-architect               | claude        | PLO/WLO + accreditation design               |
| course-qa-engineer                 | tandem        | QA = independent verdicts                    |
| course-maintenance-engineer        | codex         | link rot, drift — tight loops                |
| accreditation-tracker              | claude        | research + synthesis                         |

## Override examples

- One-off "rewrite the V2 reliability narrative": `mc task "..." --runtime claude` (override exec-narrative-writer to keep claude anyway).
- Quick MindTap classifier sweep across 31 courses, low risk: `--runtime codex`.
- Critical migration to ratify: leave default (dual-review).

## Non-goals

- We do not split a single task across runtimes for different sub-steps. Pick one mode per task.
- Codex has no per-run $ cost reporting; Codex-spawned runs show `cost=n/a`.
- Tandem/dual-review do NOT use continuation chains. If a task is set to one of these modes and needs more turns, re-run.
