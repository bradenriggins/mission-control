import { spawn, execSync, type ChildProcess } from "child_process";
import { existsSync, readFileSync } from "fs";
import path from "path";
import { logger } from "./logger";
import { loadConfig } from "./config";
import { validateBinary, buildSafeEnv, scrubCredentials } from "./security";
import type { SpawnOptions, SpawnResult, ClaudeOutputMeta, ClaudeUsage, CodexOutputMeta, CodexUsage, Runtime, CodexSandbox } from "./types";

// tree-kill for killing process trees on Windows
import treeKill from "tree-kill";

const WORKSPACE_ROOT = path.resolve(__dirname, "../../..");
const MAX_STDOUT_SIZE = 10_000_000; // 10MB max captured output

// ─── Claude Binary Detection ─────────────────────────────────────────────────

/**
 * Resolved Claude binary info.
 * On Windows, npm global installs create .cmd shim files that can't be
 * spawned directly with shell: false. Instead we resolve the underlying
 * JS entry point and spawn it via node.exe.
 */
interface ResolvedBinary {
  /** The binary to spawn (claude, claude.exe, or node.exe for .cmd shims) */
  bin: string;
  /** Extra args to prepend (the JS entry point path when using node.exe) */
  prefixArgs: string[];
  /** Original path for logging */
  originalPath: string;
}

// Cache the resolved binary to avoid repeated lookups
let cachedBinary: ResolvedBinary | null = null;

/**
 * Resolve the JS entry point from an npm .cmd shim file.
 * npm .cmd files contain: "%_prog%" "%dp0%\node_modules\...\cli.js" %*
 * We extract the relative path and resolve it.
 */
function resolveJsFromCmd(cmdPath: string): string | null {
  try {
    const content = readFileSync(cmdPath, "utf-8");
    // Match the pattern: "%dp0%\node_modules\...\cli.js" or similar
    const match = content.match(/%dp0%\\([^"]+\.js)/i) ||
                  content.match(/%dp0%\\([^\s"]+\.js)/i);
    if (match) {
      const dir = path.dirname(cmdPath);
      const jsPath = path.join(dir, match[1]);
      if (existsSync(jsPath)) {
        return jsPath;
      }
    }
  } catch { /* couldn't read .cmd file */ }

  // Fallback: check the standard npm global structure
  const dir = path.dirname(cmdPath);
  const standard = path.join(dir, "node_modules", "@anthropic-ai", "claude-code", "cli.js");
  if (existsSync(standard)) {
    return standard;
  }

  return null;
}

function findClaudeBinary(): ResolvedBinary {
  if (cachedBinary) return cachedBinary;

  // 1. Check config override
  try {
    const config = loadConfig();
    if (config.execution.claudeBinaryPath) {
      logger.info("runner", `Using configured binary path: ${config.execution.claudeBinaryPath}`);
      cachedBinary = {
        bin: config.execution.claudeBinaryPath,
        prefixArgs: [],
        originalPath: config.execution.claudeBinaryPath,
      };
      return cachedBinary;
    }
  } catch { /* config load failed, continue with auto-detect */ }

  // 2. Check common install locations (Windows + Unix)
  const candidates: string[] = [];

  if (process.platform === "win32") {
    const appData = process.env.APPDATA ?? "";
    const localAppData = process.env.LOCALAPPDATA ?? "";
    const userProfile = process.env.USERPROFILE ?? "";

    candidates.push(
      // npm global
      path.join(appData, "npm", "claude.cmd"),
      path.join(appData, "npm", "claude"),
      // pnpm global
      path.join(localAppData, "pnpm", "claude.cmd"),
      path.join(localAppData, "pnpm", "claude"),
      // User .local/bin (common on WSL-adjacent setups)
      path.join(userProfile, ".local", "bin", "claude"),
      path.join(userProfile, ".local", "bin", "claude.exe"),
    );
  } else {
    const home = process.env.HOME ?? "";
    candidates.push(
      path.join(home, ".local", "bin", "claude"),
      path.join(home, ".npm-global", "bin", "claude"),
      "/usr/local/bin/claude",
      "/usr/bin/claude",
    );
  }

  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) {
      logger.info("runner", `Found claude at: ${candidate}`);

      // On Windows, .cmd shims can't be spawned directly — resolve the JS entry point
      if (candidate.endsWith(".cmd")) {
        const jsEntry = resolveJsFromCmd(candidate);
        if (jsEntry) {
          logger.info("runner", `Resolved .cmd shim → ${jsEntry} (via node.exe)`);
          cachedBinary = {
            bin: process.execPath, // node.exe
            prefixArgs: [jsEntry],
            originalPath: candidate,
          };
          return cachedBinary;
        }
      }

      cachedBinary = { bin: candidate, prefixArgs: [], originalPath: candidate };
      return cachedBinary;
    }
  }

  // 3. Try which/where via execSync (catches PATH entries we missed)
  try {
    const cmd = process.platform === "win32" ? "where claude" : "which claude";
    const result = execSync(cmd, { encoding: "utf-8", timeout: 5000 })
      .trim()
      .split("\n")[0]
      .trim();
    if (result) {
      logger.info("runner", `Found claude via PATH: ${result}`);

      if (result.endsWith(".cmd")) {
        const jsEntry = resolveJsFromCmd(result);
        if (jsEntry) {
          logger.info("runner", `Resolved .cmd shim → ${jsEntry} (via node.exe)`);
          cachedBinary = {
            bin: process.execPath,
            prefixArgs: [jsEntry],
            originalPath: result,
          };
          return cachedBinary;
        }
      }

      cachedBinary = { bin: result, prefixArgs: [], originalPath: result };
      return cachedBinary;
    }
  } catch { /* not found in PATH */ }

  // 4. Fallback — return "claude" and let spawn fail with a descriptive error
  logger.warn("runner", "Could not auto-detect claude binary. Set 'claudeBinaryPath' in daemon-config.json or install Claude Code globally (npm i -g @anthropic-ai/claude-code)");
  return { bin: "claude", prefixArgs: [], originalPath: "claude" };
}

// ─── Codex CLI Binary Detection ──────────────────────────────────────────────

let cachedCodexBinary: ResolvedBinary | null = null;

function findCodexBinary(): ResolvedBinary {
  if (cachedCodexBinary) return cachedCodexBinary;

  const candidates: string[] = [];
  if (process.platform === "win32") {
    const appData = process.env.APPDATA ?? "";
    const localAppData = process.env.LOCALAPPDATA ?? "";
    const userProfile = process.env.USERPROFILE ?? "";
    candidates.push(
      path.join(appData, "npm", "codex.cmd"),
      path.join(appData, "npm", "codex"),
      path.join(localAppData, "pnpm", "codex.cmd"),
      path.join(localAppData, "pnpm", "codex"),
      path.join(userProfile, ".local", "bin", "codex"),
      path.join(userProfile, ".local", "bin", "codex.exe"),
    );
  } else {
    const home = process.env.HOME ?? "";
    candidates.push(
      path.join(home, ".local", "bin", "codex"),
      path.join(home, ".npm-global", "bin", "codex"),
      "/usr/local/bin/codex",
      "/usr/bin/codex",
    );
  }

  for (const candidate of candidates) {
    if (candidate && existsSync(candidate)) {
      logger.info("runner", `Found codex at: ${candidate}`);
      cachedCodexBinary = { bin: candidate, prefixArgs: [], originalPath: candidate };
      return cachedCodexBinary;
    }
  }

  try {
    const cmd = process.platform === "win32" ? "where codex" : "which codex";
    const result = execSync(cmd, { encoding: "utf-8", timeout: 5000 }).trim().split("\n")[0].trim();
    if (result) {
      logger.info("runner", `Found codex via PATH: ${result}`);
      cachedCodexBinary = { bin: result, prefixArgs: [], originalPath: result };
      return cachedCodexBinary;
    }
  } catch { /* not found */ }

  logger.warn("runner", "Could not auto-detect codex binary. Install @openai/codex globally.");
  return { bin: "codex", prefixArgs: [], originalPath: "codex" };
}

// ─── Claude Code Output Parser ───────────────────────────────────────────────

/**
 * Parse Claude Code's JSON stdout (--output-format json) into structured metadata.
 * Returns null-safe fields for every property. Handles non-JSON gracefully.
 */
export function parseClaudeOutput(stdout: string): ClaudeOutputMeta {
  const empty: ClaudeOutputMeta = {
    totalCostUsd: null,
    numTurns: null,
    subtype: null,
    sessionId: null,
    isError: false,
    usage: null,
  };

  try {
    const parsed = JSON.parse(stdout) as Record<string, unknown>;

    const meta: ClaudeOutputMeta = {
      totalCostUsd: typeof parsed.total_cost_usd === "number" ? parsed.total_cost_usd : null,
      numTurns: typeof parsed.num_turns === "number" ? parsed.num_turns : null,
      subtype: typeof parsed.subtype === "string" ? parsed.subtype : null,
      sessionId: typeof parsed.session_id === "string" ? parsed.session_id : null,
      isError: parsed.is_error === true,
      usage: null,
    };

    // Parse nested usage object
    if (parsed.usage && typeof parsed.usage === "object") {
      const u = parsed.usage as Record<string, unknown>;
      const usage: ClaudeUsage = {
        inputTokens: typeof u.input_tokens === "number" ? u.input_tokens : 0,
        outputTokens: typeof u.output_tokens === "number" ? u.output_tokens : 0,
        cacheReadInputTokens: typeof u.cache_read_input_tokens === "number" ? u.cache_read_input_tokens : 0,
        cacheCreationInputTokens: typeof u.cache_creation_input_tokens === "number" ? u.cache_creation_input_tokens : 0,
      };
      meta.usage = usage;
    }

    return meta;
  } catch {
    return empty;
  }
}

/**
 * Parse Codex CLI's --json stdout (newline-delimited JSON events).
 * Aggregates token_count events and captures last agent_message.
 */
export function parseCodexOutput(stdout: string): CodexOutputMeta {
  const empty: CodexOutputMeta = {
    totalCostUsd: null,
    numTurns: null,
    sessionId: null,
    isError: false,
    usage: null,
    lastMessage: null,
  };

  const lines = stdout.split(/\r?\n/).filter((l) => l.trim().startsWith("{"));
  if (lines.length === 0) return empty;

  let sessionId: string | null = null;
  let lastMessage: string | null = null;
  let isError = false;
  let numTurns = 0;
  const usage: CodexUsage = { inputTokens: 0, outputTokens: 0, cachedInputTokens: 0, reasoningOutputTokens: 0 };
  let sawUsage = false;

  for (const line of lines) {
    let evt: Record<string, unknown>;
    try { evt = JSON.parse(line) as Record<string, unknown>; } catch { continue; }
    const type = typeof evt.type === "string" ? (evt.type as string) : "";

    // thread.started / session.* — capture session id
    if (type === "thread.started" || type === "session.created" || type === "session.started" || type === "session_started") {
      const sid = evt.thread_id ?? evt.session_id;
      if (typeof sid === "string") sessionId = sid;
    }

    // turn.completed — usage block
    if (type === "turn.completed") {
      const u = evt.usage as Record<string, unknown> | undefined;
      if (u && typeof u === "object") {
        sawUsage = true;
        const inT = Number(u.input_tokens ?? u.prompt_tokens ?? 0);
        const outT = Number(u.output_tokens ?? u.completion_tokens ?? 0);
        const cached = Number(u.cached_input_tokens ?? u.cached_tokens ?? 0);
        const reasoning = Number(u.reasoning_output_tokens ?? 0);
        if (!Number.isNaN(inT)) usage.inputTokens += inT;
        if (!Number.isNaN(outT)) usage.outputTokens += outT;
        if (!Number.isNaN(cached)) usage.cachedInputTokens += cached;
        if (!Number.isNaN(reasoning)) usage.reasoningOutputTokens += reasoning;
      }
      numTurns += 1;
    }

    // item.completed with item.type=agent_message — capture text
    if (type === "item.completed") {
      const item = evt.item as Record<string, unknown> | undefined;
      if (item && typeof item === "object") {
        const itype = typeof item.type === "string" ? (item.type as string) : "";
        if (itype === "agent_message") {
          const t = item.text ?? item.message;
          if (typeof t === "string" && t.length > 0) lastMessage = t;
        }
      }
    }

    // legacy event shapes (defensive)
    if (type === "agent_message" || type === "agent_response") {
      const m = evt.message ?? evt.text;
      if (typeof m === "string") lastMessage = m;
    }
    if (type === "token_count" || type === "token_counts") {
      sawUsage = true;
      const inT = Number(evt.input_tokens ?? evt.prompt_tokens ?? 0);
      const outT = Number(evt.output_tokens ?? evt.completion_tokens ?? 0);
      const cached = Number(evt.cached_input_tokens ?? evt.cached_tokens ?? 0);
      const reasoning = Number(evt.reasoning_output_tokens ?? 0);
      if (!Number.isNaN(inT)) usage.inputTokens += inT;
      if (!Number.isNaN(outT)) usage.outputTokens += outT;
      if (!Number.isNaN(cached)) usage.cachedInputTokens += cached;
      if (!Number.isNaN(reasoning)) usage.reasoningOutputTokens += reasoning;
    }
    if (type === "error") {
      isError = true;
    }
  }

  return {
    totalCostUsd: null,
    numTurns: numTurns > 0 ? numTurns : null,
    sessionId,
    isError,
    usage: sawUsage ? usage : null,
    lastMessage,
  };
}

// ─── Agent Runner ────────────────────────────────────────────────────────────

export class AgentRunner {
  private cwd: string;

  constructor(cwd?: string) {
    this.cwd = cwd ?? WORKSPACE_ROOT;
  }

  /**
   * Spawn a Claude Code session with the given prompt.
   * Returns when the process exits or times out.
   */
  async spawnAgent(opts: SpawnOptions): Promise<SpawnResult & { pid: number }> {
    const runtime: Runtime = opts.runtime ?? "claude";
    const resolved = runtime === "codex" ? findCodexBinary() : findClaudeBinary();

    if (!validateBinary(resolved.originalPath)) {
      throw new Error(`Security: binary "${resolved.originalPath}" is not in the allowed list`);
    }

    // Build args array (NOT string interpolation — prevents shell injection)
    // prefixArgs contains the JS entry point when spawning via node.exe
    const args: string[] = [...resolved.prefixArgs];

    if (runtime === "codex") {
      const sandbox: CodexSandbox = opts.codexSandbox ?? "danger-full-access";
      args.push(
        "exec",
        "--cd", opts.cwd || this.cwd,
        "-s", sandbox,
        "--skip-git-repo-check",
        "--json",
      );
      if (opts.codexModel) args.push("-m", opts.codexModel);
      if (sandbox === "danger-full-access") args.push("--dangerously-bypass-approvals-and-sandbox");
      args.push(opts.prompt);
      logger.info("runner", `Codex spawn — sandbox=${sandbox} model=${opts.codexModel ?? "(default)"}`);
    } else {
      args.push(
        "-p", opts.prompt,
        "--output-format", "json",
      );
      if (opts.skipPermissions) {
        args.push("--dangerously-skip-permissions");
        logger.security("runner", "Spawning with --dangerously-skip-permissions");
      } else if (opts.allowedTools && opts.allowedTools.length > 0) {
        args.push("--allowedTools", ...opts.allowedTools);
        logger.info("runner", `Allowed tools: ${opts.allowedTools.join(", ")}`);
      }
    }

    const safeEnv = buildSafeEnv({ agentTeams: opts.agentTeams });

    logger.debug("runner", `Spawning: ${resolved.bin} ${resolved.prefixArgs.length ? resolved.prefixArgs[0] + " " : ""}${runtime === "codex" ? "exec <prompt>" : "-p \"<prompt>\""}`);
    logger.debug("runner", `CWD: ${opts.cwd || this.cwd}`);

    return new Promise<SpawnResult & { pid: number }>((resolve) => {
      const child: ChildProcess = spawn(resolved.bin, args, {
        cwd: opts.cwd || this.cwd,
        env: safeEnv as NodeJS.ProcessEnv,
        stdio: ["ignore", "pipe", "pipe"] as const,
        windowsHide: true,
      });

      const pid = child.pid ?? 0;

      // Notify caller of PID immediately after spawn (for tracking in respond-runs, etc.)
      opts.onSpawned?.(pid);

      let stdout = "";
      let stderr = "";
      let timedOut = false;
      let settled = false;

      // Capture stdout with size limit
      child.stdout?.on("data", (chunk: Buffer) => {
        if (stdout.length < MAX_STDOUT_SIZE) {
          stdout += chunk.toString();
        }
      });

      // Capture stderr with size limit
      child.stderr?.on("data", (chunk: Buffer) => {
        if (stderr.length < MAX_STDOUT_SIZE) {
          stderr += chunk.toString();
        }
      });

      // Timeout enforcement
      const timeoutMs = opts.timeoutMinutes * 60 * 1000;
      const timer = setTimeout(() => {
        if (settled) return;
        timedOut = true;
        logger.warn("runner", `Process ${pid} timed out after ${opts.timeoutMinutes} minutes — killing`);

        // Kill the entire process tree (important on Windows)
        treeKill(pid, "SIGTERM", (err?: Error) => {
          if (err) {
            logger.error("runner", `Failed to kill process tree ${pid}: ${err.message}`);
            try { child.kill("SIGKILL"); } catch { /* best effort */ }
          }
        });
      }, timeoutMs);

      // Process exit
      child.on("close", (exitCode: number | null) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);

        // Diagnostic logging on failure — helps debug silent exit code 1 issues
        if (exitCode !== null && exitCode !== 0 && !timedOut) {
          if (stderr.trim()) {
            logger.error("runner", `Process ${pid} stderr: ${scrubCredentials(stderr.slice(0, 500))}`);
          }
          if (stdout.trim()) {
            logger.debug("runner", `Process ${pid} stdout (first 500 chars): ${scrubCredentials(stdout.slice(0, 500))}`);
          }
          if (!stderr.trim() && !stdout.trim()) {
            logger.warn("runner", `Process ${pid} exited with code ${exitCode} but produced no output`);
          }
        }

        resolve({
          pid,
          exitCode,
          stdout: scrubCredentials(stdout),
          stderr: scrubCredentials(stderr),
          timedOut,
        });
      });

      // Spawn error (binary not found, etc.)
      child.on("error", (err: Error) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);

        const binPath = resolved.originalPath;
        if (err.message.includes("ENOENT")) {
          const which = runtime === "codex" ? "Codex" : "Claude";
          logger.error("runner", `${which} binary not found (${binPath}). For codex: npm i -g @openai/codex. For claude: npm i -g @anthropic-ai/claude-code`);
          if (runtime === "codex") cachedCodexBinary = null; else cachedBinary = null;
        } else {
          logger.error("runner", `Spawn error: ${err.message}`);
        }
        resolve({
          pid,
          exitCode: 1,
          stdout: "",
          stderr: err.message.includes("ENOENT")
            ? (runtime === "codex"
                ? `Codex binary not found. Install Codex CLI: npm i -g @openai/codex`
                : `Claude binary not found. Install Claude Code (npm i -g @anthropic-ai/claude-code) or set "claudeBinaryPath" in Daemon config.`)
            : scrubCredentials(err.message),
          timedOut: false,
        });
      });
    });
  }

  /**
   * Kill a running agent session by PID.
   */
  killSession(pid: number): Promise<void> {
    return new Promise((resolve) => {
      treeKill(pid, "SIGTERM", (err?: Error) => {
        if (err) {
          logger.error("runner", `Failed to kill session ${pid}: ${err.message}`);
        } else {
          logger.info("runner", `Killed session ${pid}`);
        }
        resolve();
      });
    });
  }
}
