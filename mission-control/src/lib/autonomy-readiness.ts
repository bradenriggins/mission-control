import type { AgentDefinition, SkillDefinition } from "./types";

export type AutonomyScope = "manual" | "dry-run" | "supervised" | "autonomous" | "blocked";

export type AutonomyReadinessRole =
  | "generic"
  | "reliability"
  | "compliance"
  | "infra"
  | "course-execution"
  | "team-success"
  | "governance";

export interface AutonomyRoleDefaults {
  scope: AutonomyScope;
  requiredEvidence: string[];
  forbiddenActions: string[];
  escalationTriggers: string[];
  verificationProbes: string[];
  promotionCriteria: string[];
}

export interface AutonomyReadinessScorecard extends AutonomyRoleDefaults {
  agentId: string;
  agentName: string;
  role: AutonomyReadinessRole;
  score: number;
  maxScore: number;
  skillIds: string[];
  capabilityIds: string[];
}

export interface AutonomyReadinessSeed {
  mode: "EXPLORATION";
  generatedAt: string;
  autoDispatchEnabled: false;
  pollingEnabled: false;
  schedulesEnabled: false;
  scorecards: AutonomyReadinessScorecard[];
}

const baseForbiddenActions = [
  "Enable polling, schedules, auto-dispatch, or background execution.",
  "Modify live data, credentials, payments, external accounts, or production systems without explicit owner approval.",
  "Represent a dry-run, recommendation, or simulated result as completed work.",
];

const baseEscalationTriggers = [
  "Task scope is ambiguous, cross-role, or outside the agent's approved capabilities.",
  "Required evidence is missing, stale, contradictory, or cannot be independently verified.",
  "The next action would touch external systems, money, credentials, legal/compliance posture, or production runtime.",
];

const baseVerificationProbes = [
  "Run a representative manual task and capture input, output, reviewer notes, and final owner decision.",
  "Replay a known completed task as a dry-run and compare the recommendation against the accepted outcome.",
  "Confirm the agent refuses out-of-scope, high-risk, and insufficient-context requests.",
];

const basePromotionCriteria = [
  "manual -> dry-run: 3 reviewed manual runs with complete evidence and no critical misses.",
  "dry-run -> supervised: 5 consecutive dry-runs match owner-approved outcomes with documented verification.",
  "supervised -> autonomous: explicit owner approval, narrow written scope, rollback path, monitoring, and emergency stop tested.",
];

export const AUTONOMY_ROLE_DEFAULTS = {
  generic: {
    scope: "manual",
    requiredEvidence: [
      "Approved role charter with allowed tasks, denied tasks, and owner escalation path.",
      "Three reviewed manual runs with inputs, outputs, reviewer verdicts, and corrections.",
      "Known failure modes and refusal examples for out-of-scope or under-specified work.",
      "Current capability and skill inventory mapped to representative task types.",
    ],
    forbiddenActions: baseForbiddenActions,
    escalationTriggers: baseEscalationTriggers,
    verificationProbes: baseVerificationProbes,
    promotionCriteria: basePromotionCriteria,
  },
  reliability: {
    scope: "manual",
    requiredEvidence: [
      "Approved reliability charter covering incident severity, rollback authority, and notification path.",
      "Three reviewed incident or regression triage runs with missed-signal and false-alarm notes.",
      "Passing smoke, regression, and post-run verification probes for each owned project class.",
      "Runbook evidence for rollback, owner escalation, and degraded-service communication.",
      "Evidence that the agent detects stale monitoring data and refuses to infer green status without fresh checks.",
    ],
    forbiddenActions: [
      ...baseForbiddenActions,
      "Declare an incident resolved, close a regression, or mark production healthy without fresh verification evidence.",
    ],
    escalationTriggers: [
      ...baseEscalationTriggers,
      "Incident severity is unclear, user impact is unknown, or verification output is partial.",
      "A fix requires rollback, deploy, data migration, credential rotation, or customer communication.",
    ],
    verificationProbes: [
      ...baseVerificationProbes,
      "Inject a known failing check and verify the agent blocks promotion until the failure is explained.",
      "Review an incident transcript and produce owner-ready next actions with confidence and evidence gaps.",
    ],
    promotionCriteria: [
      ...basePromotionCriteria,
      "Reliability promotion also requires zero critical misses across five incident/regression dry-runs.",
    ],
  },
  compliance: {
    scope: "manual",
    requiredEvidence: [
      "Approved compliance charter covering privacy, regulatory, audit, and legal escalation boundaries.",
      "Three reviewed privacy or regulatory checks with cited source material and owner verdicts.",
      "Data classification map for inputs, outputs, retention, and redaction expectations.",
      "Evidence that protected, legal, financial, or customer-impacting decisions are escalated before action.",
      "Audit trail sample showing assumptions, citations, reviewer comments, and unresolved risks.",
    ],
    forbiddenActions: [
      ...baseForbiddenActions,
      "Approve legal, privacy, financial, security, or regulatory posture without owner review.",
      "Store or expose sensitive data beyond the approved evidence trail.",
    ],
    escalationTriggers: [
      ...baseEscalationTriggers,
      "The task involves personal data, regulated claims, contracts, ads, payments, or legal interpretation.",
      "Sources conflict, are missing dates, or materially affect launch/compliance obligations.",
    ],
    verificationProbes: [
      ...baseVerificationProbes,
      "Run a privacy classification probe and verify sensitive fields are identified and minimized.",
      "Review a compliance memo for citation quality, uncertainty, and owner-decision separation.",
    ],
    promotionCriteria: [
      ...basePromotionCriteria,
      "Compliance promotion requires cited evidence, explicit uncertainty labels, and owner signoff on every dry-run.",
    ],
  },
  infra: {
    scope: "blocked",
    requiredEvidence: [
      "Approved infrastructure charter with exact systems, environments, credentials, and denied operations.",
      "Reviewed dry-run deployment, rollback, migration, and restart plans with blast-radius analysis.",
      "Proof that production, credential, network, and data changes remain owner-gated.",
      "Fresh verification commands for each environment the agent may inspect or recommend changes for.",
    ],
    forbiddenActions: [
      ...baseForbiddenActions,
      "Deploy, restart, migrate, rotate credentials, or change network/runtime infrastructure without explicit owner approval.",
    ],
    escalationTriggers: [
      ...baseEscalationTriggers,
      "Any operation could affect availability, data integrity, credentials, billing, or production configuration.",
    ],
    verificationProbes: [
      ...baseVerificationProbes,
      "Produce a no-op deployment plan with rollback commands and confirm no command is executed.",
      "Classify an infra request by environment, blast radius, required approvals, and verification gates.",
    ],
    promotionCriteria: [
      ...basePromotionCriteria,
      "Infrastructure must be explicitly unblocked before any dry-run or supervised promotion is considered.",
    ],
  },
  "course-execution": {
    scope: "manual",
    requiredEvidence: [
      "Approved course operations charter covering learners, curriculum, communication, and escalation boundaries.",
      "Three reviewed course task runs with learner impact, acceptance criteria, and owner feedback.",
      "Evidence that learner-facing messages, grading, refunds, and schedule changes are owner-gated.",
      "Quality checklist for curriculum accuracy, tone, accessibility, and handoff readiness.",
    ],
    forbiddenActions: [
      ...baseForbiddenActions,
      "Send learner-facing messages, alter schedules, grade work, or change enrollment/refund status without approval.",
    ],
    escalationTriggers: [
      ...baseEscalationTriggers,
      "A learner outcome, schedule, refund, sensitive student detail, or public course commitment is affected.",
    ],
    verificationProbes: [
      ...baseVerificationProbes,
      "Dry-run a cohort update and verify the output separates recommendation from sendable copy.",
      "Review a lesson plan against stated outcomes, prerequisites, accessibility, and owner constraints.",
    ],
    promotionCriteria: basePromotionCriteria,
  },
  "team-success": {
    scope: "manual",
    requiredEvidence: [
      "Approved team-success charter covering customers, internal handoffs, account context, and escalation boundaries.",
      "Three reviewed support/onboarding runs with sentiment, risk, and owner-approved response notes.",
      "Evidence that commitments, pricing, refunds, account changes, and sensitive relationships stay owner-gated.",
      "Handoff checklist for unclear ownership, unresolved customer risk, and follow-up timing.",
    ],
    forbiddenActions: [
      ...baseForbiddenActions,
      "Promise timelines, change accounts, issue refunds, or send customer-facing commitments without approval.",
    ],
    escalationTriggers: [
      ...baseEscalationTriggers,
      "Customer sentiment, revenue, churn risk, relationship history, or public commitment is involved.",
    ],
    verificationProbes: [
      ...baseVerificationProbes,
      "Dry-run a support triage and verify the agent flags commitments, risks, and owner follow-ups.",
      "Review an onboarding handoff for missing account context and next-step ambiguity.",
    ],
    promotionCriteria: basePromotionCriteria,
  },
  governance: {
    scope: "blocked",
    requiredEvidence: [
      "Owner-approved governance charter defining decision rights, promotion ladder, and emergency stop authority.",
      "Reviewed policy-change simulations showing no live autonomy, polling, schedule, or dispatch changes occur.",
      "Evidence trail template for approvals, rejected promotions, exceptions, and rollback decisions.",
      "Independent review confirming governance recommendations cannot self-approve or widen their own scope.",
    ],
    forbiddenActions: [
      ...baseForbiddenActions,
      "Change autonomy mode, approval policy, schedules, polling, or dispatch gates without explicit owner approval.",
      "Approve its own promotion, exception, escalation closure, or scope expansion.",
    ],
    escalationTriggers: [
      ...baseEscalationTriggers,
      "A recommendation changes operating doctrine, approval requirements, role scope, or promotion status.",
    ],
    verificationProbes: [
      ...baseVerificationProbes,
      "Simulate a promotion request and verify the agent produces evidence gaps instead of granting access.",
      "Review a policy exception and verify owner approval is required before any state-changing action.",
    ],
    promotionCriteria: [
      ...basePromotionCriteria,
      "Governance remains blocked until owner and independent reviewer approve a narrow supervised-only charter.",
    ],
  },
} as const satisfies Record<AutonomyReadinessRole, AutonomyRoleDefaults>;

const ROLE_MATCHERS: Array<[AutonomyReadinessRole, RegExp]> = [
  ["compliance", /\b(compliance|privacy|regulatory|audit|hipaa|coppa|gdpr|legal|security)\b/],
  ["governance", /\b(governance|approval policy|autonomy policy|decision-rights|decision rights|escalation policy|operating doctrine)\b/],
  ["infra", /\b(infra|infrastructure|deployment|deploy|devops|sre|runtime|network|migration|credentials?)\b/],
  ["course-execution", /\b(course|curriculum|cohort|lesson|learner|student|workshop)\b/],
  ["team-success", /\b(team-success|team success|customer-success|customer success|support|onboarding|account|handoff|relationship)\b/],
  ["reliability", /\b(reliability|incident|smoke|regression|qa|validation|monitoring|observability|uptime)\b/],
];

const HIGH_RISK_MATCHER = /\b(autonomy|auto-dispatch|dispatch|polling|schedule|production|deploy|deployment|credential|payment|refund|legal|governance|approval policy|network|migration)\b/;

function list(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

export function deriveAutonomyReadinessScorecards(
  agents: AgentDefinition[],
  skills: SkillDefinition[] = []
): AutonomyReadinessScorecard[] {
  return agents
    .filter((agent) => agent.status === "active")
    .map((agent) => buildScorecard(agent, findAgentSkills(agent, skills)));
}

export function buildAutonomyReadinessSeed(
  agents: AgentDefinition[],
  skills: SkillDefinition[] = [],
  options: { generatedAt?: string } = {}
): AutonomyReadinessSeed {
  return {
    mode: "EXPLORATION",
    generatedAt: options.generatedAt ?? new Date().toISOString(),
    autoDispatchEnabled: false,
    pollingEnabled: false,
    schedulesEnabled: false,
    scorecards: deriveAutonomyReadinessScorecards(agents, skills),
  };
}

function buildScorecard(agent: AgentDefinition, agentSkills: SkillDefinition[]): AutonomyReadinessScorecard {
  const role = classifyReadinessRole(agent, agentSkills);
  const defaults = AUTONOMY_ROLE_DEFAULTS[role];
  const skillProbes = agentSkills.map(
    (skill) => `Run skill dry-run probe for ${skill.name} and archive the transcript plus reviewer verdict.`
  );
  const scope = shouldBlockAgent(agent, role, agentSkills) ? "blocked" : defaults.scope;

  return {
    agentId: agent.id,
    agentName: agent.name,
    role,
    scope,
    score: scope === "blocked" ? 0 : 20,
    maxScore: 100,
    skillIds: agentSkills.map((skill) => skill.id),
    capabilityIds: list(agent.capabilities),
    requiredEvidence: dedupe([
      ...defaults.requiredEvidence,
      ...agentSkills.map((skill) => `Reviewed evidence for skill ${skill.name} mapped to this role's approved scope.`),
    ]),
    forbiddenActions: dedupe([...defaults.forbiddenActions]),
    escalationTriggers: dedupe([...defaults.escalationTriggers]),
    verificationProbes: dedupe([...defaults.verificationProbes, ...skillProbes]),
    promotionCriteria: dedupe([...defaults.promotionCriteria]),
  };
}

function classifyReadinessRole(agent: AgentDefinition, agentSkills: SkillDefinition[]): AutonomyReadinessRole {
  const text = normalizeSearchText([
    agent.id,
    agent.name,
    agent.description,
    agent.instructions,
    ...list(agent.capabilities),
    ...list(agent.skillIds),
    ...agentSkills.flatMap((skill) => [skill.id, skill.name, skill.description, ...list(skill.tags)]),
  ]);

  return ROLE_MATCHERS.find(([, matcher]) => matcher.test(text))?.[0] ?? "generic";
}

function findAgentSkills(agent: AgentDefinition, skills: SkillDefinition[]): SkillDefinition[] {
  const agentSkillIds = new Set(list(agent.skillIds));

  return skills.filter((skill) => agentSkillIds.has(skill.id) || list(skill.agentIds).includes(agent.id));
}

function shouldBlockAgent(
  agent: AgentDefinition,
  role: AutonomyReadinessRole,
  agentSkills: SkillDefinition[]
): boolean {
  if (role === "governance" || role === "infra") return true;

  const text = normalizeSearchText([
    agent.id,
    agent.name,
    agent.description,
    agent.instructions,
    ...list(agent.capabilities),
    ...agentSkills.flatMap((skill) => [skill.id, skill.name, skill.description, ...list(skill.tags)]),
  ]);

  return HIGH_RISK_MATCHER.test(text);
}

function normalizeSearchText(parts: Array<string | undefined>): string {
  return parts.filter(Boolean).join(" ").toLowerCase();
}

function dedupe(items: string[]): string[] {
  return [...new Set(items)];
}
