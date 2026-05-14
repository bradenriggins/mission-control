import { existsSync, readFileSync } from "fs";
import { execFileSync, execSync } from "child_process";
import path from "path";

const DEFAULT_WORKSPACE_ROOT = path.resolve(__dirname, "../../..");
const IS_STAGING_WORKSPACE = DEFAULT_WORKSPACE_ROOT.startsWith("/home/deploy/staging/mission-control");
const DEFAULT_MC_ETC_DIR = process.env.CHCP_MC_ETC_DIR || (IS_STAGING_WORKSPACE ? "/home/deploy/staging/mc-etc" : "/etc/mission-control");
const DEFAULT_PROJECT_CWDS_FILE = `${DEFAULT_MC_ETC_DIR}/project-cwds.json`;
const DEFAULT_MC_ROOT = process.env.CHCP_MC_ROOT || (IS_STAGING_WORKSPACE ? "/home/deploy/staging/mission-control/mission-control" : "/opt/mission-control/mission-control");
const DEFAULT_CHCP_KIT_ROOT = process.env.CHCP_TEAM_KIT_ROOT || (IS_STAGING_WORKSPACE ? "/home/deploy/staging/chcp-team-agent-kit" : "/opt/chcp-team-agent-kit");
const COMPLIANCE_PROJECT_ID = "proj_s4ut0lIHhOdY";
const KNOWN_MC_ROOTS = new Set([DEFAULT_MC_ROOT, "/opt/mission-control/mission-control", "/home/deploy/staging/mission-control/mission-control"]);
const KNOWN_CHCP_KIT_ROOTS = new Set([DEFAULT_CHCP_KIT_ROOT, "/opt/chcp-team-agent-kit", "/home/deploy/staging/chcp-team-agent-kit"]);

export interface ResolveProjectCwdOptions {
  configPath?: string;
  workspaceRoot?: string;
  exists?: (candidate: string) => boolean;
  readFile?: (candidate: string) => string;
}

export interface VerificationCommand {
  label: string;
  command: string;
  cwd: string;
  timeoutMs: number;
}

export interface PostRunVerificationOptions {
  exec?: (command: string, commandOptions: { cwd: string; timeout: number }) => string | Buffer;
}

export interface PreSpawnCheckOptions {
  commandPath?: string;
  timeoutMs?: number;
  exists?: (candidate: string) => boolean;
  execFile?: (command: string, args: string[], options: { encoding: BufferEncoding; timeout: number }) => string;
}

function outputFromError(err: unknown): string {
  if (err && typeof err === "object") {
    const maybe = err as { stdout?: Buffer | string; stderr?: Buffer | string; message?: string };
    const stderr = maybe.stderr ? String(maybe.stderr).trim() : "";
    const stdout = maybe.stdout ? String(maybe.stdout).trim() : "";
    if (stderr) return stderr;
    if (stdout) return stdout;
    if (maybe.message) return maybe.message;
  }
  return String(err);
}

function requireAbsoluteExistingCwd(projectId: string, cwd: unknown, exists: (candidate: string) => boolean): string {
  if (typeof cwd !== "string" || cwd.trim().length === 0) {
    throw new Error(`Project ${projectId} is not mapped in ${DEFAULT_PROJECT_CWDS_FILE}`);
  }
  if (!path.isAbsolute(cwd)) {
    throw new Error(`Project ${projectId} maps to non-absolute cwd: ${cwd}`);
  }
  if (!exists(cwd)) {
    throw new Error(`Project ${projectId} cwd does not exist: ${cwd}`);
  }
  return cwd;
}

export function resolveProjectCwd(projectId: string | null | undefined, options: ResolveProjectCwdOptions = {}): string {
  const workspaceRoot = options.workspaceRoot ?? DEFAULT_WORKSPACE_ROOT;
  if (!projectId) return workspaceRoot;

  const configPath = options.configPath ?? DEFAULT_PROJECT_CWDS_FILE;
  const exists = options.exists ?? existsSync;
  const readFile = options.readFile ?? ((candidate: string) => readFileSync(candidate, "utf-8"));

  if (!exists(configPath)) {
    throw new Error(`Project cwd map ${configPath} is missing; refusing to spawn project task ${projectId}`);
  }

  let map: Record<string, unknown>;
  try {
    map = JSON.parse(readFile(configPath)) as Record<string, unknown>;
  } catch (err) {
    throw new Error(`Project cwd map ${configPath} is unreadable: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (!Object.prototype.hasOwnProperty.call(map, projectId)) {
    throw new Error(`Project ${projectId} is not mapped in ${configPath}; refusing to fall back to ${workspaceRoot}`);
  }

  return requireAbsoluteExistingCwd(projectId, map[projectId], exists);
}

export function runPreSpawnCheck(taskId: string, options: PreSpawnCheckOptions = {}): string {
  const commandPath = options.commandPath ?? "/usr/local/bin/mc-prespawn-check.sh";
  const timeoutMs = options.timeoutMs ?? 60_000;
  const exists = options.exists ?? existsSync;
  const execFile = options.execFile ?? ((command: string, args: string[], commandOptions: { encoding: BufferEncoding; timeout: number }) => (
    execFileSync(command, args, commandOptions)
  ));

  if (!exists(commandPath)) {
    throw new Error(`Pre-spawn check is missing: ${commandPath}`);
  }

  try {
    const output = execFile(commandPath, [taskId], { encoding: "utf-8", timeout: timeoutMs }).trim();
    if (!/\bALLOW\b/.test(output)) {
      throw new Error(output || "check did not return ALLOW");
    }
    return output;
  } catch (err) {
    throw new Error(`Pre-spawn check blocked task ${taskId}: ${outputFromError(err)}`);
  }
}

export function buildPostRunVerificationCommands(projectId: string | null | undefined, cwd: string): VerificationCommand[] {
  const commands: VerificationCommand[] = [
    {
      label: "Mission Control drift detector",
      command: "/usr/local/bin/mc-drift-report.sh --check",
      cwd: DEFAULT_MC_ROOT,
      timeoutMs: 120_000,
    },
  ];

  if (KNOWN_MC_ROOTS.has(cwd)) {
    commands.push({
      label: "Mission Control validation tests",
      command: "pnpm test __tests__/validations.test.ts -- --runInBand",
      cwd,
      timeoutMs: 120_000,
    });
  }

  if (KNOWN_CHCP_KIT_ROOTS.has(cwd)) {
    if (projectId === COMPLIANCE_PROJECT_ID) {
      commands.push({
        label: "CHCP privacy/runtime regression tests",
        command: [
          "node scripts/team/test-job-events-runtime.js",
          "node scripts/team/test-summary-generator.js",
          "node scripts/team/test-pipeline-routing.js",
          "node scripts/team/test-messages-runtime-ui.js",
          "node scripts/team/test-course-readiness-workflow.js",
          "node scripts/team/test-mode-tools-no-bare-bash.js",
        ].join(" && "),
        cwd,
        timeoutMs: 300_000,
      });
    }

    commands.push({
      label: "CHCP ops guardrails",
      command: "make ops-guardrails",
      cwd,
      timeoutMs: 300_000,
    });
  }

  return commands;
}

export function runPostRunVerification(projectId: string | null | undefined, cwd: string, options: PostRunVerificationOptions = {}): string {
  const execute = options.exec ?? ((command: string, commandOptions: { cwd: string; timeout: number }) => (
    execSync(command, { cwd: commandOptions.cwd, timeout: commandOptions.timeout, encoding: "utf-8", stdio: "pipe" })
  ));
  const passed: string[] = [];

  for (const verifier of buildPostRunVerificationCommands(projectId, cwd)) {
    try {
      execute(verifier.command, { cwd: verifier.cwd, timeout: verifier.timeoutMs });
      passed.push(`PASS ${verifier.label}`);
    } catch (err) {
      const output = outputFromError(err).slice(0, 1200);
      throw new Error(`${verifier.label} failed: ${output}`);
    }
  }

  return passed.join("\n");
}
