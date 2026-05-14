import { existsSync, readFileSync } from "fs";
import { NextResponse } from "next/server";
import {
  getActiveRuns,
  getAgents,
  getAutonomyControlPolicy,
  getDecisions,
  getProjects,
  getTasks,
} from "@/lib/data";
import { readAutonomyPolicy } from "@/lib/autonomy-policy";
import { evaluateAutonomyDryRun } from "@/lib/autonomy-control";

export const dynamic = "force-dynamic";

const IS_STAGING_WORKSPACE = process.cwd().startsWith("/home/deploy/staging/mission-control");
const MC_ETC_DIR = process.env.CHCP_MC_ETC_DIR || (IS_STAGING_WORKSPACE ? "/home/deploy/staging/mc-etc" : "/etc/mission-control");
const PROJECT_CWD_MAP = `${MC_ETC_DIR}/project-cwds.json`;

function readProjectCwdMap(): Record<string, string> {
  try {
    const raw = JSON.parse(readFileSync(PROJECT_CWD_MAP, "utf-8")) as Record<string, unknown>;
    return Object.fromEntries(
      Object.entries(raw).filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].length > 0),
    );
  } catch {
    return {};
  }
}

export async function GET() {
  const [policy, tasksFile, agentsFile, projectsFile, decisionsFile, activeRunsFile] = await Promise.all([
    getAutonomyControlPolicy(),
    getTasks(),
    getAgents(),
    getProjects(),
    getDecisions(),
    getActiveRuns(),
  ]);

  const result = evaluateAutonomyDryRun({
    globalMode: readAutonomyPolicy(),
    policy,
    tasks: tasksFile.tasks.filter((task) => !task.deletedAt),
    agents: agentsFile.agents,
    projects: projectsFile.projects,
    decisions: decisionsFile.decisions,
    activeRuns: activeRunsFile.runs,
    projectCwds: readProjectCwdMap(),
    cwdExists: existsSync,
  });

  return NextResponse.json(result);
}
