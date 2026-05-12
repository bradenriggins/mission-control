/**
 * Runtime orchestration for Mission Control.
 *
 * Wraps AgentRunner.spawnAgent to support 4 patterns:
 *   1. claude        — single Claude Code spawn (default)
 *   2. codex         — single Codex CLI spawn
 *   3. tandem        — parallel Claude + Codex on same prompt, results compared
 *   4. dual-review   — producer runs, reviewer runs with producer output as input
 */

import { logger } from "./logger";
import { AgentRunner, parseClaudeOutput, parseCodexOutput } from "./runner";
import type { ClaudeOutputMeta, CodexOutputMeta, Runtime, SpawnOptions } from "./types";

export type TaskRuntime = "claude" | "codex" | "tandem" | "dual-review";

export interface UnifiedMeta {
  totalCostUsd: number | null;
  numTurns: number | null;
  subtype: string | null;
  sessionId: string | null;
  isError: boolean;
  claude?: ClaudeOutputMeta;
  codex?: CodexOutputMeta;
}

export interface UnifiedResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  pid: number;
  meta: UnifiedMeta;
  transcript: string;
}

export interface ExecuteOpts extends Omit<SpawnOptions, "runtime"> {
  runtime: TaskRuntime;
  codexModel?: string;
  dualReviewProducer?: Runtime;
}

async function spawnOne(
  runner: AgentRunner,
  runtime: Runtime,
  opts: ExecuteOpts,
): Promise<UnifiedResult> {
  const result = await runner.spawnAgent({
    prompt: opts.prompt,
    timeoutMinutes: opts.timeoutMinutes,
    skipPermissions: opts.skipPermissions,
    allowedTools: opts.allowedTools,
    agentTeams: opts.agentTeams,
    cwd: opts.cwd,
    onSpawned: opts.onSpawned,
    runtime,
    codexModel: opts.codexModel,
  });

  if (runtime === "codex") {
    const cmeta = parseCodexOutput(result.stdout);
    const meta: UnifiedMeta = {
      totalCostUsd: null,
      numTurns: cmeta.numTurns,
      subtype: result.timedOut ? "error_timeout" : (cmeta.isError ? "error" : "success"),
      sessionId: cmeta.sessionId,
      isError: cmeta.isError,
      codex: cmeta,
    };
    return {
      exitCode: result.exitCode,
      stdout: result.stdout,
      stderr: result.stderr,
      timedOut: result.timedOut,
      pid: result.pid,
      meta,
      transcript: cmeta.lastMessage ?? "",
    };
  }

  const claudeMeta = parseClaudeOutput(result.stdout);
  return {
    exitCode: result.exitCode,
    stdout: result.stdout,
    stderr: result.stderr,
    timedOut: result.timedOut,
    pid: result.pid,
    meta: {
      totalCostUsd: claudeMeta.totalCostUsd,
      numTurns: claudeMeta.numTurns,
      subtype: claudeMeta.subtype,
      sessionId: claudeMeta.sessionId,
      isError: claudeMeta.isError,
      claude: claudeMeta,
    },
    transcript: "",
  };
}

async function spawnTandem(
  runner: AgentRunner,
  opts: ExecuteOpts,
): Promise<UnifiedResult> {
  logger.info("orchestrate", "Tandem mode — spawning Claude + Codex in parallel");
  const tandemPrompt = `${opts.prompt}\n\n---\n**TANDEM MODE**: A peer agent (the other runtime) is running this task in parallel. Focus on your strengths and produce your best independent solution. Results from both runtimes will be compared against acceptance criteria.`;

  let codexPid = 0;
  // Keep the run\'s tracked PID = orchestrator process so /api/runs PID-liveness check
  // does not mis-mark this run as "failed" mid-flight.
  const parentPid = process.pid;
  const updateParentPid = opts.onSpawned;
  updateParentPid?.(parentPid);
  const claudePromise = spawnOne(runner, "claude", {
    ...opts,
    prompt: tandemPrompt,
    onSpawned: () => updateParentPid?.(parentPid),
  });
  const codexPromise = spawnOne(runner, "codex", {
    ...opts,
    prompt: tandemPrompt,
    onSpawned: (pid) => { codexPid = pid; updateParentPid?.(parentPid); },
  });

  const [claudeRes, codexRes] = await Promise.all([claudePromise, codexPromise]);

  const claudeOK = claudeRes.exitCode === 0 && !claudeRes.timedOut && !claudeRes.meta.isError;
  const codexOK = codexRes.exitCode === 0 && !codexRes.timedOut && !codexRes.meta.isError;
  const bothOK = claudeOK && codexOK;
  const eitherTimedOut = claudeRes.timedOut || codexRes.timedOut;

  const transcript = [
    "=== TANDEM RUN ===",
    "",
    "── Claude session ──",
    `exit=${claudeRes.exitCode} turns=${claudeRes.meta.numTurns ?? "?"} cost=${claudeRes.meta.totalCostUsd ?? "n/a"}`,
    claudeRes.stderr.slice(0, 800),
    "",
    "── Codex session ──",
    `exit=${codexRes.exitCode} turns=${codexRes.meta.numTurns ?? "?"} pid=${codexPid}`,
    codexRes.meta.codex?.lastMessage?.slice(0, 1500) ?? "(no agent_message)",
    codexRes.stderr.slice(0, 400),
  ].join("\n");

  const tandemExit = bothOK ? 0 : ((claudeRes.exitCode && claudeRes.exitCode !== 0) ? claudeRes.exitCode : ((codexRes.exitCode && codexRes.exitCode !== 0) ? codexRes.exitCode : 2));
  return {
    exitCode: tandemExit,
    stdout: claudeRes.stdout,
    stderr: [claudeRes.stderr, codexRes.stderr].filter(Boolean).join("\n--- codex stderr ---\n"),
    timedOut: eitherTimedOut,
    pid: claudeRes.pid,
    meta: {
      totalCostUsd: claudeRes.meta.totalCostUsd,
      numTurns: (claudeRes.meta.numTurns ?? 0) + (codexRes.meta.numTurns ?? 0),
      subtype: bothOK ? "success" : (eitherTimedOut ? "error_timeout" : "error_tandem_disagreement"),
      sessionId: claudeRes.meta.sessionId,
      isError: !bothOK,
      claude: claudeRes.meta.claude,
      codex: codexRes.meta.codex,
    },
    transcript,
  };
}

async function spawnDualReview(
  runner: AgentRunner,
  opts: ExecuteOpts,
): Promise<UnifiedResult> {
  const producer: Runtime = opts.dualReviewProducer ?? "claude";
  const reviewer: Runtime = producer === "claude" ? "codex" : "claude";

  logger.info("orchestrate", `Dual-review mode — producer=${producer} reviewer=${reviewer}`);

  const parentPid = process.pid;
  const updateParentPid = opts.onSpawned;
  updateParentPid?.(parentPid);
  const producerPrompt = `${opts.prompt}\n\n---\n**DUAL-REVIEW PRODUCER**: You are the primary executor. A peer reviewer will validate your work against the acceptance criteria after you finish. Produce a clean, verifiable result.`;
  const prodRes = await spawnOne(runner, producer, {
    ...opts,
    prompt: producerPrompt,
    onSpawned: () => updateParentPid?.(parentPid),
  });

  const producerOutput = (producer === "codex"
    ? prodRes.meta.codex?.lastMessage ?? prodRes.stdout
    : prodRes.stdout).slice(0, 8000);

  const reviewerPrompt = [
    "**DUAL-REVIEW REVIEWER ROLE**",
    "",
    "A peer producer just completed this task:",
    "",
    "──────── ORIGINAL TASK PROMPT ────────",
    opts.prompt,
    "──────── END TASK PROMPT ────────",
    "",
    "──────── PRODUCER OUTPUT ────────",
    producerOutput,
    "──────── END PRODUCER OUTPUT ────────",
    "",
    "Your job: independently verify the producer's work against the acceptance criteria.",
    "1. Read the relevant code/files yourself (do not trust the producer's summary).",
    "2. Run any tests or smoke-checks needed.",
    "3. Write a verdict at the end of your reply in one of these exact forms:",
    "   VERDICT: PASS — <one-sentence reason>",
    "   VERDICT: FAIL — <one-sentence reason and what needs fixing>",
    "",
    "Be skeptical. Producers sometimes claim success when something is still broken.",
  ].join("\n");

  const reviewRes = await spawnOne(runner, reviewer, {
    ...opts,
    prompt: reviewerPrompt,
    onSpawned: () => updateParentPid?.(parentPid),
  });

  const reviewText = reviewer === "codex"
    ? reviewRes.meta.codex?.lastMessage ?? reviewRes.stdout
    : reviewRes.stdout;
  const verdictPass = /VERDICT:\s*PASS/i.test(reviewText);
  const verdictFail = /VERDICT:\s*FAIL/i.test(reviewText);

  const transcript = [
    "=== DUAL-REVIEW ===",
    `Producer (${producer}): exit=${prodRes.exitCode} turns=${prodRes.meta.numTurns ?? "?"}`,
    `Reviewer (${reviewer}): exit=${reviewRes.exitCode} turns=${reviewRes.meta.numTurns ?? "?"}`,
    "",
    "Reviewer's verdict-bearing reply:",
    reviewText.slice(-2000),
  ].join("\n");

  const producerOK = prodRes.exitCode === 0 && !prodRes.timedOut && !prodRes.meta.isError;
  const reviewerOK = reviewRes.exitCode === 0 && !reviewRes.timedOut && !reviewRes.meta.isError;
  const overallOK = producerOK && reviewerOK && verdictPass && !verdictFail;

  // Synthetic exitCode: if overall verdict is failure but both children exited 0,
  // surface non-zero (2) so the daemon marks the run failed and task NOT done.
  const drExit = overallOK ? 0 : ((prodRes.exitCode && prodRes.exitCode !== 0) ? prodRes.exitCode : ((reviewRes.exitCode && reviewRes.exitCode !== 0) ? reviewRes.exitCode : 2));
  return {
    exitCode: drExit,
    stdout: producer === "claude" ? prodRes.stdout : reviewRes.stdout,
    stderr: [prodRes.stderr, reviewRes.stderr].filter(Boolean).join("\n--- reviewer stderr ---\n"),
    timedOut: prodRes.timedOut || reviewRes.timedOut,
    pid: prodRes.pid,
    meta: {
      totalCostUsd: (prodRes.meta.totalCostUsd ?? 0) + (reviewRes.meta.totalCostUsd ?? 0) || null,
      numTurns: (prodRes.meta.numTurns ?? 0) + (reviewRes.meta.numTurns ?? 0),
      subtype: overallOK ? "success" : (verdictFail ? "error_review_failed" : "error_review_inconclusive"),
      sessionId: prodRes.meta.sessionId,
      isError: !overallOK,
      claude: producer === "claude" ? prodRes.meta.claude : reviewRes.meta.claude,
      codex: producer === "codex" ? prodRes.meta.codex : reviewRes.meta.codex,
    },
    transcript,
  };
}

export async function executeTask(
  runner: AgentRunner,
  opts: ExecuteOpts,
): Promise<UnifiedResult> {
  switch (opts.runtime) {
    case "codex":
      return spawnOne(runner, "codex", opts);
    case "tandem":
      return spawnTandem(runner, opts);
    case "dual-review":
      return spawnDualReview(runner, opts);
    case "claude":
    default:
      return spawnOne(runner, "claude", opts);
  }
}

export function resolveRuntime(
  taskRuntime: string | undefined | null,
  agentPreferredRuntime: string | undefined | null,
): TaskRuntime {
  const valid: TaskRuntime[] = ["claude", "codex", "tandem", "dual-review"];
  const fromTask = (taskRuntime && valid.includes(taskRuntime as TaskRuntime)) ? (taskRuntime as TaskRuntime) : null;
  if (fromTask) return fromTask;
  const fromAgent = (agentPreferredRuntime && valid.includes(agentPreferredRuntime as TaskRuntime))
    ? (agentPreferredRuntime as TaskRuntime)
    : null;
  if (fromAgent) return fromAgent;
  return "claude";
}
