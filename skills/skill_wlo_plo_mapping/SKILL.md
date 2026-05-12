# WLO ↔ PLO ↔ Accreditation Mapping

---
name: skill_wlo_plo_mapping
description: >
  Learning-outcome cascade from accreditation → program → course → week. The gradable=true classifier rule plus the crosswalk doctrine.
---

# Learning-Outcome Mapping

The cascade is:
```
Accreditor standards
       ↓
Program Learning Outcomes (PLOs)
       ↓
Course Learning Outcomes (CLOs) — sometimes implicit
       ↓
Weekly Learning Outcomes (WLOs)
       ↓
Activities + Assessments (gradable=true items)
```

## Hard rule (Rule 46 from doctrine)
**"Graded" === `gradable === true` only.** NEVER substring-match on "scorable" or any other field. This is the canonical classifier for which items count toward WLO coverage.

## What a good WLO looks like
- One measurable behavior per WLO.
- Action verb from Bloom's taxonomy aligned with the program level.
- Maps clearly upward to one or more PLOs (each WLO should ladder to ≥1 PLO).
- Maps clearly downward to ≥1 gradable activity in the week.

## Coverage matrix
Per course, maintain a matrix:

| WLO | Maps up to PLO(s) | Maps down to gradable activities |
|---|---|---|
| W1.1 | PLO 2, PLO 5 | Quiz W1, Lab W1, Discussion W1 |
| W1.2 | PLO 3 | Project milestone W1 |

Each PLO maps up to ≥1 accreditation standard. So traversal is complete:
- Standard → PLO → WLO → gradable activity → verified coverage.

## QA checks the course-qa-engineer runs
- Every WLO has ≥1 gradable activity (no orphan WLOs).
- Every PLO has ≥1 WLO covering it (no orphan PLOs).
- Every accreditation standard the course claims to address has ≥1 PLO covering it.
- No gradable activity is decoupled from any WLO (no orphan assessments — they don't count toward coverage).

## Where this lives
- Per-course WLO/PLO matrix: `state/courses/<course-id>/matrix.json`
- Master state matrix (cross-course): `wlo-alignment/MASTER-STATE-MATRIX.json` (existing)
- Per-program PLO definitions: `state/programs/<program-id>/plos.json`
- Accreditation crosswalk: `state/accreditation/crosswalks/<program-id>.json`

## When a standard changes
1. accreditation-tracker detects + posts change event.
2. curriculum-architect updates affected PLO(s).
3. course-execution-engineer updates affected WLO(s) + activities.
4. course-qa-engineer re-runs coverage matrix; flags any new orphans.

## Anti-patterns
- WLOs that aren't measurable ("understand X" — bad; "calculate Y given Z" — good).
- WLOs that map to nothing gradable (they're aspirational, not operational).
- Activities that aren't `gradable=true` claiming to cover WLO (Rule 46 violation).
- "Scorable" or "weighted" substring matches in classifier code (Rule 46 violation).