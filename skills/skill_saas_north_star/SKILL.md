# SaaS North Star + C1-C9

---
name: skill_saas_north_star
description: >
  The product sentence + 9 hard success criteria. Every architectural decision tested against this.
---

# SaaS North Star

**Canonical ref:** `/opt/chcp-team-agent-kit/docs/planning/active/saas/01-meridian-saas-transition.md`

## The product sentence (single test for every decision)
> Any institutional team (course-design office, faculty group, instructional-design firm, single program at a school) can visit meridian.<external-brand>.com, click Sign up, pay a monthly subscription, complete a self-serve onboarding wizard in under 20 minutes, and be working in their own running Meridian — connected to their own Canvas instance and their own MindTap accounts — without anyone at our company touching their tenant.

If a change makes that sentence less true, we don't ship it.

## Hard success criteria (C1-C9)
- **C1:** Marketing site → Stripe Checkout in ≤4 min
- **C2:** "Your Meridian is being prepared" confirmation immediately post-Checkout
- **C3:** 4-step onboarding wizard (workspace → invite → Canvas → MindTap) in ≤15 min
- **C4:** Tenant runtime fully provisioned within 5 min of Checkout
- **C5:** First course-aware message within 30 min of clicking Sign up
- **C6:** Cancel via Stripe Customer Portal; 60-day data export window; full purge at day 60
- **C7:** New user added by tenant admin provisioned in ≤60 sec
- **C8:** Two tenants in same Postgres cluster cannot read each other's data even if a server-side bug attempts to
- **C9:** Day-to-day tenant ops do NOT require SSH'ing in

## Anti-goals (out of scope on first GA pass)
- K-12 (FERPA + 20 state student-privacy laws aimed at minors raise the bar)
- Individual instructors (minimum unit is "team of 2+")
- International (GDPR/SCCs — park as Phase 4)
- Plugin marketplace / workflow studio (per-tenant recipes only)
- CHCP-specific course catalog/program taxonomy
- Customer-managed infra (Phase 5 enterprise add-on at best)
- Consumer-scale anti-abuse (defer until actual abuse observed — internal trust assumed)

## "Done"
- First paying non-CHCP tenant onboarded without engineering touch
- CHCP migrated to SaaS as Tenant 0, using their multi-tenant Meridian for daily work
- SOC 2 Type II Type-1 readiness assessment done; 90-day Type II window underway
- On-call rotation + runbook tree + tenant control-plane support tooling exist and exercised