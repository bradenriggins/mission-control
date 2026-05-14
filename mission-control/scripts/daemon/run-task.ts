/**
 * run-task.ts — Standalone script to execute a single task via Claude Code.
 *
 * Usage:
 *   node --import tsx scripts/daemon/run-task.ts <taskId> [--source manual|project-run|mission-chain] [--agent-teams] [--mission <missionId>] [--continuation N] [--run-id ID]
 *
 * This script:
 *   1. Validates the task (exists, has agent, not done, not already running, not blocked)
 *   2. Writes a "running" entry to active-runs.json
 *   3. Builds the prompt via buildTaskPrompt()
 *   4. Spawns Claude Code via AgentRunner.spawnAgent()
 *   5. Updates active-runs.json with the final status (including cost/usage)
 *   6. If the agent timed out, spawns a continuation session
 *   7. If all continuations exhausted, logs task_failed and posts failure report
 *   8. If part of a mission, chains dispatch to the next batch of tasks
 *   9. Prunes completed runs older than 1 hour
 */

import { readFileSync, existsSync } from "fs";
import { execSync, spawn } from "child_process";
import path from "path";
import { AgentRunner } from "./runner";
import { executeTask, resolveRuntime } from "./orchestrate";
import { buildTaskPrompt, getTask, isTaskUnblocked, hasPendingDecision } from "./prompt-builder";
import { loadConfig } from "./config";
import { resolveProjectCwd, runPostRunVerification, runPreSpawnCheck } from "./gates";
import { logger } from "./logger";
import { withDataWriteLock, writeJsonAtomicLocked } from "./state-lock";
import type { ProjectRun, ProjectRunsFile } from "./types";

// ─── Paths ──────────────────────────────────────────────────────────────────

const DATA_DIR = path.resolve(__dirname, "../../data");
const ACTIVE_RUNS_FILE = path.join(DATA_DIR, "active-runs.json");
const TASKS_FILE = path.join(DATA_DIR, "tasks.json");
const INBOX_FILE = path.join(DATA_DIR, "inbox.json");
const ACTIVITY_LOG_FILE = path.join(DATA_DIR, "activity-log.json");
const MISSIONS_FILE = path.join(DATA_DIR, "missions.json");
const DECISIONS_FILE = path.join(DATA_DIR, "decisions.json");
const WORKSPACE_ROOT = path.resolve(__dirname, "../../..");

// A6-HIGH-3: Use the shared daemon/web data write lock plus atomic rename,
// so concurrent daemon and web writes cannot clobber each other.
function writeJsonAtomic(filepath: string, data: unknown): void {
  writeJsonAtomicLocked(filepath, data);
}

function list<T = unknown>(value: unknown): T[] {
  return Array.isArray(value) ? (value as T[]) : [];
}


// ─── Per-project working directory ────────────────────────────────────────
// Reads /etc/mission-control/project-cwds.json (JSON map of projectId → absolute path)
// to decide where to spawn an agent for a given task. Project tasks fail closed
// when the map is missing or stale; only unassigned tasks may use WORKSPACE_ROOT.
function loadAgentPreferredRuntime(agentId: string | null | undefined): string | null {
  if (!agentId || agentId === "me") return null;
  try {
    const raw = readFileSync(path.resolve(__dirname, "../../data/agents.json"), "utf-8");
    const ad = JSON.parse(raw) as { agents: Array<{ id: string; preferredRuntime?: string }> };
    const ag = list<{ id: string; preferredRuntime?: string }>(ad.agents).find((a) => a.id === agentId);
    return ag?.preferredRuntime ?? null;
  } catch { return null; }
}

function getProjectCwd(projectId: string | null | undefined): string {
  const cwd = resolveProjectCwd(projectId, { workspaceRoot: WORKSPACE_ROOT });
  logger.info("run-task", projectId ? `Project ${projectId} → cwd ${cwd}` : `No project assigned → cwd ${cwd}`);
  return cwd;
}



// ─── Active Runs File I/O ───────────────────────────────────────────────────

interface ActiveRunEntry {
  id: string;
  taskId: string;
  agentId: string;
  projectId: string | null;
  missionId: string | null;
  pid: number;
  status: "running" | "completed" | "failed" | "timeout" | "stopped";
  startedAt: string;
  completedAt: string | null;
  exitCode: number | null;
  error: string | null;
  costUsd: number | null;
  numTurns: number | null;
  continuationIndex: number;
}

interface ActiveRunsData {
  runs: ActiveRunEntry[];
}

function readActiveRuns(): ActiveRunsData {
  try {
    if (!existsSync(ACTIVE_RUNS_FILE)) return { runs: [] };
    const raw = readFileSync(ACTIVE_RUNS_FILE, "utf-8");
    const data = JSON.parse(raw) as ActiveRunsData;
    return { runs: list<ActiveRunEntry>(data.runs) };
  } catch {
    return { runs: [] };
  }
}

function writeActiveRuns(data: ActiveRunsData): void {
  writeJsonAtomic(ACTIVE_RUNS_FILE, data);
}

/**
 * Prune completed/failed/timeout/stopped runs older than 1 hour.
 */
function pruneOldRuns(data: ActiveRunsData): ActiveRunsData {
  const ONE_HOUR = 60 * 60 * 1000;
  const now = Date.now();

  data.runs = data.runs.filter((run) => {
    if (run.status === "running") return true;
    if (!run.completedAt) return true;
    return now - new Date(run.completedAt).getTime() < ONE_HOUR;
  });

  return data;
}

// ─── Project Runs File I/O ───────────────────────────────────────────────────

function readProjectRuns(): ProjectRunsFile {
  try {
    if (!existsSync(MISSIONS_FILE)) return { missions: [] };
    const data = JSON.parse(readFileSync(MISSIONS_FILE, "utf-8")) as ProjectRunsFile;
    return { ...data, missions: list<ProjectRun>(data.missions) };
  } catch {
    return { missions: [] };
  }
}

function writeProjectRuns(data: ProjectRunsFile): void {
  writeJsonAtomic(MISSIONS_FILE, data);
}

// ─── Post-Completion Side Effects ───────────────────────────────────────────

/**
 * Extract a human-readable summary from Claude Code's stdout.
 * Tries JSON parse first (Claude Code --output-format json has a `result` field),
 * falls back to the last 10 lines of raw text, truncated to 500 chars.
 */
function extractSummary(stdout: string): string {
  // Try JSON output format first
  try {
    const parsed = JSON.parse(stdout);
    if (typeof parsed.result === "string" && parsed.result.length > 0) {
      return parsed.result.slice(0, 500);
    }
  } catch {
    // Not JSON — fall through to raw text
  }

  // Fall back to last 10 lines of raw text
  const lines = stdout.trim().split("\n");
  const tail = lines.slice(-10).join("\n");
  if (tail.length > 500) return tail.slice(0, 497) + "...";
  return tail || "(no output)";
}

/**
 * Post-completion side effects: mark task done, post inbox message, log activity.
 * Each step is wrapped in its own try/catch — if one fails, others still execute.
 */
function handleTaskCompletion(taskId: string, agentId: string, stdout: string): void {
  withDataWriteLock(TASKS_FILE, () => {
    const now = new Date().toISOString();
    const summary = extractSummary(stdout);

    // 1. Mark task as "done" (idempotent — only if not already done)
    try {
      const tasksRaw = readFileSync(TASKS_FILE, "utf-8");
      const tasksData = JSON.parse(tasksRaw) as { tasks: Array<Record<string, unknown>> };
      const task = tasksData.tasks.find((t) => t.id === taskId);
      if (task && task.kanban !== "done") {
        task.kanban = "done";
        task.completedAt = now;
        task.updatedAt = now;
        writeJsonAtomic(TASKS_FILE, tasksData);
        logger.info("run-task", `Marked task ${taskId} as done`);
      }
    } catch (err) {
      logger.error("run-task", `Failed to mark task ${taskId} as done: ${err instanceof Error ? err.message : String(err)}`);
    }

    // 2. Post inbox message (report from agent to "me")
    try {
      const inboxRaw = existsSync(INBOX_FILE)
        ? readFileSync(INBOX_FILE, "utf-8")
        : '{"messages":[]}';
      const inboxData = JSON.parse(inboxRaw) as { messages: Array<Record<string, unknown>> };

      // Fetch task title for the subject line
      let taskTitle = taskId;
      try {
        const tasksRaw = readFileSync(TASKS_FILE, "utf-8");
        const tasksData = JSON.parse(tasksRaw) as { tasks: Array<Record<string, unknown>> };
        const task = tasksData.tasks.find((t) => t.id === taskId);
        if (task && typeof task.title === "string") {
          taskTitle = task.title;
        }
      } catch {
        // Use taskId as fallback
      }

      inboxData.messages.push({
        id: `msg_${Date.now()}`,
        from: agentId,
        to: "me",
        type: "report",
        taskId,
        subject: `Completed: ${taskTitle}`,
        body: summary,
        status: "unread",
        createdAt: now,
        readAt: null,
      });

      writeJsonAtomic(INBOX_FILE, inboxData);
      logger.info("run-task", `Posted completion report for task ${taskId}`);
    } catch (err) {
      logger.error("run-task", `Failed to post inbox message for task ${taskId}: ${err instanceof Error ? err.message : String(err)}`);
    }

    // 3. Log activity event
    try {
      const logRaw = existsSync(ACTIVITY_LOG_FILE)
        ? readFileSync(ACTIVITY_LOG_FILE, "utf-8")
        : '{"events":[]}';
      const logData = JSON.parse(logRaw) as { events: Array<Record<string, unknown>> };

      logData.events.push({
        id: `evt_${Date.now()}`,
        type: "task_completed",
        actor: agentId,
        taskId,
        summary: `Completed task: ${taskId}`,
        details: summary,
        timestamp: now,
      });

      writeJsonAtomic(ACTIVITY_LOG_FILE, logData);
      logger.info("run-task", `Logged task_completed event for task ${taskId}`);
    } catch (err) {
      logger.error("run-task", `Failed to log activity for task ${taskId}: ${err instanceof Error ? err.message : String(err)}`);
    }

    // 4. Regenerate ai-context.md
    try {
      const missionControlDir = path.resolve(__dirname, "../..");
      execSync("npx tsx scripts/generate-context.ts", {
        cwd: missionControlDir,
        timeout: 30_000,
        stdio: "ignore",
      });
      logger.info("run-task", `Regenerated ai-context.md after task ${taskId}`);
    } catch (err) {
      logger.error("run-task", `Failed to regenerate ai-context.md: ${err instanceof Error ? err.message : String(err)}`);
    }
  });
}

/**
 * Log a task_failed event to activity-log.json.
 * Called when all continuation attempts are exhausted and the task still failed.
 */
interface TaskFailureOptions {
  from?: string;
  to?: string;
  subjectPrefix?: string;
  body?: string;
}

function handleTaskFailure(
  taskId: string,
  agentId: string,
  errorMsg: string,
  continuationIndex: number,
  options: TaskFailureOptions = {}
): void {
  withDataWriteLock(ACTIVITY_LOG_FILE, () => {
    const now = new Date().toISOString();
    const from = options.from ?? agentId;
    const to = options.to ?? "me";
    const subjectPrefix = options.subjectPrefix ?? "Failed";

    // 1. Log activity event
    try {
      const logRaw = existsSync(ACTIVITY_LOG_FILE)
        ? readFileSync(ACTIVITY_LOG_FILE, "utf-8")
        : '{"events":[]}';
      const logData = JSON.parse(logRaw) as { events: Array<Record<string, unknown>> };

      // Get task title
      let taskTitle = taskId;
      try {
        const tasksRaw = readFileSync(TASKS_FILE, "utf-8");
        const tasksData = JSON.parse(tasksRaw) as { tasks: Array<Record<string, unknown>> };
        const task = list<Record<string, unknown>>(tasksData.tasks).find((t) => t.id === taskId);
        if (task && typeof task.title === "string") taskTitle = task.title;
      } catch { /* use taskId */ }

      logData.events.push({
        id: `evt_${Date.now()}`,
        type: "task_failed",
        actor: from,
        taskId,
        summary: `Task failed: ${taskTitle}`,
        details: `Agent "${agentId}" failed after ${continuationIndex + 1} session(s). Error: ${errorMsg.slice(0, 300)}`,
        timestamp: now,
      });

      writeJsonAtomic(ACTIVITY_LOG_FILE, logData);
      logger.info("run-task", `Logged task_failed event for task ${taskId}`);
    } catch (err) {
      logger.error("run-task", `Failed to log task_failed activity for ${taskId}: ${err instanceof Error ? err.message : String(err)}`);
    }

    // 2. Post failure report to inbox
    try {
      const inboxRaw = existsSync(INBOX_FILE)
        ? readFileSync(INBOX_FILE, "utf-8")
        : '{"messages":[]}';
      const inboxData = JSON.parse(inboxRaw) as { messages: Array<Record<string, unknown>> };

      let taskTitle = taskId;
      try {
        const tasksRaw = readFileSync(TASKS_FILE, "utf-8");
        const tasksData = JSON.parse(tasksRaw) as { tasks: Array<Record<string, unknown>> };
        const task = list<Record<string, unknown>>(tasksData.tasks).find((t) => t.id === taskId);
        if (task && typeof task.title === "string") taskTitle = task.title;
      } catch { /* use taskId */ }

      inboxData.messages.push({
        id: `msg_${Date.now()}`,
        from,
        to,
        type: "report",
        taskId,
        subject: `${subjectPrefix}: ${taskTitle}`,
        body: options.body ?? `Task execution failed after ${continuationIndex + 1} session(s).\n\nError: ${errorMsg.slice(0, 500)}`,
        status: "unread",
        createdAt: now,
        readAt: null,
      });

      writeJsonAtomic(INBOX_FILE, inboxData);
      logger.info("run-task", `Posted failure report for task ${taskId}`);
    } catch (err) {
      logger.error("run-task", `Failed to post failure inbox message for ${taskId}: ${err instanceof Error ? err.message : String(err)}`);
    }
  });
}

function resetTaskAfterLaunchFailure(taskId: string, errorMsg: string): void {
  withDataWriteLock(TASKS_FILE, () => {
    try {
      const tasksRaw = readFileSync(TASKS_FILE, "utf-8");
      const tasksData = JSON.parse(tasksRaw) as { tasks: Array<Record<string, unknown>> };
      const task = list<Record<string, unknown>>(tasksData.tasks).find((t) => t.id === taskId);
      if (!task) return;

      if (task.kanban === "in-progress") {
        task.kanban = "not-started";
      }

      const now = new Date().toISOString();
      const existingNotes = typeof task.notes === "string" ? task.notes : "";
      const note = `[${now}] Mission Control launch repair: reset from pre-spawn failure. Error: ${errorMsg.slice(0, 300)}`;
      task.notes = existingNotes ? `${existingNotes}\n\n${note}` : note;
      task.updatedAt = now;
      writeJsonAtomic(TASKS_FILE, tasksData);
      logger.info("run-task", `Reset task ${taskId} after launch failure`);
    } catch (err) {
      logger.error("run-task", `Failed to reset task ${taskId} after launch failure: ${err instanceof Error ? err.message : String(err)}`);
    }
  });
}

/**
 * Append progress notes to a task and update subtask completion status.
 * Used between continuation sessions so the next session knows what was done.
 */
function appendTaskProgress(taskId: string, sessionIndex: number, summary: string): void {
  withDataWriteLock(TASKS_FILE, () => {
    try {
      const tasksRaw = readFileSync(TASKS_FILE, "utf-8");
      const tasksData = JSON.parse(tasksRaw) as { tasks: Array<Record<string, unknown>> };
      const task = tasksData.tasks.find((t) => t.id === taskId);
      if (!task) return;

      const timestamp = new Date().toISOString().slice(0, 19).replace("T", " ");
      const progressNote = `[${timestamp}] Session ${sessionIndex + 1}: ${summary.slice(0, 300)}`;

      // Append to notes
      const existingNotes = typeof task.notes === "string" ? task.notes : "";
      task.notes = existingNotes
        ? `${existingNotes}\n\n${progressNote}`
        : progressNote;
      task.updatedAt = new Date().toISOString();

      writeJsonAtomic(TASKS_FILE, tasksData);
      logger.info("run-task", `Appended progress note to task ${taskId} (session ${sessionIndex + 1})`);
    } catch (err) {
      logger.error("run-task", `Failed to append progress to task ${taskId}: ${err instanceof Error ? err.message : String(err)}`);
    }
  });
}

/**
 * Spawn a continuation session for the same task.
 * Returns immediately — the continuation runs as a detached child process.
 */
function spawnContinuation(
  taskId: string,
  nextIndex: number,
  runId: string,
  source: string,
  agentTeams: boolean,
  missionId: string | null
): void {
  const scriptPath = path.resolve(__dirname, "run-task.ts");
  const args = [
    "--import", "tsx",
    scriptPath,
    taskId,
    "--source", source,
    "--continuation", String(nextIndex),
    "--run-id", runId,
  ];
  if (agentTeams) args.push("--agent-teams");
  if (missionId) args.push("--mission", missionId);

  try {
    // Look up project cwd from the task itself. If project routing is stale, do
    // not spawn a continuation into the wrong tree.
    let wrapperCwd: string;
    try {
      const tasksRaw = readFileSync(TASKS_FILE, "utf-8");
      const tasksData = JSON.parse(tasksRaw) as { tasks: Array<Record<string, unknown>> };
      const tTask = tasksData.tasks.find((t) => t.id === taskId);
      if (!tTask) throw new Error(`Task not found: ${taskId}`);

      // A6-MED-4: prevent race-induced duplicate continuations
      try {
        const runs = readActiveRuns();
        const existing = runs.runs.find((r) => r.taskId === taskId && r.continuationIndex === nextIndex && r.status === "running");
        if (existing) {
          logger.warn("run-task", `Continuation ${nextIndex} for task ${taskId} already running (run ${existing.id}); skipping spawn`);
          return;
        }
      } catch (err) { /* fall through to spawn if check fails */ }

      wrapperCwd = getProjectCwd(tTask.projectId as string | null | undefined);
    } catch (err) {
      logger.error("run-task", `Refusing continuation ${nextIndex} for task ${taskId}: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    const child = spawn(process.execPath, args, {
      cwd: wrapperCwd,
      detached: true,
      stdio: "ignore",
      shell: false,
    });
    child.unref();
    logger.info("run-task", `Spawned continuation ${nextIndex} for task ${taskId} (pid: ${child.pid}, cwd: ${wrapperCwd})`);
  } catch (err) {
    logger.error("run-task", `Failed to spawn continuation for task ${taskId}: ${err instanceof Error ? err.message : String(err)}`);
  }
}

// ─── Mission Chain Dispatch ─────────────────────────────────────────────────

const MAX_LOOP_ATTEMPTS = 3; // After this many failures, create a decision point

/**
 * Post a mission completion/stalled report to inbox.json.
 */
function postProjectRunReport(mission: ProjectRun): void {
  withDataWriteLock(INBOX_FILE, () => {
    try {
      const inboxRaw = existsSync(INBOX_FILE)
        ? readFileSync(INBOX_FILE, "utf-8")
        : '{"messages":[]}';
      const inboxData = JSON.parse(inboxRaw) as { messages: Array<Record<string, unknown>> };

      const isComplete = mission.status === "completed";
      const subject = isComplete
        ? `Mission complete: ${mission.completedTasks}/${mission.totalTasks} tasks done`
        : `Mission stalled: ${mission.completedTasks}/${mission.totalTasks} tasks done, ${mission.totalTasks - mission.completedTasks - mission.failedTasks} remaining`;

      // Build summary body
      const lines: string[] = [];
      if (isComplete) {
        lines.push(`All ${mission.completedTasks} tasks in this mission have been completed successfully.`);
      } else {
        lines.push(`The mission has stalled with ${mission.totalTasks - mission.completedTasks - mission.failedTasks} task(s) remaining that cannot be dispatched.`);
      }

      if (mission.failedTasks > 0) {
        lines.push(`\n${mission.failedTasks} task(s) failed during execution.`);
      }

      // List completed tasks with file locations
      const completed = mission.taskHistory.filter(e => e.status === "completed");
      if (completed.length > 0) {
        lines.push("\n**Completed tasks:**");
        for (const entry of completed) {
          lines.push(`- ${entry.taskTitle} (${entry.agentId})`);
          // Extract file paths from summary
          const filePaths = entry.summary.match(/(?:research|projects|docs|output)\/[\w\-/.]+\.\w+/g);
          if (filePaths) {
            for (const fp of [...new Set(filePaths)].slice(0, 3)) {
              lines.push(`  → ${fp}`);
            }
          }
        }
      }

      // List failed tasks
      const failed = mission.taskHistory.filter(e => e.status !== "completed");
      if (failed.length > 0) {
        lines.push("\n**Failed tasks:**");
        for (const entry of failed) {
          lines.push(`- ${entry.taskTitle} (${entry.status}, attempt ${entry.attempt})`);
        }
      }

      if (!isComplete) {
        lines.push("\nPlease check the Status Board for any remaining tasks. Some may need your input on the Decisions page.");
      }

      inboxData.messages.push({
        id: `msg_${Date.now()}`,
        from: "system",
        to: "me",
        type: "report",
        taskId: null,
        subject,
        body: lines.join("\n"),
        status: "unread",
        createdAt: new Date().toISOString(),
        readAt: null,
      });

      writeJsonAtomic(INBOX_FILE, inboxData);
      logger.info("run-task", `Posted mission ${isComplete ? "completion" : "stalled"} report to inbox`);
    } catch (err) {
      logger.error("run-task", `Failed to post mission report: ${err instanceof Error ? err.message : String(err)}`);
    }
  });
}

/**
 * Check if a task has a pending decision (local copy to avoid circular deps).
 */
function checkPendingDecision(taskId: string): boolean {
  try {
    const raw = readFileSync(DECISIONS_FILE, "utf-8");
    const data = JSON.parse(raw) as { decisions: Array<{ taskId: string | null; status: string }> };
    return data.decisions.some((d) => d.taskId === taskId && d.status === "pending");
  } catch {
    return false;
  }
}

/**
 * Check if a task is unblocked (all blockedBy tasks are done). Local version.
 */
function checkTaskUnblocked(blockedBy: string[]): boolean {
  if (!blockedBy || blockedBy.length === 0) return true;
  try {
    const raw = readFileSync(TASKS_FILE, "utf-8");
    const data = JSON.parse(raw) as { tasks: Array<{ id: string; kanban: string }> };
    return blockedBy.every((blockerId) => {
      const blocker = data.tasks.find((t) => t.id === blockerId);
      return blocker?.kanban === "done";
    });
  } catch {
    return false;
  }
}

/**
 * Create a decision point when a task has failed too many times (loop detection).
 */
function checkLoopAndEscalate(
  mission: ProjectRun,
  taskId: string,
  taskTitle: string,
  agentId: string,
  errorMsg: string
): void {
  withDataWriteLock(DECISIONS_FILE, () => {
    const attempts = mission.loopDetection.taskAttempts[taskId] ?? 0;

    // Track error messages for pattern detection
    if (!mission.loopDetection.taskErrors[taskId]) {
      mission.loopDetection.taskErrors[taskId] = [];
    }
    mission.loopDetection.taskErrors[taskId].push(errorMsg.slice(0, 200));
    // Keep last 5 errors
    if (mission.loopDetection.taskErrors[taskId].length > 5) {
      mission.loopDetection.taskErrors[taskId] = mission.loopDetection.taskErrors[taskId].slice(-5);
    }

    // After MAX_LOOP_ATTEMPTS failures, create a decision point
    if (attempts >= MAX_LOOP_ATTEMPTS) {
      try {
        const decisionsRaw = existsSync(DECISIONS_FILE)
          ? readFileSync(DECISIONS_FILE, "utf-8")
          : '{"decisions":[]}';
        const decisions = JSON.parse(decisionsRaw) as { decisions: Array<Record<string, unknown>> };

        // Don't create duplicate decisions
        const existing = decisions.decisions.find(
          (d) => d.taskId === taskId && d.status === "pending"
        );
        if (existing) return;

        const recentErrors = mission.loopDetection.taskErrors[taskId] ?? [];
        const lastError = recentErrors.length > 0 ? recentErrors[recentErrors.length - 1] : "Unknown error";

        decisions.decisions.push({
          id: `dec_${Date.now()}`,
          requestedBy: agentId,
          taskId,
          question: `Task "${taskTitle}" has failed ${attempts} time${attempts !== 1 ? "s" : ""}. How should I proceed?`,
          options: [
            "Retry with a different approach",
            "Skip this task and continue mission",
            "Stop the entire mission",
          ],
          context: `Last error: ${lastError}\n\nAttempt history: ${attempts} attempts. The agent "${agentId}" has been unable to complete this task.`,
          status: "pending",
          answer: null,
          answeredAt: null,
          createdAt: new Date().toISOString(),
        });

        writeJsonAtomic(DECISIONS_FILE, decisions);
        logger.warn("run-task", `Loop detected for task ${taskId} (${attempts} attempts). Decision created.`);
      } catch (err) {
        logger.error("run-task", `Failed to create loop decision for task ${taskId}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  });
}

/**
 * After a task finishes (success, fail, or timeout), check if the mission
 * should continue and dispatch the next batch of tasks.
 */
function handleProjectRunContinuation(
  missionId: string,
  completedTaskId: string,
  taskResult: {
    status: "completed" | "failed" | "timeout";
    summary: string;
    agentId: string;
    taskTitle: string;
    errorMsg: string;
  }
): void {
  withDataWriteLock(MISSIONS_FILE, () => {
    const missionsData = readProjectRuns();
    const mission = missionsData.missions.find((m) => m.id === missionId);
    if (!mission) return;
    if (mission.status === "completed" || mission.status === "stopped") return;
    // Revive stalled missions — this task just completed, so there may be new work
    if (mission.status === "stalled") {
      logger.info("run-task", `Mission ${missionId}: reviving from stalled → running`);
      mission.status = "running";
    }

    // 1. Update mission stats + timestamp for reconciliation grace period
    mission.lastTaskCompletedAt = new Date().toISOString();
    if (taskResult.status === "completed") {
      mission.completedTasks++;
    } else {
      mission.failedTasks++;
    }

    // 2. Update loop detection counters
    const prevAttempts = mission.loopDetection.taskAttempts[completedTaskId] ?? 0;
    mission.loopDetection.taskAttempts[completedTaskId] = prevAttempts + 1;

    // 3. Add to task history (for restart context)
    mission.taskHistory.push({
      taskId: completedTaskId,
      taskTitle: taskResult.taskTitle,
      agentId: taskResult.agentId,
      status: taskResult.status,
      startedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
      summary: taskResult.summary.slice(0, 500),
      attempt: prevAttempts + 1,
    });

    // 4. If task failed, check for loop/insanity and maybe create decision
    if (taskResult.status !== "completed") {
      checkLoopAndEscalate(
        mission,
        completedTaskId,
        taskResult.taskTitle,
        taskResult.agentId,
        taskResult.errorMsg
      );
    }

    // 5. Check if ALL project tasks are done
    let tasksData: { tasks: Array<Record<string, unknown>> };
    try {
      tasksData = JSON.parse(readFileSync(TASKS_FILE, "utf-8"));
    } catch {
      logger.error("run-task", `Mission ${missionId}: could not read tasks.json for continuation`);
      writeProjectRuns(missionsData);
      return;
    }

    const projectTasks = tasksData.tasks.filter(
      (t) => t.projectId === mission.projectId
    );
    const remaining = projectTasks.filter(
      (t) =>
        t.kanban !== "done" &&
        t.assignedTo &&
        t.assignedTo !== "me" &&
        !t.deletedAt
    );

    if (remaining.length === 0) {
      // Mission complete!
      mission.status = "completed";
      mission.completedAt = new Date().toISOString();
      writeProjectRuns(missionsData);
      logger.info("run-task", `Mission ${missionId} COMPLETED. All tasks done.`);
      postProjectRunReport(mission);
      return;
    }

    // 6. Find dispatchable tasks
    const activeRuns = readActiveRuns();
    const runningTaskIds = new Set(
      activeRuns.runs.filter((r) => r.status === "running").map((r) => r.taskId)
    );

    const dispatchable = remaining.filter((t) => {
      const tid = t.id as string;
      if (runningTaskIds.has(tid)) return false;
      // Check blocked
      const blocked = (t.blockedBy as string[] | undefined) ?? [];
      if (blocked.length > 0 && !checkTaskUnblocked(blocked)) return false;
      // Check decisions
      if (checkPendingDecision(tid)) return false;
      // Check loop limit
      const attempts = mission.loopDetection.taskAttempts[tid] ?? 0;
      if (attempts >= MAX_LOOP_ATTEMPTS) return false;
      return true;
    });

    // 7. Calculate available slots
    const config = loadConfig();
    const currentlyRunning = activeRuns.runs.filter((r) => r.status === "running").length;
    const slotsAvailable = Math.max(0, config.concurrency.maxParallelAgents - currentlyRunning);
    const toSpawn = dispatchable.slice(0, slotsAvailable);

    // 8. Save updated mission BEFORE spawning (prevents race conditions)
    writeProjectRuns(missionsData);

    // 9. Spawn next batch
    if (toSpawn.length > 0) {
      const scriptPath = path.resolve(__dirname, "run-task.ts");
      for (const task of toSpawn) {
        const args = [
          "--import", "tsx",
          scriptPath,
          task.id as string,
          "--source", "mission-chain",
          "--mission", missionId,
        ];
        if (config.execution.agentTeams) {
          args.push("--agent-teams");
        }
        try {
          const chainCwd = getProjectCwd(task.projectId as string | null | undefined);
          const child = spawn(process.execPath, args, {
            cwd: chainCwd,
            detached: true,
            stdio: "ignore",
            shell: false,
          });
          child.unref();
          logger.info("run-task", `Mission ${missionId}: chained task ${task.id} (pid: ${child.pid}, cwd: ${chainCwd})`);
        } catch (err) {
          logger.error("run-task", `Mission ${missionId}: failed to chain task ${task.id}: ${err instanceof Error ? err.message : String(err)}`);
        }
      }
    }

    // 10. Check if mission is stalled (nothing running, nothing dispatchable, but tasks remain)
    if (toSpawn.length === 0 && currentlyRunning === 0) {
      // No processes running and nothing to dispatch — check if deps could still resolve
      const remainingIds = new Set(remaining.map((t) => t.id as string));
      const hasResolvableDeps = remaining.some((t) => {
        const blocked = (t.blockedBy as string[] | undefined) ?? [];
        if (blocked.length === 0) return false;
        // Check if unmet deps are other project tasks that could still complete
        return blocked.some((depId) => remainingIds.has(depId));
      });

      if (hasResolvableDeps) {
        // Dependencies could resolve from other project tasks — don't stall yet,
        // let the reconciler re-dispatch when dependencies complete
        logger.info("run-task", `Mission ${missionId}: waiting — ${remaining.length} tasks remain with resolvable dependencies`);
        writeProjectRuns(missionsData);
      } else {
        const hasBlockedTasks = remaining.some((t) => {
          const blocked = (t.blockedBy as string[] | undefined) ?? [];
          return blocked.length > 0 && !checkTaskUnblocked(blocked);
        });
        const hasDecisionTasks = remaining.some((t) => checkPendingDecision(t.id as string));
        const hasLoopLimitTasks = remaining.some((t) => {
          const attempts = mission.loopDetection.taskAttempts[t.id as string] ?? 0;
          return attempts >= MAX_LOOP_ATTEMPTS;
        });

        mission.status = "stalled";
        mission.skippedTasks = remaining.length - dispatchable.length;
        writeProjectRuns(missionsData);
        logger.warn("run-task", `Mission ${missionId}: STALLED — ${remaining.length} tasks remain but none dispatchable (blocked: ${hasBlockedTasks}, decisions: ${hasDecisionTasks}, loop-limit: ${hasLoopLimitTasks})`);
        postProjectRunReport(mission);
      }
    }
  });
}


// ─── CLI Argument Parsing ───────────────────────────────────────────────────

function parseArgs(): {
  taskId: string;
  source: string;
  agentTeams: boolean;
  missionId: string | null;
  continuationIndex: number;
  runId: string | null;
} {
  const args = process.argv.slice(2);
  const taskId = args[0];

  if (!taskId) {
    console.error("Usage: run-task.ts <taskId> [--source manual|project-run|mission-chain] [--agent-teams] [--mission <missionId>] [--continuation N] [--run-id ID]");
    process.exit(1);
  }

  let source = "manual";
  let agentTeams = false;
  let missionId: string | null = null;
  let continuationIndex = 0;
  let runId: string | null = null;

  for (let i = 1; i < args.length; i++) {
    if (args[i] === "--source" && args[i + 1]) {
      source = args[i + 1];
      i++;
    }
    if (args[i] === "--agent-teams") {
      agentTeams = true;
    }
    if (args[i] === "--mission" && args[i + 1]) {
      missionId = args[i + 1];
      i++;
    }
    if (args[i] === "--continuation" && args[i + 1]) {
      continuationIndex = parseInt(args[i + 1], 10) || 0;
      i++;
    }
    if (args[i] === "--run-id" && args[i + 1]) {
      runId = args[i + 1];
      i++;
    }
  }

  return { taskId, source, agentTeams, missionId, continuationIndex, runId };
}

// ─── Main ───────────────────────────────────────────────────────────────────

async function main() {
  const { taskId, source, agentTeams, missionId, continuationIndex, runId: existingRunId } = parseArgs();
  const isContinuation = continuationIndex > 0;

  logger.info("run-task", `Starting task ${taskId} (source: ${source}, agentTeams: ${agentTeams}, mission: ${missionId ?? "none"}, continuation: ${continuationIndex}${existingRunId ? `, runId: ${existingRunId}` : ""})`);

  // 1. Validate task exists
  const task = getTask(taskId);
  if (!task) {
    logger.error("run-task", `Task not found: ${taskId}`);
    process.exit(1);
  }

  // 2. Validate task has an assigned agent
  // A6-MED-6: refuse to spawn against inactive agents
  if (task.assignedTo && task.assignedTo !== "me") {
    try {
      const agentsRaw = readFileSync(path.resolve(__dirname, "../../data/agents.json"), "utf-8");
      const ad = JSON.parse(agentsRaw) as { agents: Array<{ id: string; status?: string; preferredRuntime?: string }> };
      const ag = list<{ id: string; status?: string; preferredRuntime?: string }>(ad.agents).find((a) => a.id === task.assignedTo);
      if (ag && ag.status !== "active") {
        logger.error("run-task", `Task ${taskId} assigned to inactive agent ${task.assignedTo} (status: ${ag.status}); refusing spawn`);
        process.exit(1);
      }
    } catch (err) { /* tolerate missing/malformed; fall through */ }
  }
  if (!task.assignedTo || task.assignedTo === "me") {
    logger.error("run-task", `Task ${taskId} has no AI agent assigned (assignedTo: ${task.assignedTo})`);
    process.exit(1);
  }

  // 3. Validate task is not already done
  if (task.kanban === "done") {
    logger.error("run-task", `Task ${taskId} is already done`);
    process.exit(1);
  }

  // 4. Check not already running (skip for continuations — previous session just ended)
  if (!isContinuation) {
    const currentRuns = readActiveRuns();
    const alreadyRunning = currentRuns.runs.find(
      (r) => r.taskId === taskId && r.status === "running"
    );
    if (alreadyRunning) {
      logger.error("run-task", `Task ${taskId} is already running (pid: ${alreadyRunning.pid})`);
      process.exit(1);
    }
  }

  // 5. Check if task is blocked (skip for continuations)
  if (!isContinuation) {
    const taskWithBlocked = task as typeof task & { blockedBy: string[] };
    if (taskWithBlocked.blockedBy && !isTaskUnblocked(taskWithBlocked)) {
      logger.error("run-task", `Task ${taskId} is blocked by unfinished dependencies`);
      process.exit(1);
    }
  }

  // 6. Check for pending decisions (skip for continuations)
  if (!isContinuation) {
    if (hasPendingDecision(taskId)) {
      logger.error("run-task", `Task ${taskId} has a pending decision — cannot execute`);
      process.exit(1);
    }
  }

  // 6.5. Gate every spawn before creating a live run. This prevents project drift,
  // stale duplicate trees, and tasks that do not ladder to active Meridian goals.
  let projectCwd: string;
  try {
    const preSpawnOutput = runPreSpawnCheck(taskId);
    logger.info("run-task", `Pre-spawn check passed for ${taskId}: ${preSpawnOutput.split("\n").slice(-1)[0]}`);
    projectCwd = getProjectCwd(task.projectId);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logger.error("run-task", `Pre-spawn gate failed for ${taskId}: ${message}`);
    handleTaskFailure(taskId, task.assignedTo, message, continuationIndex, {
      from: "system",
      to: "monitor-engineer",
      subjectPrefix: "Pre-spawn gate repair needed",
      body: `Mission Control blocked this task before an agent started. This is routed to Monitor for repair instead of asking the owner to debug launch infrastructure.\n\nTask: ${task.title ?? taskId}\nAssigned agent: ${task.assignedTo}\n\nError: ${message.slice(0, 500)}`,
    });
    process.exit(1);
  }

  // 7. Load execution config
  const config = loadConfig();
  const { timeoutMinutes, skipPermissions, allowedTools } = config.execution;
  const maxTaskContinuations = config.execution.maxTaskContinuations ?? 2;
  const useAgentTeams = agentTeams || config.execution.agentTeams;

  // 8. Write the running entry and task status under one state lock.
  const runId = existingRunId ?? `run_${Date.now()}`;
  const activeRunId = isContinuation ? `${runId}_c${continuationIndex}` : runId;
  let duplicatePid: number | null = null;

  withDataWriteLock(ACTIVE_RUNS_FILE, () => {
    const currentRuns = readActiveRuns();
    const alreadyRunning = currentRuns.runs.find((r) =>
      r.status === "running" &&
      (r.id === activeRunId || (r.taskId === taskId && (!isContinuation || r.continuationIndex === continuationIndex)))
    );
    if (alreadyRunning) {
      duplicatePid = alreadyRunning.pid;
      return;
    }

    currentRuns.runs.push({
      id: activeRunId,
      taskId,
      agentId: task.assignedTo as string,
      projectId: task.projectId ?? null,
      missionId,
      pid: 0,
      status: "running",
      startedAt: new Date().toISOString(),
      completedAt: null,
      exitCode: null,
      error: null,
      costUsd: null,
      numTurns: null,
      continuationIndex,
    });
    writeActiveRuns(pruneOldRuns(currentRuns));

    if (!isContinuation) {
      try {
        const tasksRaw = readFileSync(TASKS_FILE, "utf-8");
        const tasksData = JSON.parse(tasksRaw) as { tasks: Array<Record<string, unknown>> };
        const taskToUpdate = tasksData.tasks.find((t) => t.id === taskId);
        if (taskToUpdate && taskToUpdate.kanban !== "in-progress" && taskToUpdate.kanban !== "done") {
          taskToUpdate.kanban = "in-progress";
          taskToUpdate.updatedAt = new Date().toISOString();
          writeJsonAtomic(TASKS_FILE, tasksData);
          logger.info("run-task", `Marked task ${taskId} as in-progress`);
        }
      } catch (err) {
        logger.error("run-task", `Failed to mark task ${taskId} as in-progress: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  });

  if (duplicatePid !== null) {
    logger.error("run-task", `Task ${taskId} is already running (pid: ${duplicatePid})`);
    process.exit(1);
  }

  logger.info("run-task", `Run ${activeRunId} created for task ${taskId} (agent: ${task.assignedTo}, session ${continuationIndex + 1})`);

  // 9. Build prompt and spawn Claude Code
  const runner = new AgentRunner(WORKSPACE_ROOT);
  let spawnedAgent = false;
  try {
    // Build immediately before runtime spawn; buildTaskPrompt preflights the dynamic privacy surface.
    let prompt = buildTaskPrompt(task.assignedTo, task, missionId ?? undefined);

    // 9.5. Add continuation header if resuming from a previous session
    if (isContinuation) {
      const contHeader = `## ⚡ CONTINUATION SESSION

This is session ${continuationIndex + 1}. Previous session(s) ran out of time before finishing.

**Important:**
- Check the task's notes field above — your prior progress summaries are there.
- Check the task's subtasks — some may already be marked done.
- Continue where you left off. Do NOT redo completed work.
- Focus on the remaining uncompleted items.

---

`;
      prompt = contHeader + prompt;
    }
    const taskRuntime = task.runtime;
    const taskCodexModel = task.codexModel;
    const agentPref = loadAgentPreferredRuntime(task.assignedTo);
    const effectiveRuntime = resolveRuntime(taskRuntime, agentPref);
    logger.info("run-task", `Runtime resolution: task=${taskRuntime ?? "(none)"} agent=${agentPref ?? "(none)"} → effective=${effectiveRuntime}`);
    const result = await executeTask(runner, {
      prompt,
      timeoutMinutes,
      skipPermissions,
      allowedTools,
      agentTeams: useAgentTeams,
      cwd: projectCwd,
      runtime: effectiveRuntime,
      codexModel: taskCodexModel,
      onSpawned: (pid) => {
        spawnedAgent = true;
        try {
          withDataWriteLock(ACTIVE_RUNS_FILE, () => {
            const runs = readActiveRuns();
            const run = runs.runs.find((r) => r.id === activeRunId);
            if (run) {
              run.pid = pid;
              writeActiveRuns(runs);
            }
          });
        } catch { /* non-fatal */ }
      },
    });

    const meta = result.meta;
    // Persist tandem/dual-review transcript into task notes so the user can see both runtimes' work.
    if ((effectiveRuntime === "tandem" || effectiveRuntime === "dual-review") && result.transcript) {
      try {
        appendTaskProgress(taskId, continuationIndex, result.transcript);
      } catch { /* non-fatal */ }
    }

    // Update run entry with final status + usage metadata.
    let finalStatus: "completed" | "failed" | "timeout" = "failed";
    let errorMsg = "";

    // Detect if we should continue after a timeout.
    const hitTimeout = result.timedOut || meta.subtype === "error_timeout";
    const shouldContinue = hitTimeout && continuationIndex < maxTaskContinuations;

    if (shouldContinue) {
      finalStatus = "completed";
      errorMsg = `Session ${continuationIndex + 1} timed out — continuing`;
    } else if (result.timedOut) {
      finalStatus = "timeout";
      errorMsg = `Timed out after ${timeoutMinutes} minutes (all ${continuationIndex + 1} session(s) exhausted)`;
    } else if (result.exitCode === 0) {
      finalStatus = "completed";
    } else {
      finalStatus = "failed";
      let errText = result.stderr?.trim()?.slice(0, 500);
      if (!errText && result.stdout?.trim()) {
        try {
          const parsed = JSON.parse(result.stdout);
          if (parsed.error) errText = String(parsed.error).slice(0, 500);
          else if (parsed.is_error) errText = String(parsed.result || "Unknown error").slice(0, 500);
        } catch {
          errText = result.stdout.trim().slice(0, 200);
        }
      }
      errorMsg = errText || `Exit code: ${result.exitCode}`;
    }

    withDataWriteLock(ACTIVE_RUNS_FILE, () => {
      const runs = readActiveRuns();
      const run = runs.runs.find((r) => r.id === activeRunId);
      if (!run) return;

      run.pid = result.pid;
      run.costUsd = meta.totalCostUsd;
      run.numTurns = meta.numTurns;
      run.status = finalStatus;
      run.error = errorMsg || null;
      run.completedAt = new Date().toISOString();
      run.exitCode = result.exitCode;
      writeActiveRuns(pruneOldRuns(runs));
    });

    const usageStr = meta.numTurns != null ? ` · turns=${meta.numTurns}` : "";
    logger.info(
      "run-task",
      `Run ${activeRunId} finished: status=${finalStatus}, exitCode=${result.exitCode}, timedOut=${result.timedOut}${usageStr}`
    );

    // ── Continuation path: spawn next session instead of completing/failing ──
    if (shouldContinue) {
      const summary = extractSummary(result.stdout);
      appendTaskProgress(taskId, continuationIndex, summary);

      logger.info("run-task", `Spawning continuation ${continuationIndex + 1} for task ${taskId}`);
      spawnContinuation(taskId, continuationIndex + 1, runId, source, agentTeams, missionId);
      // Exit — the continuation process takes over
      return;
    }

    // ── Post-run verification gate: success is not accepted until fresh checks pass ──
    if (finalStatus === "completed" && result.exitCode === 0) {
      try {
        const verificationSummary = runPostRunVerification(task.projectId, projectCwd);
        logger.info("run-task", `Post-run verification passed for ${taskId}: ${verificationSummary.replace(/\n/g, "; ")}`);
        appendTaskProgress(taskId, continuationIndex, `## Post-run Verification\n\n${verificationSummary}`);
      } catch (err) {
        errorMsg = `Post-run verification failed: ${err instanceof Error ? err.message : String(err)}`;
        finalStatus = "failed";
        logger.error("run-task", `${taskId} failed post-run verification: ${errorMsg}`);

        try {
          withDataWriteLock(ACTIVE_RUNS_FILE, () => {
            const verifyRuns = readActiveRuns();
            const verifyRun = verifyRuns.runs.find((r) => r.id === activeRunId);
            if (verifyRun) {
              verifyRun.status = "failed";
              verifyRun.error = errorMsg.slice(0, 1000);
              verifyRun.completedAt = new Date().toISOString();
              verifyRun.exitCode = result.exitCode;
              writeActiveRuns(pruneOldRuns(verifyRuns));
            }
          });
        } catch { /* non-fatal */ }
      }
    }

    // ── Normal completion path ──
    if (finalStatus === "completed" && result.exitCode === 0) {
      handleTaskCompletion(taskId, task.assignedTo, result.stdout);
    }

    // ── Failure path: all continuations exhausted ──
    if (finalStatus === "failed" || finalStatus === "timeout") {
      handleTaskFailure(taskId, task.assignedTo, errorMsg, continuationIndex);
    }

    // Chain dispatch: if this task is part of a mission, continue to next batch
    if (missionId) {
      try {
        handleProjectRunContinuation(missionId, taskId, {
          status: finalStatus,
          summary: extractSummary(result.stdout),
          agentId: task.assignedTo,
          taskTitle: task.title ?? taskId,
          errorMsg,
        });
      } catch (err) {
        logger.error("run-task", `Mission continuation failed: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  } catch (err) {
    const errorMsg = err instanceof Error ? err.message : String(err);
    // Update run as failed
    withDataWriteLock(ACTIVE_RUNS_FILE, () => {
      const runs = readActiveRuns();
      const run = runs.runs.find((r) => r.id === activeRunId);
      if (run) {
        run.status = "failed";
        run.error = errorMsg;
        run.completedAt = new Date().toISOString();
        writeActiveRuns(pruneOldRuns(runs));
      }
    });

    logger.error("run-task", `Run ${activeRunId} failed: ${errorMsg}`);

    // Log task_failed event
    if (!spawnedAgent) {
      resetTaskAfterLaunchFailure(taskId, errorMsg);
      handleTaskFailure(taskId, task.assignedTo, errorMsg, continuationIndex, {
        from: "system",
        to: "monitor-engineer",
        subjectPrefix: "Launch repair needed",
        body: `Mission Control failed before ${task.assignedTo} actually started. The task has been reset to not-started so it can be retried after repair.\n\nTask: ${task.title ?? taskId}\nAssigned agent: ${task.assignedTo}\nRun: ${activeRunId}\n\nError: ${errorMsg.slice(0, 500)}`,
      });
    } else {
      handleTaskFailure(taskId, task.assignedTo, errorMsg, continuationIndex);
    }

    // Still try mission continuation on failure
    if (missionId) {
      try {
        handleProjectRunContinuation(missionId, taskId, {
          status: "failed",
          summary: "(execution error)",
          agentId: task.assignedTo,
          taskTitle: task.title ?? taskId,
          errorMsg,
        });
      } catch (contErr) {
        logger.error("run-task", `Mission continuation failed after error: ${contErr instanceof Error ? contErr.message : String(contErr)}`);
      }
    }

    process.exit(1);
  }
}

main().catch((err) => {
  logger.error("run-task", `Unhandled error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
