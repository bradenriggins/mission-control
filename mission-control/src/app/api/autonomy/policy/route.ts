import { NextResponse } from "next/server";
import { getAgents, getAutonomyControlPolicy, getProjects, getSkillsLibrary, saveAutonomyControlPolicy } from "@/lib/data";
import { readAutonomyPolicy } from "@/lib/autonomy-policy";
import { getAutonomyActivationProblems, normalizeAutonomyControlPolicy } from "@/lib/autonomy-control";
import { buildAutonomyReadinessSeed } from "@/lib/autonomy-readiness";
import { requireOwner } from "@/lib/owner-guard";
import type { AutonomyControlPolicyFile, Project } from "@/lib/types";

export const dynamic = "force-dynamic";

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function policySummary(policy: AutonomyControlPolicyFile, source: string) {
  const approvalsRequired = [
    `privacy risk -> ${policy.approvals.privacyRisk}`,
    `unknown runtime -> ${policy.approvals.unknownRuntime}`,
    `tool profile violation -> ${policy.approvals.toolProfileViolation}`,
  ];

  return {
    enabled: policy.enabled,
    agentsScoped: Object.entries(policy.agentPolicies).filter(([, item]) => item.enabled).map(([id]) => id),
    projectsScoped: Object.entries(policy.projectPolicies).filter(([, item]) => item.enabled).map(([id]) => id),
    approvalsRequired,
    source,
    updatedAt: policy.updatedAt,
  };
}

function projectScopeRows(projects: Project[], policy: AutonomyControlPolicyFile) {
  return projects
    .filter((project) => project.status === "active" && !project.deletedAt)
    .map((project) => {
      const projectPolicy = policy.projectPolicies[project.id];
      return {
        id: project.id,
        project: project.name,
        scope: projectPolicy?.enabled ? projectPolicy.scope : "manual",
        allowedAgents: projectPolicy?.allowedAgentIds ?? [],
        approvalRequirement: projectPolicy?.approvalRequirement ?? "Manual approval required",
      };
    });
}

export async function GET() {
  const [policy, agentsFile, projectsFile, skillsFile] = await Promise.all([
    getAutonomyControlPolicy(),
    getAgents(),
    getProjects(),
    getSkillsLibrary(),
  ]);
  const globalMode = readAutonomyPolicy();
  const readiness = buildAutonomyReadinessSeed(agentsFile.agents, skillsFile.skills);

  return NextResponse.json({
    mode: globalMode.mode,
    autonomousDispatchArmed: policy.enabled && globalMode.allowsDaemonDispatch,
    allowsDaemonDispatch: globalMode.allowsDaemonDispatch,
    policy: policySummary(policy, globalMode.source),
    policyFile: policy,
    agentReadiness: readiness.scorecards.map((scorecard) => {
      const agentPolicy = policy.agentPolicies[scorecard.agentId];
      return {
        id: scorecard.agentId,
        agent: scorecard.agentName,
        scope: scorecard.scope,
        allowedProjects: agentPolicy?.allowedProjectIds ?? [],
        taskTags: agentPolicy?.allowedTags ?? [],
        toolProfile: agentPolicy?.toolProfileId ?? "dry-run-only",
        readiness: scorecard.scope === "blocked" ? "blocked" : scorecard.score >= 60 ? "ready" : "needs_review",
        evidence: scorecard.requiredEvidence.slice(0, 4),
        lastReviewed: policy.updatedAt,
      };
    }),
    projectScopes: projectScopeRows(projectsFile.projects, policy),
    readinessSeed: readiness,
    verifiedAt: new Date().toISOString(),
  });
}

export async function PUT(request: Request) {
  const body: unknown = await request.json();
  if (!isRecord(body)) {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const ownerCheck = await requireOwner(body);
  if (ownerCheck) return ownerCheck;

  const current = await getAutonomyControlPolicy();
  const globalMode = readAutonomyPolicy();
  const proposed = normalizeAutonomyControlPolicy({
    ...current,
    ...body,
    updatedAt: new Date().toISOString(),
    updatedBy: "me",
  });

  if (proposed.enabled && !globalMode.allowsDaemonDispatch) {
    return NextResponse.json(
      {
        error: "Autonomy policy cannot be enabled while MC is in EXPLORATION or UNKNOWN mode.",
        mode: globalMode.mode,
        policySource: globalMode.source,
      },
      { status: 409 },
    );
  }

  const activationProblems = proposed.enabled ? getAutonomyActivationProblems(proposed) : [];
  if (activationProblems.length > 0) {
    return NextResponse.json(
      {
        error: "Autonomy policy is not activation-ready.",
        reasons: activationProblems,
      },
      { status: 409 },
    );
  }

  await saveAutonomyControlPolicy(proposed);
  return NextResponse.json({
    ok: true,
    mode: globalMode.mode,
    autonomousDispatchArmed: proposed.enabled && globalMode.allowsDaemonDispatch,
    policy: policySummary(proposed, globalMode.source),
    policyFile: proposed,
  });
}
