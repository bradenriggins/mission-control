import type { AutonomyPolicy } from "./autonomy-policy";
import type {
  ActiveRun,
  AgentDefinition,
  AutonomyAgentPolicy,
  AutonomyApprovalRule,
  AutonomyControlAdmission,
  AutonomyControlPolicyFile,
  AutonomyControlPolicyScope,
  AutonomyProjectPolicy,
  DecisionItem,
  Project,
  Task,
} from "./types";

type JsonRecord = Record<string, unknown>;

export interface AutonomyDryRunDecisionItem {
  id: string;
  taskId: string;
  title: string;
  status: AutonomyControlAdmission;
  decision: AutonomyControlAdmission;
  agentId: string | null;
  agent: string | null;
  projectId: string | null;
  project: string | null;
  runtime: "claude" | "codex" | "tandem" | "dual-review" | "unknown";
  scope: string;
  reasons: string[];
  reason: string;
  evidence: string[];
  taskTags: string[];
  createdAt: string;
}

export interface AutonomyDryRunResult {
  mode: AutonomyPolicy["mode"];
  autonomousDispatchArmed: boolean;
  policyEnabled: boolean;
  generatedAt: string;
  summary: {
    total: number;
    eligible: number;
    requiresApproval: number;
    blocked: number;
  };
  decisions: AutonomyDryRunDecisionItem[];
}

export interface EvaluateAutonomyDryRunInput {
  globalMode: AutonomyPolicy;
  policy: AutonomyControlPolicyFile;
  tasks: Task[];
  agents: AgentDefinition[];
  projects: Project[];
  decisions: DecisionItem[];
  activeRuns: ActiveRun[];
  projectCwds: Record<string, string>;
  cwdExists?: (cwd: string) => boolean;
  now?: string;
}

const DEFAULT_PRIVACY_KEYWORDS = [
  "PII",
  "FERPA",
  "student",
  "learner",
  "grade",
  "gradebook",
  "roster",
  "enrollment",
  "submission",
  "SIS",
  "MindTap",
  "Cengage",
];

const HIGH_RISK_KEYWORDS = [
  "production",
  "deploy",
  "restart",
  "credential",
  "secret",
  "payment",
  "refund",
  "legal",
  "contract",
  "FERPA",
  "PII",
  "external",
  "email",
  "student",
];

const VALID_RUNTIMES = new Set(["claude", "codex", "tandem", "dual-review"]);

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function asBoolean(value: unknown, fallback: boolean): boolean {
  return typeof value === "boolean" ? value : fallback;
}

function asString(value: unknown, fallback = ""): string {
  return typeof value === "string" && value.trim() ? value.trim() : fallback;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.map((item) => asString(item)).filter(Boolean);
}

function asScope(value: unknown, fallback: AutonomyControlPolicyScope): AutonomyControlPolicyScope {
  if (value === "none" || value === "assigned" || value === "project" || value === "tagged" || value === "blocked") {
    return value;
  }
  return fallback;
}

function asAdmission(value: unknown, fallback: AutonomyApprovalRule): AutonomyApprovalRule {
  if (value === "eligible" || value === "requires_approval" || value === "blocked") return value;
  return fallback;
}

function asPositiveInteger(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? value : undefined;
}

function normalizeAgentPolicy(value: unknown, fallbackScope: AutonomyControlPolicyScope): AutonomyAgentPolicy {
  const record = isRecord(value) ? value : {};
  const policy: AutonomyAgentPolicy = {
    enabled: asBoolean(record.enabled, fallbackScope !== "none" && fallbackScope !== "blocked"),
    scope: asScope(record.scope, fallbackScope),
    allowedProjectIds: asStringArray(record.allowedProjectIds),
    allowedTags: asStringArray(record.allowedTags),
  };

  const runtimeProfileId = asString(record.runtimeProfileId);
  const toolProfileId = asString(record.toolProfileId);
  const maxParallelTasks = asPositiveInteger(record.maxParallelTasks);
  if (runtimeProfileId) policy.runtimeProfileId = runtimeProfileId;
  if (toolProfileId) policy.toolProfileId = toolProfileId;
  if (typeof record.requireDualReview === "boolean") policy.requireDualReview = record.requireDualReview;
  if (maxParallelTasks) policy.maxParallelTasks = maxParallelTasks;
  return policy;
}

function normalizeProjectPolicy(value: unknown, fallbackScope: AutonomyControlPolicyScope): AutonomyProjectPolicy {
  const record = isRecord(value) ? value : {};
  const approvalRequirement = record.approvalRequirement === "always" || record.approvalRequirement === "privacy-risk" || record.approvalRequirement === "high-risk" || record.approvalRequirement === "none"
    ? record.approvalRequirement
    : "privacy-risk";

  return {
    enabled: asBoolean(record.enabled, fallbackScope !== "none" && fallbackScope !== "blocked"),
    scope: asScope(record.scope, fallbackScope),
    allowedAgentIds: asStringArray(record.allowedAgentIds),
    requiredTags: asStringArray(record.requiredTags),
    approvalRequirement,
  };
}

function normalizeRecord<T>(value: unknown, normalize: (item: unknown) => T): Record<string, T> {
  const record = isRecord(value) ? value : {};
  return Object.fromEntries(
    Object.entries(record)
      .map(([key, item]) => [key.trim(), normalize(item)] as const)
      .filter(([key]) => Boolean(key)),
  );
}

export function createDefaultAutonomyControlPolicy(): AutonomyControlPolicyFile {
  return {
    version: 1,
    enabled: false,
    defaultScope: "none",
    agentPolicies: {},
    projectPolicies: {},
    runtimeProfiles: {
      "read-only-review": { runtime: "claude", requireDualReview: false, maxParallelTasks: 1 },
      "code-dual-review": { runtime: "dual-review", requireDualReview: true, maxParallelTasks: 1 },
      "tandem-analysis": { runtime: "tandem", requireDualReview: true, maxParallelTasks: 1 },
    },
    toolProfiles: {
      "dry-run-only": {
        allowedTools: ["read", "search", "status", "test"],
        forbiddenTools: ["write", "deploy", "restart", "credentials", "external-send"],
        bashAllowed: false,
        externalWriteAllowed: false,
      },
    },
    approvals: {
      privacyRisk: "requires_approval",
      unknownRuntime: "requires_approval",
      toolProfileViolation: "blocked",
    },
    privacy: { keywords: DEFAULT_PRIVACY_KEYWORDS },
    updatedAt: null,
    updatedBy: null,
  };
}

export function normalizeAutonomyControlPolicy(value: unknown): AutonomyControlPolicyFile {
  const defaults = createDefaultAutonomyControlPolicy();
  const record = isRecord(value) ? value : {};
  const defaultScope = asScope(record.defaultScope, defaults.defaultScope);
  const approvals = isRecord(record.approvals) ? record.approvals : {};
  const privacy = isRecord(record.privacy) ? record.privacy : {};
  const privacyKeywords = asStringArray(privacy.keywords);

  return {
    version: 1,
    enabled: asBoolean(record.enabled, false),
    defaultScope,
    agentPolicies: normalizeRecord(record.agentPolicies, (item) => normalizeAgentPolicy(item, defaultScope)),
    projectPolicies: normalizeRecord(record.projectPolicies, (item) => normalizeProjectPolicy(item, defaultScope)),
    runtimeProfiles: isRecord(record.runtimeProfiles)
      ? { ...defaults.runtimeProfiles, ...(record.runtimeProfiles as AutonomyControlPolicyFile["runtimeProfiles"]) }
      : defaults.runtimeProfiles,
    toolProfiles: isRecord(record.toolProfiles)
      ? { ...defaults.toolProfiles, ...(record.toolProfiles as AutonomyControlPolicyFile["toolProfiles"]) }
      : defaults.toolProfiles,
    approvals: {
      privacyRisk: asAdmission(approvals.privacyRisk, defaults.approvals.privacyRisk),
      unknownRuntime: asAdmission(approvals.unknownRuntime, defaults.approvals.unknownRuntime),
      toolProfileViolation: asAdmission(approvals.toolProfileViolation, defaults.approvals.toolProfileViolation),
    },
    privacy: { keywords: privacyKeywords.length > 0 ? privacyKeywords : defaults.privacy.keywords },
    updatedAt: typeof record.updatedAt === "string" ? record.updatedAt : null,
    updatedBy: typeof record.updatedBy === "string" ? record.updatedBy : null,
  };
}

export function getAutonomyActivationProblems(policy: AutonomyControlPolicyFile): string[] {
  const problems: string[] = [];
  const enabledAgentPolicies = Object.values(policy.agentPolicies).filter(
    (item) => item.enabled && item.scope !== "none" && item.scope !== "blocked",
  );
  const enabledProjectPolicies = Object.values(policy.projectPolicies).filter(
    (item) => item.enabled && item.scope !== "none" && item.scope !== "blocked",
  );

  if (policy.defaultScope !== "none") problems.push("default_scope_must_remain_none");
  if (enabledAgentPolicies.length === 0) problems.push("no_enabled_agent_policy");
  if (enabledProjectPolicies.length === 0) problems.push("no_enabled_project_policy");

  for (const agentPolicy of enabledAgentPolicies) {
    const toolProfile = agentPolicy.toolProfileId ? policy.toolProfiles[agentPolicy.toolProfileId] : null;
    if (toolProfile?.externalWriteAllowed) problems.push(`tool_profile_external_write:${agentPolicy.toolProfileId}`);
    if (toolProfile?.bashAllowed) problems.push(`tool_profile_bash_allowed:${agentPolicy.toolProfileId}`);
    if (agentPolicy.maxParallelTasks && agentPolicy.maxParallelTasks > 1) problems.push("agent_parallelism_above_one");
  }

  return [...new Set(problems)];
}


export function evaluateAutonomyDryRun(input: EvaluateAutonomyDryRunInput): AutonomyDryRunResult {
  const now = input.now ?? new Date().toISOString();
  const cwdExists = input.cwdExists ?? (() => true);
  const agentsById = new Map(input.agents.map((agent) => [agent.id, agent]));
  const projectsById = new Map(input.projects.map((project) => [project.id, project]));
  const tasksById = new Map(input.tasks.map((task) => [task.id, task]));
  const activeTaskIds = new Set(input.activeRuns.filter((run) => run.status === "running").map((run) => run.taskId));
  const pendingDecisionTaskIds = new Set(input.decisions.filter((decision) => decision.status === "pending" && decision.taskId).map((decision) => decision.taskId as string));

  const decisions = input.tasks.map((task) => {
    const blocking: string[] = [];
    const approvals: string[] = [];
    const evidence: string[] = [];
    const agent = task.assignedTo ? agentsById.get(task.assignedTo) ?? null : null;
    const project = task.projectId ? projectsById.get(task.projectId) ?? null : null;
    const agentPolicy = agent ? input.policy.agentPolicies[agent.id] ?? normalizeAgentPolicy(null, input.policy.defaultScope) : null;
    const projectPolicy = project ? input.policy.projectPolicies[project.id] ?? normalizeProjectPolicy(null, input.policy.defaultScope) : null;
    const runtime = resolveRuntime(task, agent);
    const privacyRisk = hasKeywordRisk(task, input.policy.privacy.keywords);
    const highRisk = hasKeywordRisk(task, HIGH_RISK_KEYWORDS);

    if (!input.globalMode.allowsDaemonDispatch) blocking.push("autonomy_mode_disallows_dispatch");
    if (!input.policy.enabled) blocking.push("policy_disabled");
    if (task.deletedAt) blocking.push("task_deleted");
    if (task.kanban === "done") blocking.push("task_already_done");
    if (activeTaskIds.has(task.id)) blocking.push("task_already_running");
    if (pendingDecisionTaskIds.has(task.id)) approvals.push("pending_owner_decision");
    if (task.blockedBy.some((id) => !isTaskComplete(tasksById.get(id)))) blocking.push("blocked_by_incomplete_dependencies");
    if (!task.assignedTo || task.assignedTo === "me") blocking.push("no_autonomous_agent_assigned");
    if (task.assignedTo && !agent) blocking.push("assigned_agent_missing");
    if (agent && agent.status !== "active") blocking.push("assigned_agent_inactive");
    if (!task.projectId) blocking.push("project_scope_missing");
    if (task.projectId && !project) blocking.push("project_missing");
    if (project && (project.status !== "active" || project.deletedAt)) blocking.push("project_inactive_or_deleted");

    if (task.projectId) {
      const cwd = input.projectCwds[task.projectId];
      if (!cwd) blocking.push("project_cwd_unmapped");
      else if (!cwdExists(cwd)) blocking.push("project_cwd_missing");
      else evidence.push(`cwd:${cwd}`);
    }

    if (agent && agentPolicy) evaluateAgentPolicy(task, agentPolicy, blocking, approvals, evidence);
    if (project && agent && projectPolicy) evaluateProjectPolicy(task, agent.id, projectPolicy, privacyRisk, highRisk, blocking, approvals, evidence);

    if (privacyRisk) applyApprovalRule(input.policy.approvals.privacyRisk, "privacy_risk", blocking, approvals);
    if (runtime === "unknown") applyApprovalRule(input.policy.approvals.unknownRuntime, "unknown_runtime", blocking, approvals);
    if (agentPolicy?.requireDualReview && runtime !== "dual-review" && runtime !== "tandem") approvals.push("dual_review_required");

    const status: AutonomyControlAdmission = blocking.length > 0 ? "blocked" : approvals.length > 0 ? "requires_approval" : "eligible";
    const reasons = status === "blocked" ? blocking : approvals;

    return {
      id: `${task.id}:${status}`,
      taskId: task.id,
      title: task.title,
      status,
      decision: status,
      agentId: agent?.id ?? task.assignedTo,
      agent: agent?.name ?? task.assignedTo,
      projectId: project?.id ?? task.projectId,
      project: project?.name ?? task.projectId,
      runtime,
      scope: agentPolicy?.scope ?? input.policy.defaultScope,
      reasons,
      reason: reasons[0] ?? "eligible_for_current_policy",
      evidence,
      taskTags: task.tags,
      createdAt: now,
    };
  });

  return {
    mode: input.globalMode.mode,
    autonomousDispatchArmed: input.policy.enabled && input.globalMode.allowsDaemonDispatch,
    policyEnabled: input.policy.enabled,
    generatedAt: now,
    summary: {
      total: decisions.length,
      eligible: decisions.filter((item) => item.status === "eligible").length,
      requiresApproval: decisions.filter((item) => item.status === "requires_approval").length,
      blocked: decisions.filter((item) => item.status === "blocked").length,
    },
    decisions,
  };
}

function evaluateAgentPolicy(
  task: Task,
  policy: AutonomyAgentPolicy,
  blocking: string[],
  approvals: string[],
  evidence: string[],
): void {
  if (!policy.enabled) blocking.push("agent_policy_disabled");
  if (policy.scope === "none" || policy.scope === "blocked") blocking.push("agent_scope_blocked");
  if (policy.allowedProjectIds && policy.allowedProjectIds.length > 0 && (!task.projectId || !policy.allowedProjectIds.includes(task.projectId))) {
    blocking.push("agent_project_scope_mismatch");
  }
  if (policy.allowedTags && policy.allowedTags.length > 0 && !intersects(task.tags, policy.allowedTags)) {
    blocking.push("agent_tag_scope_mismatch");
  }
  if (policy.maxParallelTasks) evidence.push(`agent_max_parallel:${policy.maxParallelTasks}`);
  if (policy.toolProfileId) evidence.push(`tool_profile:${policy.toolProfileId}`);
  if (policy.requireDualReview) approvals.push("agent_policy_requires_dual_review");
}

function evaluateProjectPolicy(
  task: Task,
  agentId: string,
  policy: AutonomyProjectPolicy,
  privacyRisk: boolean,
  highRisk: boolean,
  blocking: string[],
  approvals: string[],
  evidence: string[],
): void {
  if (!policy.enabled) blocking.push("project_policy_disabled");
  if (policy.scope === "none" || policy.scope === "blocked") blocking.push("project_scope_blocked");
  if (policy.allowedAgentIds && policy.allowedAgentIds.length > 0 && !policy.allowedAgentIds.includes(agentId)) {
    blocking.push("project_agent_scope_mismatch");
  }
  if (policy.requiredTags && policy.requiredTags.length > 0 && !intersects(task.tags, policy.requiredTags)) {
    blocking.push("project_required_tag_missing");
  }
  if (policy.approvalRequirement === "always") approvals.push("project_requires_owner_approval");
  if (policy.approvalRequirement === "privacy-risk" && privacyRisk) approvals.push("project_privacy_approval_required");
  if (policy.approvalRequirement === "high-risk" && highRisk) approvals.push("project_high_risk_approval_required");
  evidence.push(`project_policy:${policy.scope}`);
}

function applyApprovalRule(
  rule: AutonomyApprovalRule,
  reason: string,
  blocking: string[],
  approvals: string[],
): void {
  if (rule === "blocked") blocking.push(reason);
  if (rule === "requires_approval") approvals.push(reason);
}

function resolveRuntime(task: Task, agent: AgentDefinition | null): AutonomyDryRunDecisionItem["runtime"] {
  const runtime = task.runtime ?? agent?.preferredRuntime ?? "claude";
  return VALID_RUNTIMES.has(runtime) ? runtime : "unknown";
}

function isTaskComplete(task: Task | undefined): boolean {
  return Boolean(task && !task.deletedAt && task.kanban === "done");
}

function hasKeywordRisk(task: Task, keywords: string[]): boolean {
  const haystack = [
    task.title,
    task.description,
    task.notes,
    ...task.tags,
    ...task.acceptanceCriteria,
  ].join(" ").toLowerCase();

  return keywords.some((keyword) => {
    const needle = keyword.toLowerCase().trim();
    return needle.length > 0 && haystack.includes(needle);
  });
}

function intersects(left: string[], right: string[]): boolean {
  const set = new Set(left);
  return right.some((item) => set.has(item));
}
