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
  pid: number;
  status: string;
  completedAt: string | null;
  error: string | null;
}

interface TaskEntry {
  id: string;
  kanban: string;
  updatedAt: string;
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
  const { id: taskId } = await params;
  const now = new Date().toISOString();
  const runsPath = path.join(DATA_DIR, "active-runs.json");
  const tasksPath = path.join(DATA_DIR, "tasks.json");

  let failure: { body: Record<string, unknown>; status: number } | null = null;
  const stopPlan = await withDataWriteLock(runsPath, async (): Promise<{ pid: number } | null> => {
    const runsData = readJSON<{ runs: RunEntry[] }>(runsPath) ?? { runs: [] };
    const runEntry = runsData.runs.find((r) => r.taskId === taskId && r.status === "running");
    if (!runEntry) {
      failure = { body: { error: "Task is not currently running" }, status: 404 };
      return null;
    }

    runEntry.status = "stopped";
    runEntry.completedAt = now;
    runEntry.error = "Stopped by user";
    await atomicWriteJsonFile(runsPath, runsData);

    const tasksData = readJSON<{ tasks: TaskEntry[] }>(tasksPath);
    if (tasksData) {
      const task = tasksData.tasks.find((t) => t.id === taskId);
      if (task && task.kanban === "in-progress") {
        task.kanban = "not-started";
        task.updatedAt = now;
        await atomicWriteJsonFile(tasksPath, tasksData);
      }
    }

    return { pid: runEntry.pid };
  });

  const routeFailure = failure as { body: Record<string, unknown>; status: number } | null;
  if (routeFailure) {
    return NextResponse.json(routeFailure.body, { status: routeFailure.status });
  }
  if (!stopPlan) {
    return NextResponse.json({ error: "Could not stop task" }, { status: 500 });
  }

  const killed = await killProcess(stopPlan.pid);
  return NextResponse.json({ taskId, killed, status: "stopped" });
}
