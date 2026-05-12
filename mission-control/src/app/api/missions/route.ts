import { NextResponse } from "next/server";
import { existsSync, readFileSync } from "fs";
import path from "path";

export const dynamic = "force-dynamic";

const DATA_DIR = path.resolve(process.cwd(), "data");
const GRACE_PERIOD_MS = 30_000;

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
  taskHistory: Array<{
    taskId: string;
    taskTitle: string;
    agentId: string;
    status: string;
    summary: string;
    attempt: number;
  }>;
  loopDetection: { taskAttempts: Record<string, number>; taskErrors: Record<string, string[]> };
}

interface RunEntry {
  id: string;
  taskId: string;
  missionId: string | null;
  pid: number;
  status: string;
}

interface MissionReadMeta {
  staleRunningMissionIds: string[];
  runningWithoutLiveProcessIds: string[];
  deadRunIds: string[];
}

function readJSON<T>(filename: string): T | null {
  try {
    const filePath = path.join(DATA_DIR, filename);
    if (!existsSync(filePath)) return null;
    return JSON.parse(readFileSync(filePath, "utf-8")) as T;
  } catch {
    return null;
  }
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

function emptyMissionReadMeta(): MissionReadMeta {
  return {
    staleRunningMissionIds: [],
    runningWithoutLiveProcessIds: [],
    deadRunIds: [],
  };
}

function computeMissionReadMeta(missions: MissionEntry[]): MissionReadMeta {
  const meta = emptyMissionReadMeta();
  const runsData = readJSON<{ runs: RunEntry[] }>("active-runs.json");
  const allRuns = runsData?.runs ?? [];

  for (const run of allRuns) {
    if (run.status === "running" && run.pid > 0 && !isProcessAlive(run.pid)) {
      meta.deadRunIds.push(run.id);
    }
  }

  for (const mission of missions) {
    if (mission.status !== "running") continue;

    const missionRuns = allRuns.filter(
      (run) => run.missionId === mission.id && run.status === "running",
    );
    const hasLiveProcesses = missionRuns.some((run) => isProcessAlive(run.pid));
    if (hasLiveProcesses) continue;

    meta.runningWithoutLiveProcessIds.push(mission.id);

    if (mission.lastTaskCompletedAt) {
      const elapsed = Date.now() - new Date(mission.lastTaskCompletedAt).getTime();
      if (elapsed < GRACE_PERIOD_MS) continue;
    }

    meta.staleRunningMissionIds.push(mission.id);
  }

  return meta;
}

export async function GET() {
  try {
    const missionsPath = path.join(DATA_DIR, "missions.json");
    if (!existsSync(missionsPath)) {
      return NextResponse.json({
        data: [],
        missions: [],
        meta: { total: 0, returned: 0, ...emptyMissionReadMeta() },
      });
    }

    const data = JSON.parse(readFileSync(missionsPath, "utf-8")) as { missions?: MissionEntry[] };
    const missions = data.missions ?? [];
    const readMeta = computeMissionReadMeta(missions);

    return NextResponse.json({
      data: missions,
      missions,
      meta: { total: missions.length, returned: missions.length, ...readMeta },
    });
  } catch {
    return NextResponse.json({
      data: [],
      missions: [],
      meta: { total: 0, returned: 0, ...emptyMissionReadMeta() },
    });
  }
}
