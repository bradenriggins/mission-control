import { NextResponse } from "next/server";
import { getActiveRuns } from "@/lib/data";

function isProcessAlive(pid: number): boolean {
  if (pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export async function GET() {
  const data = await getActiveRuns();
  const runs = data.runs ?? [];
  const deadRunIds = runs
    .filter((run) => run.status === "running" && run.pid > 0 && !isProcessAlive(run.pid))
    .map((run) => run.id);

  return NextResponse.json({
    data: runs,
    runs,
    meta: { total: runs.length, returned: runs.length, deadRunIds },
  });
}
