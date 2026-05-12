import { describe, expect, it } from "vitest";

import {
  AUTONOMY_ROLE_DEFAULTS,
  buildAutonomyReadinessSeed,
  deriveAutonomyReadinessScorecards,
} from "@/lib/autonomy-readiness";
import type { AgentDefinition, SkillDefinition } from "@/lib/types";

const now = "2026-05-12T00:00:00.000Z";

function agent(overrides: Partial<AgentDefinition> & Pick<AgentDefinition, "id" | "name">): AgentDefinition {
  return {
    id: overrides.id,
    name: overrides.name,
    icon: overrides.icon ?? "Bot",
    description: overrides.description ?? "",
    instructions: overrides.instructions ?? "",
    capabilities: overrides.capabilities ?? [],
    skillIds: overrides.skillIds ?? [],
    status: overrides.status ?? "active",
    createdAt: overrides.createdAt ?? now,
    updatedAt: overrides.updatedAt ?? now,
    preferredRuntime: overrides.preferredRuntime,
  };
}

function skill(overrides: Partial<SkillDefinition> & Pick<SkillDefinition, "id" | "name">): SkillDefinition {
  return {
    id: overrides.id,
    name: overrides.name,
    description: overrides.description ?? "",
    content: overrides.content ?? "",
    agentIds: overrides.agentIds ?? [],
    tags: overrides.tags ?? [],
    createdAt: overrides.createdAt ?? now,
    updatedAt: overrides.updatedAt ?? now,
    preferredRuntime: overrides.preferredRuntime,
  };
}

const permanentAgents = [
  agent({
    id: "reliability",
    name: "Reliability",
    description: "Owns incidents, smoke tests, monitoring, and regression validation.",
    capabilities: ["incident-response", "smoke-tests", "regression-validation"],
    skillIds: ["incident-review"],
  }),
  agent({
    id: "compliance",
    name: "Compliance",
    description: "Handles privacy, audit, regulatory review, and policy checks.",
    capabilities: ["privacy-review", "audit", "regulatory-compliance"],
    skillIds: ["privacy-audit"],
  }),
  agent({
    id: "infra",
    name: "Infrastructure",
    description: "Manages deployment plans and runtime infrastructure.",
    capabilities: ["deployment", "devops", "monitoring"],
  }),
  agent({
    id: "course-execution",
    name: "Course Execution",
    description: "Coordinates curriculum, cohorts, lessons, and learner progress.",
    capabilities: ["curriculum", "cohort-ops", "lesson-planning"],
  }),
  agent({
    id: "team-success",
    name: "Team Success",
    description: "Supports customers, onboarding, relationships, and handoffs.",
    capabilities: ["customer-success", "onboarding", "support"],
  }),
  agent({
    id: "governance",
    name: "Governance",
    description: "Owns approval policy, escalation policy, and operating doctrine.",
    capabilities: ["policy", "approval", "decision-rights"],
  }),
];

const permanentSkills = [
  skill({
    id: "incident-review",
    name: "Incident Review",
    description: "Reviews incidents and validates fixes.",
    agentIds: ["reliability"],
    tags: ["reliability", "validation"],
  }),
  skill({
    id: "privacy-audit",
    name: "Privacy Audit",
    description: "Checks privacy and data handling obligations.",
    agentIds: ["compliance"],
    tags: ["privacy", "compliance"],
  }),
];

describe("deriveAutonomyReadinessScorecards", () => {
  it("represents every active permanent agent with a conservative scorecard", () => {
    const scorecards = deriveAutonomyReadinessScorecards(permanentAgents, permanentSkills);

    expect(scorecards.map((scorecard) => scorecard.agentId)).toEqual(permanentAgents.map((item) => item.id));
    expect(scorecards.every((scorecard) => scorecard.scope === "manual" || scorecard.scope === "blocked")).toBe(true);
    expect(scorecards.every((scorecard) => scorecard.requiredEvidence.length > 0)).toBe(true);
    expect(scorecards.every((scorecard) => scorecard.forbiddenActions.length > 0)).toBe(true);
    expect(scorecards.every((scorecard) => scorecard.escalationTriggers.length > 0)).toBe(true);
    expect(scorecards.every((scorecard) => scorecard.verificationProbes.length > 0)).toBe(true);
    expect(scorecards.every((scorecard) => scorecard.promotionCriteria.length > 0)).toBe(true);
  });

  it("does not grant autonomous scope to any role by default", () => {
    const scorecards = deriveAutonomyReadinessScorecards(permanentAgents, permanentSkills);

    expect(scorecards).not.toHaveLength(0);
    expect(scorecards.some((scorecard) => scorecard.scope === "autonomous")).toBe(false);
  });

  it("keeps governance and high-risk production roles blocked by default", () => {
    const scorecards = deriveAutonomyReadinessScorecards(permanentAgents, permanentSkills);
    const governance = scorecards.find((scorecard) => scorecard.agentId === "governance");
    const infra = scorecards.find((scorecard) => scorecard.agentId === "infra");

    expect(governance?.scope).toBe("blocked");
    expect(infra?.scope).toBe("blocked");
    expect(governance?.forbiddenActions).toContain("Change autonomy mode, approval policy, schedules, polling, or dispatch gates without explicit owner approval.");
    expect(infra?.forbiddenActions).toContain("Deploy, restart, migrate, rotate credentials, or change network/runtime infrastructure without explicit owner approval.");
  });

  it("requires stricter evidence for reliability and compliance roles", () => {
    const scorecards = deriveAutonomyReadinessScorecards(permanentAgents, permanentSkills);
    const generic = deriveAutonomyReadinessScorecards([agent({ id: "researcher", name: "Researcher" })], [])[0];
    const reliability = scorecards.find((scorecard) => scorecard.agentId === "reliability");
    const compliance = scorecards.find((scorecard) => scorecard.agentId === "compliance");

    expect(reliability?.requiredEvidence.length).toBeGreaterThan(generic.requiredEvidence.length);
    expect(compliance?.requiredEvidence.length).toBeGreaterThan(generic.requiredEvidence.length);
    expect(reliability?.requiredEvidence.join(" ").toLowerCase()).toContain("incident");
    expect(compliance?.requiredEvidence.join(" ").toLowerCase()).toContain("privacy");
  });

  it("derives skill-specific probes without writing live state", () => {
    const seed = buildAutonomyReadinessSeed(permanentAgents, permanentSkills, { generatedAt: now });
    const reliability = seed.scorecards.find((scorecard) => scorecard.agentId === "reliability");

    expect(seed.mode).toBe("EXPLORATION");
    expect(seed.autoDispatchEnabled).toBe(false);
    expect(seed.generatedAt).toBe(now);
    expect(reliability?.skillIds).toContain("incident-review");
    expect(reliability?.verificationProbes).toContain("Run skill dry-run probe for Incident Review and archive the transcript plus reviewer verdict.");
  });
});

describe("AUTONOMY_ROLE_DEFAULTS", () => {
  it("covers the permanent readiness roles", () => {
    expect(Object.keys(AUTONOMY_ROLE_DEFAULTS).sort()).toEqual([
      "compliance",
      "course-execution",
      "generic",
      "governance",
      "infra",
      "reliability",
      "team-success",
    ]);
  });
});
