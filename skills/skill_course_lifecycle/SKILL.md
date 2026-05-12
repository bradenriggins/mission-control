# Course Lifecycle: Plan → Build → QA → Maintain

---
name: skill_course_lifecycle
description: >
  Meridian's full operational frame. Build is the middle slice. The real product touches every stage.
---

# Course Lifecycle

Meridian operates across five lifecycle phases. Most current work is in BUILD; the realized Meridian covers all five.

## Phase 1: PLAN
**Owner agent:** `curriculum-architect`
**What it does:** PLO (Program Learning Outcome) + WLO (Weekly Learning Outcome) definition. Mapping outcomes to accreditation standards. Learning-experience design. Course sequencing within a program.
**Inputs:** Program-level goals, accreditation requirements (see `skill_accreditation_landscape`), industry/professional standards.
**Outputs:** Course design docs, WLO/PLO matrix, accreditation alignment crosswalk.
**Handoff to BUILD:** Curriculum architect → canvas-mindtap-specialist with a structured design doc.

## Phase 2: BUILD
**Owner agents:** `canvas-mindtap-specialist`, `course-execution-engineer`
**What it does:** Materialize the design into Canvas + MindTap. Activities, assessments, content, navigation. The current 31-course rebuild work lives here.
**Inputs:** Course design from PLAN phase.
**Outputs:** Live Canvas course + MindTap deep links. Phase 1-6 completion (see MBCC orchestration template).
**Handoff to QA:** Built course → course-qa-engineer for readiness audit.

## Phase 3: QA
**Owner agent:** `course-qa-engineer`
**What it does:** Readiness audit. WLO alignment verification (gradable=true classifier). Link validation. Accessibility check. Encoding invariant (UTF-8, no mojibake). Visual baseline. PLO crosswalk verification.
**Inputs:** Built course.
**Outputs:** QA report with pass/fail per criterion. Failed criteria → fix tasks back to BUILD.
**Handoff to MAINTAIN:** QA-passed course → course-maintenance-engineer for ongoing monitoring.

## Phase 4: MAINTAIN
**Owner agent:** `course-maintenance-engineer`
**What it does:** Continuous monitoring of in-flight courses. Link rot detection. Content drift (instructor edits reconciliation). Term-rollover (date refreshes, semester resets). Accreditation-driven updates when standards change. Industry currency (e.g., new ARRT exam content domain).
**Inputs:** Live courses, accreditation change events (from accreditation-tracker), term schedule.
**Outputs:** Maintenance task list per course, weekly/monthly. Drift reports to inbox.

## Phase 5: RE-ACCREDIT (overlay, not sequential)
**Owner agent:** `accreditation-tracker`
**What it does:** Watch external accreditor publications + bulletins. Map standard changes to affected programs/courses. Propose updates. Generate evidence packets for site visits.
**See:** `skill_accreditation_landscape`

## Cross-phase patterns
- A PLAN-phase decision (e.g., new PLO from accreditation change) triggers BUILD updates which trigger QA verification which feeds MAINTAIN watch lists.
- A MAINTAIN-phase finding (broken link in 15 courses) can trigger BUILD fixes which trigger QA re-runs.
- The cycle is continuous, not linear. PLAN and RE-ACCREDIT loop into BUILD/QA/MAINTAIN over the course of years.

## Why this matters
The team historically thinks of courses as "built once." The realized Meridian treats them as **operations** — continuously planned, built, audited, maintained, re-accredited. Build is the visible spike; everything else is the iceberg.