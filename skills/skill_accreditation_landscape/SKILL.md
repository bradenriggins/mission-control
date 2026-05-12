# Accreditation Landscape (CHCP)

---
name: skill_accreditation_landscape
description: >
  The external bodies whose standards govern CHCP courses. Watch cadence. Standard-change response protocol. PLACEHOLDER — specifics need Braden input.
---

# Accreditation Landscape — CHCP

**STATUS: SKELETON.** This skill captures the *structure* of accreditation tracking. The *specifics* (which accreditors, which programs they govern, which standards apply) need Braden input — see the pending decision `accreditors-in-scope`.

## Categories of external standards Meridian tracks

### A. Institutional accreditation
Governs CHCP as an institution. Probably one of:
- **ABHES** (Accrediting Bureau of Health Education Schools) — common for allied-health career colleges
- **ACCSC** (Accrediting Commission of Career Schools and Colleges) — alternative
- **COE** (Council on Occupational Education) — alternative

Affects: institutional policies, financial aid eligibility, transferability.

### B. Programmatic accreditation
Per-program bodies. Varies by program:
- **CAAHEP** (Commission on Accreditation of Allied Health Education Programs) — many allied-health programs
- **ARRT** (American Registry of Radiologic Technologists) — radiography
- **NCCAOM** (Acupuncture & Oriental Medicine) — if applicable
- **NHA** (National Healthcareer Association) — credential alignment for many programs
- **NAACLS** (medical lab science) — if applicable
- **ACEN / CCNE** (nursing) — if nursing programs exist
- **ABHES programmatic** — for specific health programs under ABHES

Affects: program-level learning outcomes, hours requirements, equipment/lab specs, clinical hours.

### C. State regulators
- State workforce / vocational commissions (varies by state CHCP operates in)
- Texas Workforce Commission if Texas
- State boards of nursing / health for licensure-track programs

Affects: program approval, clock-hour reporting, student records retention.

### D. Federal compliance
- Department of Education (Title IV financial aid eligibility, gainful employment, 90/10 rule)
- HEA (Higher Education Act) compliance

Affects: financial aid certification, federal reporting, audit triggers.

### E. Industry alignments (informal but tracked)
- Industry certification bodies (NHA exams, ARRT exams, specialty boards)
- Employer expectations (clinical site partners, hospitals)

Affects: curriculum currency, exam-prep coverage, externship requirements.

## What "tracking" means operationally

For each accreditor/regulator:
1. **Identify** — which programs/courses are governed by this body.
2. **Subscribe** — bulletins, standards-update feeds, newsletters, member portals.
3. **Watch cadence** — quarterly poll at minimum; immediate alert on stated changes.
4. **Map impact** — when a standard changes, which courses/PLO/WLO are affected.
5. **Propose updates** — accreditation-tracker generates an impact report + draft change list; routes to curriculum-architect or course-execution-engineer.
6. **Evidence trail** — every standard → every course mapping is recorded for site visits.

## Watch protocol (placeholder)
- RSS / email subscription to each accreditor's news feed.
- Quarterly manual review of standards documents.
- Annual full re-crosswalk of programs to standards.
- Pre-visit comprehensive audit when site visit is scheduled.

## Storage
- `state/accreditation/accreditors.json` — registry of accreditors + program mappings
- `state/accreditation/standards/<accreditor-id>/<version>.json` — versioned standards
- `state/accreditation/changes/<date>-<accreditor-id>.md` — change events with impact analysis
- `state/accreditation/crosswalks/<program-id>.json` — program-to-standard mappings

## Hard rules
1. **Never reproduce accreditor standards verbatim** — copyright. Summarize + cite.
2. **FERPA-bound** — cohort outcomes for site visits are education records; pseudonymize per skill_no_pii_to_claude.
3. **Standard changes are HIGH-priority inbox** — surface as decision-required, not buried in digests.