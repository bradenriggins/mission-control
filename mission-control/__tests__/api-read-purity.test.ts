import path from "path";
import { describe, afterEach, expect, it, vi } from "vitest";

function mockJsonFiles(files: Record<string, unknown>, writeFileSync = vi.fn()) {
  vi.doMock("fs", () => ({
    existsSync: vi.fn((file: string) => Object.prototype.hasOwnProperty.call(files, path.basename(file))),
    readFileSync: vi.fn((file: string) => JSON.stringify(files[path.basename(file)])),
    writeFileSync,
  }));
  return { writeFileSync };
}

describe("read API purity", () => {
  afterEach(() => {
    vi.resetModules();
    vi.restoreAllMocks();
    vi.doUnmock("fs");
    vi.doUnmock("child_process");
    vi.doUnmock("@/lib/data");
  });

  it("does not write or spawn while reporting stale missions on GET /api/missions", async () => {
    const spawn = vi.fn();
    const { writeFileSync } = mockJsonFiles({
      "missions.json": {
        missions: [
          {
            id: "mission_1",
            projectId: "project_1",
            status: "running",
            startedAt: "2026-05-12T00:00:00.000Z",
            stoppedAt: null,
            completedAt: null,
            lastTaskCompletedAt: "2026-05-12T00:00:00.000Z",
            totalTasks: 1,
            completedTasks: 0,
            failedTasks: 0,
            skippedTasks: 0,
            taskHistory: [],
            loopDetection: { taskAttempts: {}, taskErrors: {} },
          },
        ],
      },
      "active-runs.json": { runs: [] },
    });
    vi.doMock("child_process", () => ({ spawn }));

    const { GET } = await import("../src/app/api/missions/route");
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(writeFileSync).not.toHaveBeenCalled();
    expect(spawn).not.toHaveBeenCalled();
    expect(body.missions[0].status).toBe("running");
    expect(body.meta.staleRunningMissionIds).toEqual(["mission_1"]);
  });

  it("does not mutate active runs while reporting dead processes on GET /api/runs", async () => {
    const mutateActiveRuns = vi.fn();
    vi.doMock("@/lib/data", () => ({
      getActiveRuns: vi.fn(async () => ({
        runs: [
          {
            id: "run_1",
            taskId: "task_1",
            missionId: null,
            pid: 99_999_999,
            status: "running",
          },
        ],
      })),
      mutateActiveRuns,
    }));

    const { GET } = await import("../src/app/api/runs/route");
    const response = await GET();
    const body = await response.json();

    expect(response.status).toBe(200);
    expect(mutateActiveRuns).not.toHaveBeenCalled();
    expect(body.runs[0].status).toBe("running");
    expect(body.meta.deadRunIds).toEqual(["run_1"]);
  });
});
