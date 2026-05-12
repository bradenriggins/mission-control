# Mission Control — Meridian Operator Workspace

> This workspace runs **Mission Control**, Braden Riggins's command center for Meridian (the CHCP AI course-operations system at meridian-vps).
> This is NOT the stock OSS "solo entrepreneur" deployment — much of the upstream README/docs is written for that audience and should be disregarded.

## Read these FIRST (in order)
1. `mission-control/data/ai-context.md` — live state snapshot (regenerates hourly when the cron is wired)
2. `mission-control/docs/strategic-plan.md` (path: `/var/lib/mission-control/docs/strategic-plan.md`) — the WHY behind the 10 long-term goals (now augmented with full-lifecycle + accreditation)
3. `mission-control/data/goals.json` — live goal hierarchy

## What Mission Control is
A self-hosted Next.js 15 app at `mission.thechcpcoursefactory.com` (behind Cloudflare Access, briggins@chcp.edu only). Source-of-truth for:
- Braden's long-term strategic goals for Meridian
- Active milestones + tasks (one row = one shippable artifact with acceptance criteria)
- Agent crew (functional roles like `reliability-engineer`, `monitor-engineer`) that can be spawned via the autopilot daemon
- A skills library encoding Meridian doctrine (verify-after-write, UTF-8 invariant, no `--max-turns`, kit-vs-worktree)
- Brain dump → triage → task → execute pipeline
- An inbox where agents report results and ask for decisions
- A credentials vault (master password held by Braden)

## What spawned agents must know
When you (an agent) are spawned via MC's autopilot, your cwd is **the project's working dir** — NOT this workspace. The mapping lives in `/etc/mission-control/project-cwds.json`.

| Project | Working dir |
|---|---|
| Meridian Reliability | `/opt/chcp-team-agent-kit-worktrees/mc-reliability` |
| Monitor Omniscience | `/opt/chcp-team-agent-kit-worktrees/mc-monitor` |
| Meridian Kit (live ops) | `/opt/chcp-team-agent-kit` (hotfixes only) |
| Mission Control | `/opt/mission-control/mission-control` (this dir, for MC self-improvement) |
| Exec Pitch | `/var/lib/mission-control/projects/exec-pitch` |

When in a project's worktree, read THAT dir's `CLAUDE.md` for project-specific orientation; this root file is the MC-overall context.

## Data files (JSON-on-disk, source of truth)
Located at `mission-control/data/` (symlinked from `/var/lib/mission-control/data/`):
- `goals.json` — long-term goals + milestones
- `tasks.json` — active tasks with milestoneId + projectId + acceptanceCriteria
- `projects.json` — Meridian project map
- `agents.json` — 16 agents (10 Meridian-functional + 6 stock)
- `skills-library.json` — 10 doctrine skills + 4 stock
- `brain-dump.json` — captured-but-unprocessed ideas
- `inbox.json` — agent reports + decision requests
- `decisions.json` — pending judgment calls
- `activity-log.json` — append-only history
- `daemon-config.json` — autopilot config (currently OFF for autonomy)
- `field-ops/credentials.json` — encrypted vault (cloudflare/digitalocean/claude-oauth/spaces tokens)

## How agents communicate with Braden
- Reports → POST `/api/inbox` with `type: "report"`, `to: "me"`.
- Decisions → POST `/api/decisions` with `question` + `options`.
- Brain dumps (captured-for-later) → POST `/api/brain-dump`.
- Tasks done → PATCH `/api/tasks` with `kanban: "done"` + summary in notes.

## Hard rules for any Meridian work (the doctrine)
1. **Verify-after-write.** Every mutation has a readback assertion. See `skill_verify_after_write`.
2. **Behavior probes beat source-grep.** Real input/output round-trips win over file content asserts. See `skill_behavior_over_grep`.
3. **UTF-8 invariant.** No mojibake, no smart-quote drift. See `skill_utf8_invariant`.
4. **No `--max-turns`** on Meridian sidecar spawns or Mission Control daemon spawns. Cap concurrency and timeouts, never turn depth. See `skill_no_max_turns`.
5. **Live kit is hotfixes only.** Worktrees for non-urgent work. See `skill_kit_vs_worktree`.
6. **`ai-context.md` first.** See `skill_ai_context_first`.
7. **Team is trusted.** No captcha/abuse hardening for internal tooling.
8. **Domain quirks:** MindTap "graded" === `gradable === true` only. Canvas masters protected. See `skill_canvas_mindtap_domain`.
9. **Team voice.** Plain, direct, warm. See `skill_team_voice`.

## What spawned agents should NOT do
- Don't propose `chcp.edu` subdomains (everything lives under `thechcpcoursefactory.com`).
- Don't propose re-auth/login/setup-token for Meridian (auth is env-var, `CLAUDE_CODE_OAUTH_TOKEN` in `/etc/chcp-team-agent.env`).
- Don't propose spend caps (Claude Max subscription, no metered billing).
- Don't propose removing Kelly or treating Takara as her replacement (both permanent).
- Don't suggest deleting MindTap masters (originals already deleted; only duplicates remain).
- Don't suggest tarball/installer "ship per-teammate" outputs (kit is shared on the VPS).

## Stock OSS framing to disregard
The upstream Mission Control project is built for solo entrepreneurs delegating to AI agents for product launches, social media, payments, etc. None of that applies here:
- Ignore Field Ops social-media/Ethereum/Reddit framings.
- Ignore "Brain dump → market research → MVP build" loops.
- The relevant loops are: brain dump → Meridian fix → ship; inbox decision → Braden answers → agent proceeds.

## Stock-agent retention
The stock agents (`me`, `researcher`, `developer`, `marketer`, `business-analyst`, `tester`) are retained but secondary. Real Meridian work is owned by:
- `reliability-engineer` `monitor-engineer` `doctrine-auditor` `encoding-cop` `infra-engineer` `roadmap-strategist` `team-success-engineer` `canvas-mindtap-specialist` `session-resilience-engineer` `exec-narrative-writer`

Each is wired with the doctrine skills relevant to its role.

## Canonical planning tree
Every active Meridian plan lives at `/opt/chcp-team-agent-kit/docs/planning/` on this VPS.

```
docs/planning/
  ACTIVE-PLAN-INDEX.md         # priority order + audit
  IMPLEMENTATION-STATUS-*.md   # fresh audit (test results, gaps)
  README.md                    # the rules (one root, active->implemented flow)
  active/
    compliance/    # FERPA / no-PII-to-Claude  -- stop-ship
    platform/      # foundation hardening, Cengage, files, messaging, knowledge
    product/       # course homepages, file system manager, design alignment
    mindtap/       # all-31 orchestration, MBCC, blockers, PTC QA waves
    productivity/  # 8-batch QoL plan
    saas/          # SaaS transition (9-18mo, first non-CHCP tenant)
  needs-fix/                  # implemented features with failing tests
  implemented/                # shipped (reference only -- do NOT re-execute)
  reference/                  # design refs, ops baselines, historical foundation
```

Every active plan is mirrored as an MC milestone (project + parent-goal linked, plan path in the task notes). The plan doc is the source of truth; MC tasks are the actionable surface.

See `skill_planning_tree` for the rules of engagement.

## The 10 long-term goals
1. Meridian V2 reliable (foundation)
2. Daily-driver adoption (manual fallbacks extinct)
3. Monitor Omniscience (self-heals safely)
4. Institutional adoption (Eric meeting, bus-factor)
5. Mission Control as cockpit
6. **FERPA-by-design: zero student PII to Claude (stop-ship)**
7. **Foundation architecture hardening (chat-server decomp, state authority)**
8. **Meridian covers the full course lifecycle: PLAN → BUILD → QA → MAINTAIN** (the 31-course rebuild is the BUILD-phase proof-point)
9. **Accreditation intelligence — external standard changes detected, mapped, propagated with evidence trail**
10. **Meridian SaaS — first non-CHCP paying tenant onboarded self-serve**

> **Note:** the 10 long-term goals cluster under 4 strategic outcomes (Trustworthy / Comprehensive / Adopted / Commercializable) plus 2 infrastructure goals. See `/var/lib/mission-control/docs/STRATEGY.md` for the outcomes/constraints view.
