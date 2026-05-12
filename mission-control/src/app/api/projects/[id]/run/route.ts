import { NextResponse } from "next/server";
import { spawn } from "child_process";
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

interface TaskEntry {
  id: string;
  title: string;
  assignedTo: string | null;
  kanban: string;
  projectId: string | null;
  blockedBy?: string[];
  deletedAt?: string | null;
}

interface RunEntry {
  id: string;
  taskId: string;
  pid: number;
  status: string;
}

interface MissionEntry {
  id: string;
  projectId: string;
  status: string;
  startedAt: string;
  stoppedAt: string | null;
  completedAt: string | null;
  lastTaskCompletedAt: string | null;
  totalTasks: number;
  completedTasks: number;
  failedTasks: number;
  skippedTasks: number;
  taskHistory: unknown[];
  loopDetection: { taskAttempts: Record<string, number>; taskErrors: Record<string, string[]> };
}

interface DecisionEntry {
  taskId: string | null;
  status: string;
}

interface LaunchPlan {
  missionId: string;
  projectId: string;
  tasksToLaunch: string[];
  skipped: string[];
  queued: string[];
  total: number;
  dispatchable: number;
  agentTeams: boolean;
}

function isProcessAlive(pid: number): boolean {
  if (pid <= 0) return true;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id: projectId } = await params;
  const missionsPath = path.join(DATA_DIR, "missions.json");
  const tasksPath = path.join(DATA_DIR, "tasks.json");
  const decisionsPath = path.join(DATA_DIR, "decisions.json");
  const runsPath = path.join(DATA_DIR, "active-runs.json");
  const configPath = path.join(DATA_DIR, "daemon-config.json");

  let failure: { body: Record<string, unknown>; status: number } | null = null;
  const plan = await withDataWriteLock(missionsPath, async (): Promise<LaunchPlan | null> => {
    const missionsData = readJSON<{ missions: MissionEntry[] }>(missionsPath) ?? { missions: [] };
    const activeMission = missionsData.missions.find(
      (m) => m.projectId === projectId && m.status === "running"
    );
    if (activeMission) {
      failure = { body: { error: "Mission already running for this project", missionId: activeMission.id }, status: 409 };
      return null;
    }

    const tasksData = readJSON<{ tasks: TaskEntry[] }>(tasksPath);
    if (!tasksData) {
      failure = { body: { error: "Could not read tasks" }, status: 500 };
      return null;
    }

    const eligible = tasksData.tasks.filter(
      (t) =>
        t.projectId === projectId &&
        t.kanban !== "done" &&
        t.assignedTo &&
        t.assignedTo !== "me" &&
        !t.deletedAt
    );

    if (eligible.length === 0) {
      failure = { body: { error: "No eligible tasks to run in this project" }, status: 400 };
      return null;
    }

    const allTasks = tasksData.tasks;
    const decisionsData = readJSON<{ decisions: DecisionEntry[] }>(decisionsPath);
    const pendingDecisionTaskIds = new Set(
      (decisionsData?.decisions ?? [])
        .filter((d) => d.status === "pending" && d.taskId)
        .map((d) => d.taskId as string)
    );

    const dispatchable = eligible.filter((t) => {
      if (t.blockedBy && t.blockedBy.length > 0) {
        const allDone = t.blockedBy.every((depId) => {
          const dep = allTasks.find((d) => d.id === depId);
          return dep?.kanban === "done";
        });
        if (!allDone) return false;
      }
      return !pendingDecisionTaskIds.has(t.id);
    });

    const runsData = readJSON<{ runs: RunEntry[] }>(runsPath);
    const liveRunningTaskIds = new Set<string>();
    let liveRunningCount = 0;
    for (const run of runsData?.runs ?? []) {
      if (run.status === "running" && isProcessAlive(run.pid)) {
        liveRunningTaskIds.add(run.taskId);
        liveRunningCount++;
      }
    }

    const toRun = dispatchable.filter((t) => !liveRunningTaskIds.has(t.id));
    const skipped = dispatchable.filter((t) => liveRunningTaskIds.has(t.id));
    const configData = readJSON<{
      concurrency?: { maxParallelAgents?: number };
      execution?: { agentTeams?: boolean };
    }>(configPath);
    const maxParallel = configData?.concurrency?.maxParallelAgents ?? 3;
    const agentTeams = configData?.execution?.agentTeams ?? false;
    const slotsAvailable = Math.max(0, maxParallel - liveRunningCount);
    const tasksToLaunch = toRun.slice(0, slotsAvailable);
    const queued = toRun.slice(slotsAvailable);

    const missionId = `mission_${Date.now()}`;
    missionsData.missions.push({
      id: missionId,
      projectId,
      status: "running",
      startedAt: new Date().toISOString(),
      stoppedAt: null,
      completedAt: null,
      lastTaskCompletedAt: null,
      totalTasks: eligible.length,
      completedTasks: 0,
      failedTasks: 0,
      skippedTasks: eligible.length - dispatchable.length,
      taskHistory: [],
      loopDetection: { taskAttempts: {}, taskErrors: {} },
    });
    await atomicWriteJsonFile(missionsPath, missionsData);

    return {
      missionId,
      projectId,
      tasksToLaunch: tasksToLaunch.map((t) => t.id),
      skipped: skipped.map((t) => t.id),
      queued: queued.map((t) => t.id),
      total: eligible.length,
      dispatchable: dispatchable.length,
      agentTeams,
    };
  });

  const routeFailure = failure as { body: Record<string, unknown>; status: number } | null;
  if (routeFailure) {
    return NextResponse.json(routeFailure.body, { status: routeFailure.status });
  }
  if (!plan) {
    return NextResponse.json({ error: "Could not create mission" }, { status: 500 });
  }

  const cwd = process.cwd();
  const scriptPath = path.resolve(cwd, "scripts", "daemon", "run-task.ts");
  const launched: string[] = [];

  for (const taskId of plan.tasksToLaunch) {
    const args = [
      "--import", "tsx",
      scriptPath,
      taskId,
      "--source", "project-run",
      "--mission", plan.missionId,
    ];
    if (plan.agentTeams) {
      args.push("--agent-teams");
    }

    try {
      const child = spawn(process.execPath, args, {
        cwd,
        detached: true,
        stdio: "ignore",
        shell: false,
      });
      child.unref();
      launched.push(taskId);
    } catch {
      // Skip this task on spawn failure; others may still succeed.
    }
  }

  return NextResponse.json({
    missionId: plan.missionId,
    projectId: plan.projectId,
    launched,
    skipped: plan.skipped,
    queued: plan.queued,
    total: plan.total,
    dispatchable: plan.dispatchable,
  });
}
