export type AutonomyMode = "EXPLORATION" | "SUPERVISED" | "AUTONOMOUS" | "UNKNOWN";
export type AutonomyDryRunDecision = "eligible" | "requires_approval" | "blocked";
export type AgentReadinessState = "ready" | "needs_review" | "blocked" | "unknown";

export interface AutonomyPolicySummary {
  enabled: boolean;
  agentsScoped: string[];
  projectsScoped: string[];
  approvalsRequired: string[];
  source: string | null;
  updatedAt: string | null;
}

export interface AutonomyDryRunItem {
  id: string;
  title: string;
  decision: AutonomyDryRunDecision;
  agent?: string | null;
  project?: string | null;
  scope?: string | null;
  taskTags?: string[];
  reason?: string | null;
  evidence?: string[];
  createdAt?: string | null;
}

export interface AgentReadiness {
  id: string;
  agent: string;
  scope: string;
  allowedProjects: string[];
  taskTags: string[];
  toolProfile: string;
  readiness: AgentReadinessState;
  evidence: string[];
  lastReviewed: string | null;
}

export interface ProjectLaneScope {
  id: string;
  project: string;
  scope: string;
  allowedAgents: string[];
  approvalRequirement: string;
}

export interface AutonomyControlData {
  mode: AutonomyMode;
  autonomousDispatchArmed: boolean;
  policy: AutonomyPolicySummary;
  dryRunItems: AutonomyDryRunItem[];
  agentReadiness: AgentReadiness[];
  projectScopes: ProjectLaneScope[];
  verifiedAt: string | null;
}

export type DryRunGroups = Record<AutonomyDryRunDecision, AutonomyDryRunItem[]>;

type JsonRecord = Record<string, unknown>;

const DEFAULT_APPROVALS = ["All dispatch remains manual until backend policy is verified"];

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function asStringOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function asBoolean(value: unknown, fallback = false): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function asStringArray(value: unknown): string[] {
  if (Array.isArray(value)) {
    return value.map((item) => asString(item)).filter(Boolean);
  }
  if (typeof value === "string" && value.trim()) {
    return value.split(",").map((item) => item.trim()).filter(Boolean);
  }
  return [];
}

function normalizeMode(value: unknown): AutonomyMode {
  const mode = asString(value).toUpperCase();
  if (mode === "EXPLORATION" || mode === "SUPERVISED" || mode === "AUTONOMOUS") return mode;
  return "EXPLORATION";
}

function normalizeDecision(value: unknown): AutonomyDryRunDecision {
  if (value === "eligible" || value === "requires_approval" || value === "blocked") return value;
  return "blocked";
}

function normalizeReadiness(value: unknown): AgentReadinessState {
  if (value === "ready" || value === "needs_review" || value === "blocked" || value === "unknown") return value;
  return "unknown";
}

function firstRecord(...values: unknown[]): JsonRecord {
  for (const value of values) {
    if (isRecord(value)) return value;
  }
  return {};
}

function firstArray(...values: unknown[]): unknown[] {
  for (const value of values) {
    if (Array.isArray(value)) return value;
  }
  return [];
}

function normalizePolicy(policyPayload: unknown, mode: AutonomyMode, autonomousDispatchArmed: boolean): AutonomyPolicySummary {
  const root = isRecord(policyPayload) ? policyPayload : {};
  const policy = firstRecord(root.policy, root.summary, root);
  const approvalsValue = policy.approvalsRequired ?? policy.approvalRequirements ?? policy.requiredApprovals;
  const approvals = typeof approvalsValue === "boolean"
    ? approvalsValue ? ["Approval required"] : []
    : asStringArray(approvalsValue);

  return {
    enabled: asBoolean(policy.enabled, false) && mode !== "EXPLORATION" && autonomousDispatchArmed,
    agentsScoped: asStringArray(policy.agentsScoped ?? policy.scopedAgents ?? policy.allowedAgents),
    projectsScoped: asStringArray(policy.projectsScoped ?? policy.scopedProjects ?? policy.allowedProjects),
    approvalsRequired: approvals.length > 0 ? approvals : DEFAULT_APPROVALS,
    source: asStringOrNull(policy.source ?? root.source),
    updatedAt: asStringOrNull(policy.updatedAt ?? policy.lastReviewed ?? root.verifiedAt),
  };
}

function normalizeDryRunItem(value: unknown, fallbackDecision?: AutonomyDryRunDecision, index = 0): AutonomyDryRunItem | null {
  if (!isRecord(value)) return null;
  const decision = normalizeDecision(value.decision ?? value.status ?? fallbackDecision);
  const id = asString(value.id ?? value.taskId ?? value.key, `${decision}-${index}`);
  const title = asString(value.title ?? value.taskTitle ?? value.name ?? value.summary, "Untitled dry-run item");

  return {
    id,
    title,
    decision,
    agent: asStringOrNull(value.agent ?? value.agentId ?? value.assignedTo),
    project: asStringOrNull(value.project ?? value.projectId ?? value.lane),
    scope: asStringOrNull(value.scope),
    taskTags: asStringArray(value.taskTags ?? value.tags),
    reason: asStringOrNull(value.reason ?? value.blockedReason ?? value.requiresApprovalReason),
    evidence: asStringArray(value.evidence ?? value.signals),
    createdAt: asStringOrNull(value.createdAt ?? value.updatedAt ?? value.reviewedAt),
  };
}

function normalizeDryRunItems(dryRunPayload: unknown): AutonomyDryRunItem[] {
  if (Array.isArray(dryRunPayload)) {
    return dryRunPayload.map((item, index) => normalizeDryRunItem(item, undefined, index)).filter((item): item is AutonomyDryRunItem => Boolean(item));
  }

  if (!isRecord(dryRunPayload)) return [];
  const directItems = firstArray(dryRunPayload.items, dryRunPayload.queue, dryRunPayload.dryRun, dryRunPayload.decisions);
  if (directItems.length > 0) {
    return directItems.map((item, index) => normalizeDryRunItem(item, undefined, index)).filter((item): item is AutonomyDryRunItem => Boolean(item));
  }

  const groups = firstRecord(dryRunPayload.groups, dryRunPayload.grouped, dryRunPayload.byDecision, dryRunPayload);
  return (["eligible", "requires_approval", "blocked"] as const).flatMap((decision) =>
    firstArray(groups[decision]).map((item, index) => normalizeDryRunItem(item, decision, index)).filter((item): item is AutonomyDryRunItem => Boolean(item)),
  );
}

function normalizeAgentReadiness(policyPayload: unknown): AgentReadiness[] {
  const root = isRecord(policyPayload) ? policyPayload : {};
  const items = firstArray(root.agentReadiness, root.agents, firstRecord(root.policy).agentReadiness);
  return items.map((item, index) => {
    const record = isRecord(item) ? item : {};
    const agent = asString(record.agent ?? record.name ?? record.id, "Unassigned agent");
    return {
      id: asString(record.id, `agent-${index}`),
      agent,
      scope: asString(record.scope ?? record.lane, "Read-only review"),
      allowedProjects: asStringArray(record.allowedProjects ?? record.projects),
      taskTags: asStringArray(record.taskTags ?? record.allowedTaskTags ?? record.tags),
      toolProfile: asString(record.toolProfile ?? record.tools, "Not verified"),
      readiness: normalizeReadiness(record.readiness ?? record.status),
      evidence: asStringArray(record.evidence ?? record.signals),
      lastReviewed: asStringOrNull(record.lastReviewed ?? record.reviewedAt ?? record.updatedAt),
    };
  });
}

function normalizeProjectScopes(policyPayload: unknown): ProjectLaneScope[] {
  const root = isRecord(policyPayload) ? policyPayload : {};
  const items = firstArray(root.projectScopes, root.projects, root.lanes, firstRecord(root.policy).projectScopes);
  return items.map((item, index) => {
    const record = isRecord(item) ? item : {};
    const project = asString(record.project ?? record.name ?? record.id, "Unscoped project");
    return {
      id: asString(record.id, `project-${index}`),
      project,
      scope: asString(record.scope ?? record.lane, "No verified lane scope"),
      allowedAgents: asStringArray(record.allowedAgents ?? record.agents),
      approvalRequirement: asString(record.approvalRequirement ?? record.approvalsRequired ?? record.approval, "Manual approval required"),
    };
  });
}

export function groupDryRunItems(items: AutonomyDryRunItem[]): DryRunGroups {
  return items.reduce<DryRunGroups>(
    (groups, item) => {
      groups[item.decision].push(item);
      return groups;
    },
    { eligible: [], requires_approval: [], blocked: [] },
  );
}

export function normalizeAutonomyControlData(policyPayload: unknown, dryRunPayload: unknown): AutonomyControlData {
  const root = isRecord(policyPayload) ? policyPayload : {};
  const policyRecord = firstRecord(root.policy, root.summary, root);
  const mode = normalizeMode(root.mode ?? policyRecord.mode ?? root.currentMode);
  const autonomousDispatchArmed = asBoolean(
    root.autonomousDispatchArmed ?? root.dispatchArmed ?? root.allowsDaemonDispatch ?? policyRecord.autonomousDispatchArmed,
    false,
  ) && mode !== "EXPLORATION";

  return {
    mode,
    autonomousDispatchArmed,
    policy: normalizePolicy(policyPayload, mode, autonomousDispatchArmed),
    dryRunItems: normalizeDryRunItems(dryRunPayload),
    agentReadiness: normalizeAgentReadiness(policyPayload),
    projectScopes: normalizeProjectScopes(policyPayload),
    verifiedAt: asStringOrNull(root.verifiedAt ?? root.updatedAt ?? policyRecord.updatedAt),
  };
}
