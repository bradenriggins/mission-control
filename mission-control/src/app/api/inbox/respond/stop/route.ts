import { NextResponse } from "next/server";
import { readFileSync, existsSync } from "fs";
import path from "path";
import { atomicWriteJsonFile, withDataWriteLock } from "@/lib/data";

const RESPOND_RUNS_FILE = path.resolve(process.cwd(), "data", "respond-runs.json");

interface RespondRunEntry {
  id: string;
  messageId: string;
  agentId: string;
  threadSubject: string;
  pid: number;
  status: string;
  continuationIndex: number;
  maxContinuations: number;
  stopped: boolean;
  startedAt: string;
  completedAt: string | null;
  costUsd: number | null;
  numTurns: number | null;
  error: string | null;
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

export async function POST(request: Request) {
  try {
    let body: { messageId?: string; runId?: string };
    try {
      body = await request.json() as { messageId?: string; runId?: string };
    } catch {
      return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
    }

    if (!body.messageId && !body.runId) {
      return NextResponse.json({ error: "messageId or runId is required" }, { status: 400 });
    }
    if (!existsSync(RESPOND_RUNS_FILE)) {
      return NextResponse.json({ error: "No active respond-runs" }, { status: 404 });
    }

    let failure: { body: Record<string, unknown>; status: number } | null = null;
    const stoppedRun = await withDataWriteLock(RESPOND_RUNS_FILE, async (): Promise<{ id: string; pid: number } | null> => {
      const data = JSON.parse(readFileSync(RESPOND_RUNS_FILE, "utf-8")) as { runs: RespondRunEntry[] };
      const run = data.runs.find((r) => {
        if (body.runId) return r.id === body.runId;
        return r.messageId === body.messageId && r.status === "running";
      });

      if (!run) {
        failure = { body: { error: "No active run found" }, status: 404 };
        return null;
      }

      run.stopped = true;
      run.status = "stopped";
      run.completedAt = new Date().toISOString();
      await atomicWriteJsonFile(RESPOND_RUNS_FILE, data);
      return { id: run.id, pid: run.pid };
    });

    const routeFailure = failure as { body: Record<string, unknown>; status: number } | null;
    if (routeFailure) {
      return NextResponse.json(routeFailure.body, { status: routeFailure.status });
    }
    if (!stoppedRun) {
      return NextResponse.json({ error: "Could not stop respond-run" }, { status: 500 });
    }

    const killed = stoppedRun.pid > 0 ? await killProcess(stoppedRun.pid) : false;
    return NextResponse.json({
      runId: stoppedRun.id,
      killed,
      message: `Respond-run ${stoppedRun.id} stopped${killed ? " and process killed" : ""}`,
    });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Internal server error" },
      { status: 500 },
    );
  }
}
