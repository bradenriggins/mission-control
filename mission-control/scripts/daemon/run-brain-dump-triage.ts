/**
 * run-brain-dump-triage.ts — Standalone script to auto-triage brain dump entries.
 *
 * Usage:
 *   node --import tsx scripts/daemon/run-brain-dump-triage.ts <entryId1> [entryId2] [entryId3] ...
 *
 * This script:
 *   1. Reads the specified brain dump entries
 *   2. Loads workspace context (projects, goals, agents)
 *   3. Builds a prompt for Claude to categorize and create tasks
 *   4. Spawns Claude Code to process the entries
 */

import { readFileSync, existsSync } from "fs";
import path from "path";
import { AgentRunner } from "./runner";
import { loadConfig } from "./config";
import { logger } from "./logger";
import { withDataWriteLock, writeJsonAtomicLocked } from "./state-lock";
import { assertPromptPrivacyPreflight } from "./security";

// ─── Paths ──────────────────────────────────────────────────────────────────

const DATA_DIR = path.resolve(__dirname, "../../data");
const TASKS_FILE = path.join(DATA_DIR, "tasks.json");
const BRAIN_DUMP_FILE = path.join(DATA_DIR, "brain-dump.json");
const WORKSPACE_ROOT = path.resolve(__dirname, "../../..");

// ─── Data Types ─────────────────────────────────────────────────────────────

interface BrainDumpEntry {
  id: string;
  content: string;
  capturedAt: string;
  processed: boolean;
  convertedTo: string | null;
  tags: string[];
}

interface ProjectDef {
  id: string;
  name: string;
  description: string;
  status: string;
}

interface GoalDef {
  id: string;
  title: string;
  type: string;
  status: string;
  projectId: string | null;
}

interface AgentDef {
  id: string;
  name: string;
  description: string;
  status: string;
}

interface TriageTaskProposal {
  brainDumpId: string;
  title: string;
  description: string;
  importance: "important" | "not-important";
  urgency: "urgent" | "not-urgent";
  projectId: string | null;
  milestoneId: string | null;
  assignedTo: string;
  subtasks?: Array<{ title: string; done?: boolean }>;
  estimatedMinutes?: number | null;
  acceptanceCriteria?: string[];
  tags?: string[];
}

interface TriageOutput {
  tasks: TriageTaskProposal[];
}

// ─── Data Reading ───────────────────────────────────────────────────────────

function readJSON<T>(filename: string): T | null {
  try {
    const filePath = path.join(DATA_DIR, filename);
    if (!existsSync(filePath)) return null;
    return JSON.parse(readFileSync(filePath, "utf-8")) as T;
  } catch {
    return null;
  }
}

// ─── Prompt Construction ────────────────────────────────────────────────────

function buildTriagePrompt(entries: BrainDumpEntry[]): string {
  const projects = readJSON<{ projects: ProjectDef[] }>("projects.json")?.projects.filter(
    (p) => p.status === "active"
  ) ?? [];
  const goals = readJSON<{ goals: GoalDef[] }>("goals.json")?.goals ?? [];
  const agents = readJSON<{ agents: AgentDef[] }>("agents.json")?.agents.filter(
    (a) => a.status === "active"
  ) ?? [];

  const lines: string[] = [];

  lines.push("# Brain Dump Auto-Triage");
  lines.push("");
  lines.push("You are a task management assistant. Your job is to convert unprocessed brain dump entries into well-structured tasks.");
  lines.push("");

  // Workspace context
  lines.push("## Available Missions (Projects)");
  if (projects.length === 0) {
    lines.push("- None currently active");
  } else {
    for (const p of projects) {
      lines.push(`- **${p.name}** (id: \`${p.id}\`): ${p.description}`);
    }
  }
  lines.push("");

  lines.push("## Active Objectives (Goals)");
  if (goals.length === 0) {
    lines.push("- None defined");
  } else {
    for (const g of goals) {
      const proj = g.projectId ? projects.find((p) => p.id === g.projectId)?.name : null;
      lines.push(`- **${g.title}** (id: \`${g.id}\`, type: ${g.type}, status: ${g.status}${proj ? `, mission: ${proj}` : ""})`);
    }
  }
  lines.push("");

  lines.push("## Available AI Agents");
  for (const a of agents) {
    lines.push(`- **${a.name}** (id: \`${a.id}\`): ${a.description}`);
  }
  lines.push("");

  // Entries to triage
  lines.push("## Brain Dump Entries to Triage");
  lines.push("");
  for (const entry of entries) {
    lines.push(`### Entry \`${entry.id}\``);
    lines.push(`- Content: "${entry.content}"`);
    lines.push(`- Captured: ${entry.capturedAt}`);
    if (entry.tags.length > 0) {
      lines.push(`- Tags: ${entry.tags.join(", ")}`);
    }
    lines.push("");
  }

  // Instructions
  lines.push("---");
  lines.push("");
  lines.push("## Your Task");
  lines.push("");
  lines.push("For each brain dump entry above:");
  lines.push("");
  lines.push("1. **Categorize** using the Eisenhower Matrix:");
  lines.push("   - importance: `\"important\"` or `\"not-important\"`");
  lines.push("   - urgency: `\"urgent\"` or `\"not-urgent\"`");
  lines.push("");
  lines.push("2. **Propose a task** for Mission Control to create. Do NOT edit `mission-control/data/tasks.json` or `mission-control/data/brain-dump.json` directly.");
  lines.push("3. Return ONLY a JSON object in this exact shape, with one item per entry:");
  lines.push("```json");
  lines.push("{");
  lines.push("  \"tasks\": [");
  lines.push("    {");
  lines.push("      \"brainDumpId\": \"bd_example\",");
  lines.push("      \"title\": \"Clear action title\",");
  lines.push("      \"description\": \"Expanded context\",");
  lines.push("      \"importance\": \"important\",");
  lines.push("      \"urgency\": \"urgent\",");
  lines.push("      \"projectId\": null,");
  lines.push("      \"milestoneId\": null,");
  lines.push("      \"assignedTo\": \"me\",");
  lines.push("      \"subtasks\": [],");
  lines.push("      \"estimatedMinutes\": null,");
  lines.push("      \"acceptanceCriteria\": [],");
  lines.push("      \"tags\": []");
  lines.push("    }");
  lines.push("  ]");
  lines.push("}");
  lines.push("```");
  lines.push("");
  lines.push("Mission Control will validate your JSON and perform all state updates under its data lock.");
  lines.push("Do not include commentary outside the JSON.");

  const prompt = lines.join("\n");
  assertPromptPrivacyPreflight(prompt);
  return prompt;
}


function extractAgentText(stdout: string): string {
  try {
    const parsed = JSON.parse(stdout) as Record<string, unknown>;
    if (typeof parsed.result === "string") return parsed.result;
  } catch {
    // Fall through to raw stdout.
  }
  return stdout;
}

function parseTriageOutput(stdout: string): TriageOutput {
  const text = extractAgentText(stdout).trim();
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i)?.[1]?.trim();
  const candidate = fenced ?? text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1);
  const parsed = JSON.parse(candidate) as Partial<TriageOutput>;
  if (!Array.isArray(parsed.tasks)) {
    throw new Error("Triage output did not include a tasks array");
  }
  return { tasks: parsed.tasks as TriageTaskProposal[] };
}

function cleanString(value: unknown, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : fallback;
}

function cleanNullableString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function applyTriageOutput(entries: BrainDumpEntry[], stdout: string): number {
  const output = parseTriageOutput(stdout);
  const entryIds = new Set(entries.map((entry) => entry.id));
  const now = new Date().toISOString();
  let createdCount = 0;

  return withDataWriteLock(TASKS_FILE, () => {
    const tasksData = readJSON<{ tasks: Array<Record<string, unknown>> }>("tasks.json") ?? { tasks: [] };
    const dumpData = readJSON<{ entries: BrainDumpEntry[] }>("brain-dump.json");
    if (!dumpData) throw new Error("Could not re-read brain-dump.json while applying triage output");

    for (const proposal of output.tasks) {
      if (!entryIds.has(proposal.brainDumpId)) continue;
      const entry = dumpData.entries.find((candidate) => candidate.id === proposal.brainDumpId && !candidate.processed);
      if (!entry) continue;

      const taskId = `task_${Date.now()}_${createdCount}`;
      tasksData.tasks.push({
        id: taskId,
        title: cleanString(proposal.title, entry.content.slice(0, 80) || "Triaged brain dump item"),
        description: cleanString(proposal.description, entry.content),
        importance: proposal.importance === "not-important" ? "not-important" : "important",
        urgency: proposal.urgency === "not-urgent" ? "not-urgent" : "urgent",
        kanban: "not-started",
        projectId: cleanNullableString(proposal.projectId),
        milestoneId: cleanNullableString(proposal.milestoneId),
        assignedTo: cleanString(proposal.assignedTo, "me"),
        collaborators: [],
        dailyActions: [],
        subtasks: Array.isArray(proposal.subtasks)
          ? proposal.subtasks.map((subtask) => ({ title: cleanString(subtask.title, "Follow-up"), done: subtask.done === true }))
          : [],
        blockedBy: [],
        estimatedMinutes: typeof proposal.estimatedMinutes === "number" ? proposal.estimatedMinutes : null,
        actualMinutes: null,
        acceptanceCriteria: Array.isArray(proposal.acceptanceCriteria) ? proposal.acceptanceCriteria.filter((item) => typeof item === "string") : [],
        fieldTaskIds: [],
        comments: [],
        tags: Array.isArray(proposal.tags) ? proposal.tags.filter((item) => typeof item === "string") : entry.tags,
        notes: "",
        createdAt: now,
        updatedAt: now,
        dueDate: null,
        completedAt: null,
        deletedAt: null,
      });

      entry.processed = true;
      entry.convertedTo = taskId;
      createdCount++;
    }

    writeJsonAtomicLocked(TASKS_FILE, tasksData);
    writeJsonAtomicLocked(BRAIN_DUMP_FILE, dumpData);
    return createdCount;
  });
}

// ─── CLI Argument Parsing ───────────────────────────────────────────────────

function parseArgs(): { entryIds: string[] } {
  const entryIds = process.argv.slice(2);

  if (entryIds.length === 0) {
    console.error("Usage: run-brain-dump-triage.ts <entryId1> [entryId2] ...");
    process.exit(1);
  }

  return { entryIds };
}

// ─── Main ───────────────────────────────────────────────────────────────────

async function main() {
  const { entryIds } = parseArgs();

  logger.info("brain-dump-triage", `Starting auto-triage for ${entryIds.length} entries: ${entryIds.join(", ")}`);

  // 1. Read entries
  const dumpData = readJSON<{ entries: BrainDumpEntry[] }>("brain-dump.json");
  if (!dumpData) {
    logger.error("brain-dump-triage", "Could not read brain-dump.json");
    process.exit(1);
  }

  const entries = dumpData.entries.filter(
    (e) => entryIds.includes(e.id) && !e.processed
  );

  if (entries.length === 0) {
    logger.error("brain-dump-triage", "No unprocessed entries found matching the provided IDs");
    process.exit(1);
  }

  // 2. Load execution config
  const config = loadConfig();
  const { timeoutMinutes, skipPermissions, allowedTools } = config.execution;

  // 3. Build prompt
  const prompt = buildTriagePrompt(entries);

  // 4. Spawn Claude Code
  const runner = new AgentRunner(WORKSPACE_ROOT);
  try {
    const result = await runner.spawnAgent({
      prompt,
      timeoutMinutes: Math.min(timeoutMinutes, 10), // Cap at 10 minutes
      skipPermissions,
      allowedTools,
      cwd: WORKSPACE_ROOT,
    });

    if (result.exitCode === 0) {
      const createdCount = applyTriageOutput(entries, result.stdout);
      logger.info("brain-dump-triage", `Auto-triage completed for ${entries.length} entries; created ${createdCount} task(s)`);
    } else {
      logger.error(
        "brain-dump-triage",
        `Auto-triage failed: exit code ${result.exitCode}`
      );
    }
  } catch (err) {
    logger.error(
      "brain-dump-triage",
      `Auto-triage error: ${err instanceof Error ? err.message : String(err)}`
    );
    process.exit(1);
  }
}

main().catch((err) => {
  logger.error("brain-dump-triage", `Unhandled error: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
