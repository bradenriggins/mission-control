import { existsSync, readFileSync } from "fs";

const IS_STAGING_WORKSPACE = process.cwd().startsWith("/home/deploy/staging/mission-control");
export const AUTONOMY_ETC_DIR = process.env.CHCP_MC_ETC_DIR || (IS_STAGING_WORKSPACE ? "/home/deploy/staging/mc-etc" : "/etc/mission-control");
export const AUTONOMY_MODE_FILE = `${AUTONOMY_ETC_DIR}/autonomy-mode.conf`;

export type AutonomyMode = "EXPLORATION" | "SUPERVISED" | "AUTONOMOUS" | "UNKNOWN";

export interface AutonomyPolicy {
  mode: AutonomyMode;
  allowsDaemonDispatch: boolean;
  source: string;
  rawMode?: string | null;
}

export interface AutonomyPolicyViolation {
  mode: AutonomyMode;
  source: string;
  reasons: string[];
  message: string;
}

type JsonObject = Record<string, unknown>;

const DEFAULT_SCHEDULE_AUTONOMY: Record<string, boolean> = {
  dailyPlan: true,
  standup: true,
  brainDumpTriage: false,
  weeklyReview: true,
};

function isRecord(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizeMode(value: string | null | undefined): AutonomyMode {
  const mode = value?.trim().toUpperCase();
  if (mode === "EXPLORATION" || mode === "SUPERVISED" || mode === "AUTONOMOUS") {
    return mode;
  }
  return "UNKNOWN";
}

function parseMode(contents: string): { mode: AutonomyMode; rawMode: string | null } {
  for (const rawLine of contents.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const match = line.match(/^mode\s*=\s*(.+)$/i);
    if (!match) continue;
    const rawMode = match[1].trim();
    return { mode: normalizeMode(rawMode), rawMode };
  }
  return { mode: "UNKNOWN", rawMode: null };
}

export function readAutonomyPolicy(filePath = AUTONOMY_MODE_FILE): AutonomyPolicy {
  try {
    if (!existsSync(filePath)) {
      return { mode: "UNKNOWN", allowsDaemonDispatch: false, source: filePath, rawMode: null };
    }

    const { mode, rawMode } = parseMode(readFileSync(filePath, "utf-8"));
    return {
      mode,
      allowsDaemonDispatch: mode === "SUPERVISED" || mode === "AUTONOMOUS",
      source: filePath,
      rawMode,
    };
  } catch {
    return { mode: "UNKNOWN", allowsDaemonDispatch: false, source: filePath, rawMode: null };
  }
}

export function mergeDaemonConfig(currentConfig: unknown, updates: unknown): JsonObject {
  const merged: JsonObject = isRecord(currentConfig) ? { ...currentConfig } : {};
  if (!isRecord(updates)) return merged;

  for (const key of ["polling", "concurrency", "schedule", "execution", "inbox", "fieldOps"]) {
    if (Object.prototype.hasOwnProperty.call(updates, key)) {
      merged[key] = updates[key];
    }
  }

  return merged;
}

export function getDaemonAutonomyReasons(config: unknown): string[] {
  const reasons: string[] = [];
  const cfg = isRecord(config) ? config : {};

  let pollingEnabled = true;
  if (isRecord(cfg.polling) && typeof cfg.polling.enabled === "boolean") {
    pollingEnabled = cfg.polling.enabled;
  }
  if (pollingEnabled) reasons.push("polling.enabled");

  if (isRecord(cfg.fieldOps) && cfg.fieldOps.autoExecute === true) {
    reasons.push("fieldOps.autoExecute");
  }

  const scheduleConfig = isRecord(cfg.schedule) ? cfg.schedule : {};
  const scheduleNames = new Set([
    ...Object.keys(DEFAULT_SCHEDULE_AUTONOMY),
    ...Object.keys(scheduleConfig),
  ]);

  for (const name of scheduleNames) {
    const entry = scheduleConfig[name];
    let enabled = DEFAULT_SCHEDULE_AUTONOMY[name] ?? false;
    if (isRecord(entry) && typeof entry.enabled === "boolean") {
      enabled = entry.enabled;
    }
    if (enabled) reasons.push(`schedule.${name}.enabled`);
  }

  return reasons;
}

export function getDaemonAutonomyViolation(
  config: unknown,
  policy: AutonomyPolicy = readAutonomyPolicy(),
): AutonomyPolicyViolation | null {
  const reasons = getDaemonAutonomyReasons(config);
  if (reasons.length === 0 || policy.allowsDaemonDispatch) return null;

  const modeLabel = policy.mode === "UNKNOWN" ? "UNKNOWN" : policy.mode;
  return {
    mode: policy.mode,
    source: policy.source,
    reasons,
    message: `Autonomy mode ${modeLabel} does not allow daemon polling or scheduled dispatch. Disable polling and all schedules, or change autonomy mode outside Mission Control.`,
  };
}

export function buildAutonomyPolicyError(violation: AutonomyPolicyViolation) {
  return {
    error: violation.message,
    mode: violation.mode,
    reasons: violation.reasons,
    policySource: violation.source,
  };
}
