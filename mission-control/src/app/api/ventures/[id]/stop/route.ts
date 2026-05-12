import { NextResponse } from "next/server";
import { readFileSync, existsSync } from "fs";
import path from "path";
import { atomicWriteJsonFile, withDataWriteLock } from "@/lib/data";

const DATA_DIR = path.resolve(process.cwd(), "data");

function readJSON<T>(file: string): T | null {
  try {
    if (!existsSync(file)) return null;
    return JSON.parse(readFileSync(file, "utf-8")) as T;
  } catch {
    return null;
  }
}

interface RunEntry {
  id: string;
  taskId: string;
  projectId: string | null;
  missionId: string | null;
  pid: number;
  status: string;
  completedAt: string | null;
  error: string | null;
}

interface MissionEntry {
  id: string;
  projectId: string;
  status: string;
  stoppedAt: string | null;
}

interface TaskEntry {
  id: string;
  kanban: string;
  updatedAt: string;
}

interface StopPlan {
  missionId: string;
  runs: Array<{ taskId: string; pid: number }>;
}

async function killProcess(pid: number): Promise<boolean> {
  if (pid <= 0) return false;
  try {
    const treeKill = (await import("tree-kill")).default;
    return new Promise((resolve) => {
      treeKill(pid, "SIGTERM", (err?: Error) => {
        resolve(!err);
      });
    });
  } catch {
    try {
      process.kill(pid, "SIGTERM");
      return true;
    } catch {
      return false;
    }
  }
}

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: projectId } = await params;
  const now = new Date().toISOString();
  const missionsPath = path.join(DATA_DIR, "missions.json");
  const runsPath = path.join(DATA_DIR, "active-runs.json");
  const tasksPath = path.join(DATA_DIR, "tasks.json");

  let failure: { body: Record<string, unknown>; status: number } | null = null;
  const plan = await withDataWriteLock(runsPath, async (): Promise<StopPlan | null> => {
    const missionsData = readJSON<{ missions: MissionEntry[] }>(missionsPath);
    if (!missionsData) {
      failure = { body: { error: "No missions data" }, status: 404 };
      return null;
    }

    const mission = missionsData.missions.find(
      (m) => m.projectId === projectId && (m.status === "running" || m.status === "stalled")
    );
    if (!mission) {
      failure = { body: { error: "No running mission for this project" }, status: 404 };
      return null;
    }

    const runsData = readJSON<{ runs: RunEntry[] }>(runsPath) ?? { runs: [] };
    const runningRuns = runsData.runs.filter(
      (r) =>
        r.status === "running" &&
        (r.projectId === projectId || r.missionId === mission.id)
    );

    for (const run of runningRuns) {
      run.status = "stopped";
      run.completedAt = now;
      run.error = "Stopped by user";
    }
    await atomicWriteJsonFile(runsPath, runsData);

    mission.status = "stopped";
    mission.stoppedAt = now;
    await atomicWriteJsonFile(missionsPath, missionsData);

    const tasksData = readJSON<{ tasks: TaskEntry[] }>(tasksPath);
    if (tasksData) {
      const stoppedTaskIds = new Set(runningRuns.map((r) => r.taskId));
      for (const task of tasksData.tasks) {
        if (stoppedTaskIds.has(task.id) && task.kanban === "in-progress") {
          task.kanban = "not-started";
          task.updatedAt = now;
        }
      }
      await atomicWriteJsonFile(tasksPath, tasksData);
    }

    return {
      missionId: mission.id,
      runs: runningRuns.map((r) => ({ taskId: r.taskId, pid: r.pid })),
    };
  });

  const routeFailure = failure as { body: Record<string, unknown>; status: number } | null;
  if (routeFailure) {
    return NextResponse.json(routeFailure.body, { status: routeFailure.status });
  }
  if (!plan) {
    return NextResponse.json({ error: "Could not stop mission" }, { status: 500 });
  }

  const killed: string[] = [];
  for (const run of plan.runs) {
    const success = await killProcess(run.pid);
    if (success) killed.push(run.taskId);
  }

  return NextResponse.json({
    missionId: plan.missionId,
    killed: killed.length,
    tasksStopped: plan.runs.length,
  });
}
