import { afterEach, describe, expect, it, vi } from "vitest";
import type { AgentDefinition, AutonomyControlPolicyFile, Project, Task } from "@/lib/types";

const now = "2026-05-12T00:00:00.000Z";

const task = (overrides: Partial<Task> = {}): Task => ({
  id: overrides.id ?? "task_1",
  title: overrides.title ?? "Implement backend route",
  description: overrides.description ?? "Build dormant autonomy infrastructure.",
  importance: "important",
  urgency: "urgent",
  kanban: "not-started",
  projectId: "project_1",
  milestoneId: null,
  assignedTo: "developer",
  collaborators: [],
  dailyActions: [],
  subtasks: [],
  blockedBy: [],
  estimatedMinutes: null,
  actualMinutes: null,
  acceptanceCriteria: [],
  comments: [],
  tags: [],
  notes: "",
  dueDate: null,
  createdAt: now,
  updatedAt: now,
  completedAt: null,
  deletedAt: null,
  ...overrides,
});

const agent = (overrides: Partial<AgentDefinition> = {}): AgentDefinition => ({
  id: overrides.id ?? "developer",
  name: overrides.name ?? "Developer",
  icon: "Code",
  description: "Builds software",
  instructions: "",
  capabilities: [],
  skillIds: [],
  status: "active",
  createdAt: now,
  updatedAt: now,
  ...overrides,
});

const project = (overrides: Partial<Project> = {}): Project => ({
  id: overrides.id ?? "project_1",
  name: overrides.name ?? "Mission Control",
  description: "",
  status: "active",
  color: "#3b82f6",
  teamMembers: [],
  createdAt: now,
  tags: [],
  deletedAt: null,
  ...overrides,
});

function policy(overrides: Partial<AutonomyControlPolicyFile> = {}): AutonomyControlPolicyFile {
  return {
    version: 1,
    enabled: true,
    defaultScope: "assigned",
    agentPolicies: { developer: { enabled: true, scope: "assigned" } },
    projectPolicies: { project_1: { enabled: true, scope: "assigned" } },
    runtimeProfiles: {},
    toolProfiles: {},
    approvals: {
      privacyRisk: "requires_approval",
      unknownRuntime: "requires_approval",
      toolProfileViolation: "blocked",
    },
    privacy: { keywords: ["PII", "FERPA", "student", "grade"] },
    updatedAt: null,
    updatedBy: null,
    ...overrides,
  };
}

afterEach(() => {
  vi.resetModules();
  vi.restoreAllMocks();
  vi.doUnmock("fs");
  vi.doUnmock("fs/promises");
  vi.doUnmock("@/lib/data");
  vi.doUnmock("@/lib/autonomy-policy");
  vi.doUnmock("@/lib/owner-guard");
});

describe("autonomy policy data file", () => {
  it("returns a dormant safe default when autonomy-policy.json is missing", async () => {
    vi.doMock("fs/promises", () => ({
      readFile: vi.fn(async () => {
        throw Object.assign(new Error("missing"), { code: "ENOENT" });
      }),
      readdir: vi.fn(),
      unlink: vi.fn(),
      mkdir: vi.fn(),
      open: vi.fn(),
      rename: vi.fn(),
      rm: vi.fn(),
    }));

    const { getAutonomyControlPolicy } = await import("../src/lib/data");
    const result = await getAutonomyControlPolicy();

    expect(result.enabled).toBe(false);
    expect(result.defaultScope).toBe("none");
    expect(result.privacy.keywords).toEqual(expect.arrayContaining(["PII", "FERPA", "student", "grade"]));
  });
});

describe("autonomy dry-run engine", () => {
  it("classifies representative eligible, approval-required, and blocked decisions", async () => {
    const { evaluateAutonomyDryRun } = await import("../src/lib/autonomy-control");
    const result = evaluateAutonomyDryRun({
      globalMode: { mode: "SUPERVISED", allowsDaemonDispatch: true, source: "test" },
      policy: policy(),
      tasks: [
        task({ id: "eligible" }),
        task({ id: "privacy", title: "Review student grade import" }),
        task({ id: "done", kanban: "done" }),
        task({ id: "blocked", blockedBy: ["dep_open"] }),
        task({ id: "dep_open", assignedTo: "me" }),
      ],
      agents: [agent()],
      projects: [project()],
      decisions: [],
      activeRuns: [],
      projectCwds: { project_1: "/opt/mission-control/mission-control" },
      cwdExists: () => true,
    });

    expect(result.decisions.find((item) => item.taskId === "eligible")?.status).toBe("eligible");
    expect(result.decisions.find((item) => item.taskId === "privacy")?.status).toBe("requires_approval");
    expect(result.decisions.find((item) => item.taskId === "done")?.status).toBe("blocked");
    expect(result.decisions.find((item) => item.taskId === "blocked")?.reasons).toContain("blocked_by_incomplete_dependencies");
    expect(result.summary).toMatchObject({ eligible: 1, requiresApproval: 1, blocked: 3 });
  });
});

describe("autonomy API routes", () => {
  it("rejects enabled autonomy in EXPLORATION but saves dormant readiness data", async () => {
    const saveAutonomyControlPolicy = vi.fn(async () => undefined);
    vi.doMock("@/lib/data", () => ({
      getAutonomyControlPolicy: vi.fn(async () => policy({ enabled: false })),
      saveAutonomyControlPolicy,
    }));
    vi.doMock("@/lib/autonomy-policy", () => ({
      readAutonomyPolicy: vi.fn(() => ({ mode: "EXPLORATION", allowsDaemonDispatch: false, source: "test" })),
    }));
    vi.doMock("@/lib/owner-guard", () => ({ requireOwner: vi.fn(async () => null) }));

    const { PUT } = await import("../src/app/api/autonomy/policy/route");
    const enabledResponse = await PUT(new Request("http://test/api/autonomy/policy", {
      method: "PUT",
      body: JSON.stringify({ actor: "me", enabled: true, defaultScope: "assigned" }),
    }));

    expect(enabledResponse.status).toBe(409);
    expect(saveAutonomyControlPolicy).not.toHaveBeenCalled();

    const dormantResponse = await PUT(new Request("http://test/api/autonomy/policy", {
      method: "PUT",
      body: JSON.stringify({ actor: "me", enabled: false, defaultScope: "assigned" }),
    }));

    expect(dormantResponse.status).toBe(200);
    expect(saveAutonomyControlPolicy).toHaveBeenCalledWith(expect.objectContaining({ enabled: false, defaultScope: "assigned" }));
  });

  it("rejects broad activation even when the global mode would allow dispatch", async () => {
    const saveAutonomyControlPolicy = vi.fn(async () => undefined);
    vi.doMock("@/lib/data", () => ({
      getAutonomyControlPolicy: vi.fn(async () => policy({ enabled: false })),
      saveAutonomyControlPolicy,
    }));
    vi.doMock("@/lib/autonomy-policy", () => ({
      readAutonomyPolicy: vi.fn(() => ({ mode: "SUPERVISED", allowsDaemonDispatch: true, source: "test" })),
    }));
    vi.doMock("@/lib/owner-guard", () => ({ requireOwner: vi.fn(async () => null) }));

    const { PUT } = await import("../src/app/api/autonomy/policy/route");
    const response = await PUT(new Request("http://test/api/autonomy/policy", {
      method: "PUT",
      body: JSON.stringify({ actor: "me", enabled: true, defaultScope: "assigned" }),
    }));
    const body = await response.json();

    expect(response.status).toBe(409);
    expect(body.reasons).toContain("default_scope_must_remain_none");
    expect(saveAutonomyControlPolicy).not.toHaveBeenCalled();
  });

  it("GET /api/autonomy/dry-run performs no writes or spawns", async () => {
    const saveAutonomyControlPolicy = vi.fn();
    const mutateAutonomyControlPolicy = vi.fn();
    vi.doMock("@/lib/data", () => ({
      getAutonomyControlPolicy: vi.fn(async () => policy()),
      getTasks: vi.fn(async () => ({ tasks: [task()] })),
      getAgents: vi.fn(async () => ({ agents: [agent()] })),
      getProjects: vi.fn(async () => ({ projects: [project()] })),
      getDecisions: vi.fn(async () => ({ decisions: [] })),
      getActiveRuns: vi.fn(async () => ({ runs: [] })),
      saveAutonomyControlPolicy,
      mutateAutonomyControlPolicy,
    }));
    vi.doMock("@/lib/autonomy-policy", () => ({
      readAutonomyPolicy: vi.fn(() => ({ mode: "SUPERVISED", allowsDaemonDispatch: true, source: "test" })),
    }));
    vi.doMock("fs", () => ({
      existsSync: vi.fn(() => true),
      readFileSync: vi.fn(() => JSON.stringify({ project_1: "/opt/mission-control/mission-control" })),
    }));
    vi.doMock("child_process", () => ({ spawn: vi.fn() }));

    const childProcess = await import("child_process");
    const { GET } = await import("../src/app/api/autonomy/dry-run/route");
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(body.summary.total).toBe(1);
    expect(saveAutonomyControlPolicy).not.toHaveBeenCalled();
    expect(mutateAutonomyControlPolicy).not.toHaveBeenCalled();
    expect(childProcess.spawn).not.toHaveBeenCalled();
  });
});
