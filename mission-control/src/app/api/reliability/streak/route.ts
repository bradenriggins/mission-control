import { NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";

const IS_STAGING_WORKSPACE = process.cwd().startsWith("/home/deploy/staging/mission-control");
const KIT_ROOT = process.env.CHCP_TEAM_KIT_ROOT ?? (IS_STAGING_WORKSPACE ? "/home/deploy/staging/chcp-team-agent-kit" : "/opt/chcp-team-agent-kit");
const STREAK_FILE = path.join(KIT_ROOT, "state/reliability/30-day-streak.json");

export async function GET() {
  try {
    const raw = await readFile(STREAK_FILE, "utf-8");
    const data = JSON.parse(raw);
    return NextResponse.json(
      { ...data, _source: STREAK_FILE },
      { headers: { "Cache-Control": "private, max-age=60, stale-while-revalidate=120" } },
    );
  } catch (err: unknown) {
    if (err && typeof err === "object" && "code" in err && (err as NodeJS.ErrnoException).code === "ENOENT") {
      return NextResponse.json(
        {
          currentStreak: 0,
          longestStreak: 0,
          lastRunAt: null,
          lastResult: null,
          lastFailureAt: null,
          lastFailureReason: null,
          totalRuns: 0,
          totalPasses: 0,
          totalFailures: 0,
          _source: STREAK_FILE,
          _missing: true,
        },
        { status: 200 },
      );
    }
    return NextResponse.json(
      { error: "Failed to read streak file", _source: STREAK_FILE },
      { status: 500 },
    );
  }
}
