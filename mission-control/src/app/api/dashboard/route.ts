import { NextResponse } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import { getTasks, getGoals, getProjects, getBrainDump, getInbox, getDecisions, getActivityLog, getAgents } from "@/lib/data";
import { ownerRelevantUnreadMessages } from "@/lib/inbox-attention";

export const dynamic = "force-dynamic";

const IS_STAGING_WORKSPACE = process.cwd().startsWith("/home/deploy/staging/mission-control");
const KIT_ROOT = process.env.CHCP_TEAM_KIT_ROOT ?? (IS_STAGING_WORKSPACE ? "/home/deploy/staging/chcp-team-agent-kit" : "/opt/chcp-team-agent-kit");

interface StreakData {
  currentStreak: number;
  longestStreak: number;
  lastResult: string | null;
  lastFailureReason: string | null;
  totalRuns: number;
}

async function readStreakData(): Promise<StreakData | null> {
  try {
    const raw = await readFile(path.join(KIT_ROOT, "state/reliability/30-day-streak.json"), "utf-8");
    return JSON.parse(raw) as StreakData;
  } catch {
    return null;
  }
}

async function readDetectorCount(): Promise<number | null> {
  try {
    const raw = await readFile(path.join(KIT_ROOT, "state/monitor-omniscience/detectors/manifest.json"), "utf-8");
    const data = JSON.parse(raw) as { detectors?: unknown[] };
    return Array.isArray(data.detectors) ? data.detectors.length : null;
  } catch {
    return null;
  }
}

function outcomeTone(bad: boolean, warn: boolean): "good" | "warn" | "danger" | "neutral" {
  if (bad) return "danger";
  if (warn) return "warn";
  return "good";
}

export async function GET() {
  // Read all data files in parallel (reads are safe, no locking needed)
  const [tasksData, goalsData, projectsData, brainDumpData, inboxData, decisionsData, activityData, agentsData, streakData] = await Promise.all([
    getTasks(),
    getGoals(),
    getProjects(),
    getBrainDump(),
    getInbox(),
    getDecisions(),
    getActivityLog(),
    getAgents(),
    readStreakData(),
  ]);

  // Filter soft-deleted
  const tasks = tasksData.tasks.filter((t) => !t.deletedAt);
  const goals = goalsData.goals.filter((g) => !g.deletedAt);
  const projects = projectsData.projects.filter((p) => !p.deletedAt);
  const entries = brainDumpData.entries;
  const messages = inboxData.messages;
  const decisions = decisionsData.decisions;
  const events = activityData.events;
  const agents = agentsData.agents;

  // Stats
  const doneTasks = tasks.filter((t) => t.kanban === "done");
  const inProgressTasks = tasks.filter((t) => t.kanban === "in-progress");
  const unprocessedEntries = entries.filter((e) => !e.processed);
  const longTermGoals = goals.filter((g) => g.type === "long-term");
  const milestones = goals.filter((g) => g.type === "medium-term");
  const activeProjects = projects.filter((p) => p.status === "active");

  // Comms
  const unreadMessages = ownerRelevantUnreadMessages(messages);
  const pendingDecisions = decisions.filter((d) => d.status === "pending");
  const activeTaskIds = new Set(tasks.map((task) => task.id));
  const recentEvents = [...events]
    .filter((event) => !event.taskId || activeTaskIds.has(event.taskId))
    .sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime())
    .slice(0, 5);

  // Eisenhower counts
  const eisenhowerCounts = {
    do: tasks.filter((t) => t.importance === "important" && t.urgency === "urgent" && t.kanban !== "done").length,
    schedule: tasks.filter((t) => t.importance === "important" && t.urgency === "not-urgent" && t.kanban !== "done").length,
    delegate: tasks.filter((t) => t.importance === "not-important" && t.urgency === "urgent" && t.kanban !== "done").length,
    eliminate: tasks.filter((t) => t.importance === "not-important" && t.urgency === "not-urgent" && t.kanban !== "done").length,
  };

  // Attention items
  const doQuadrantMyTasks = tasks.filter(
    (t) => t.importance === "important" && t.urgency === "urgent" && t.assignedTo === "me" && t.kanban === "not-started"
  );
  const unreadReports = unreadMessages.filter((m) => m.type === "report");

  // Outcome metrics: viability signals, not generic productivity counters.
  const reliabilityOpen = tasks.filter((t) => t.projectId === "proj_yS_3Vqa0qHj7" && t.kanban !== "done");
  const reliabilityActive = reliabilityOpen.filter((t) => t.kanban === "in-progress");
  const privacyOpen = tasks.filter((t) => t.projectId === "proj_s4ut0lIHhOdY" && t.kanban !== "done");
  const emergencyPrivacyOpen = privacyOpen.filter((t) => /pii|ferpa|stop-ship|emergency/i.test(`${t.title} ${t.description ?? ""}`));
  const detectorCount = await readDetectorCount();
  const detectorTarget = 16;
  const p0Open = tasks.filter((t) => t.importance === "important" && t.urgency === "urgent" && t.kanban !== "done");
  const adoptionOpen = tasks.filter((t) => t.assignedTo === "team-success-engineer" && t.kanban !== "done");
  const outcomes = [
    {
      id: "privacy",
      label: "Privacy Gate",
      value: emergencyPrivacyOpen.length > 0 ? `${emergencyPrivacyOpen.length} stop-ship` : `${privacyOpen.length} open`,
      detail: emergencyPrivacyOpen.length > 0 ? "FERPA/PII closure is still gating autonomy" : "No emergency privacy task open",
      tone: outcomeTone(emergencyPrivacyOpen.length > 0, privacyOpen.length > 0),
    },
    {
      id: "reliability",
      label: "Reliability",
      value: streakData != null && streakData.totalRuns > 0
        ? streakData.currentStreak > 0
          ? `${streakData.currentStreak}/720 runs`
          : "streak reset"
        : `${reliabilityActive.length}/${reliabilityOpen.length}`,
      detail: streakData != null && streakData.totalRuns > 0
        ? streakData.currentStreak > 0
          ? `${streakData.currentStreak} consecutive passes toward 720-run (30d) goal. Best: ${streakData.longestStreak}. Open tasks: ${reliabilityOpen.length}.`
          : `Streak reset. ${streakData.lastFailureReason ?? "Unknown failure"}. Open tasks: ${reliabilityOpen.length}.`
        : "active/open V2 reliability tasks",
      tone: outcomeTone(
        streakData != null && streakData.lastResult === "fail",
        streakData == null || reliabilityOpen.length > reliabilityActive.length,
      ),
    },
    {
      id: "detectors",
      label: "Detectors",
      value: detectorCount == null ? "unknown" : `${detectorCount}/${detectorTarget}`,
      detail: "Monitor Omniscience known-failure coverage",
      tone: detectorCount == null ? "neutral" : outcomeTone(detectorCount < detectorTarget, false),
    },
    {
      id: "queue",
      label: "Needs Braden",
      value: `${unreadMessages.length} unread · ${pendingDecisions.length} decisions`,
      detail: p0Open.length > 0 ? `${p0Open.length} urgent/important task${p0Open.length === 1 ? "" : "s"} open` : "No urgent/important task open",
      tone: outcomeTone(p0Open.length > 0, unreadMessages.length > 3 || pendingDecisions.length > 5),
    },
    {
      id: "adoption",
      label: "Adoption",
      value: `${adoptionOpen.length} open`,
      detail: "team-success tasks tied to daily-driver adoption",
      tone: outcomeTone(false, adoptionOpen.length > 0),
    },
  ];

  return NextResponse.json(
    {
      stats: {
        totalTasks: tasks.length,
        inProgressTasks: inProgressTasks.length,
        doneTasks: doneTasks.length,
        totalGoals: longTermGoals.length,
        completedMilestones: milestones.filter((m) => m.status === "completed").length,
        totalMilestones: milestones.length,
        activeProjects: activeProjects.length,
        unprocessedBrainDump: unprocessedEntries.length,
      },
      attention: {
        pendingDecisions: pendingDecisions.length,
        unreadReports: unreadReports.length,
        doQuadrantNotStarted: doQuadrantMyTasks.length,
      },
      outcomes,
      eisenhowerCounts,
      unreadMessages: unreadMessages.slice(0, 5),
      pendingDecisionsList: pendingDecisions.slice(0, 5),
      recentActivity: recentEvents,
      tasks,
      goals,
      projects,
      agents,
      entries: unprocessedEntries.slice(0, 5),
      messages: unreadMessages,
      decisions: pendingDecisions,
    },
    { headers: { "Cache-Control": "private, max-age=2, stale-while-revalidate=5" } },
  );
}
