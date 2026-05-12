import { mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync, readdirSync, mkdirSync } from "fs";
import os from "os";
import path from "path";
import { describe, expect, it, afterEach } from "vitest";

import { writeJsonAtomicLocked } from "../scripts/daemon/state-lock";
import { assertDaemonStartAllowed } from "../scripts/daemon/start-policy";
import type { DaemonConfig } from "../scripts/daemon/types";

const tempDirs: string[] = [];

function tempDataDir(): string {
  const dir = mkdtempSync(path.join(os.tmpdir(), "mc-daemon-lock-"));
  tempDirs.push(dir);
  return dir;
}

function baseConfig(): DaemonConfig {
  return {
    polling: { enabled: false, intervalMinutes: 5 },
    concurrency: { maxParallelAgents: 1 },
    schedule: {
      dailyPlan: { enabled: false, cron: "0 7 * * *", command: "daily-plan" },
      standup: { enabled: false, cron: "0 9 * * 1-5", command: "standup" },
      weeklyReview: { enabled: false, cron: "0 17 * * 5", command: "weekly-review" },
    },
    execution: {
      timeoutMinutes: 30,
      retries: 1,
      retryDelayMinutes: 5,
      skipPermissions: false,
      allowedTools: [],
      agentTeams: false,
      claudeBinaryPath: null,
      maxTaskContinuations: 2,
    },
    inbox: { maxContinuations: 2, timeoutPerSessionMinutes: 15 },
  };
}

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    rmSync(dir, { recursive: true, force: true });
  }
});

describe("daemon state lock", () => {
  it("writes JSON atomically while holding the shared data write lock", () => {
    const dataDir = tempDataDir();
    const target = path.join(dataDir, "nested", "state.json");

    writeJsonAtomicLocked(target, { ok: true }, { dataDir, timeoutMs: 100, retryDelayMs: 1 });

    expect(JSON.parse(readFileSync(target, "utf-8"))).toEqual({ ok: true });
    expect(existsSync(path.join(dataDir, ".locks", "data-write.lock"))).toBe(false);
    expect(readdirSync(path.dirname(target)).filter((name) => name.includes(".tmp"))).toEqual([]);
  });

  it("removes a stale lock whose recorded pid is dead", () => {
    const dataDir = tempDataDir();
    const locksDir = path.join(dataDir, ".locks");
    mkdirSync(locksDir, { recursive: true });
    writeFileSync(path.join(locksDir, "data-write.lock"), JSON.stringify({ pid: 999_999_999, acquiredAt: new Date().toISOString() }));

    const target = path.join(dataDir, "state.json");
    writeJsonAtomicLocked(target, { recovered: true }, { dataDir, timeoutMs: 100, retryDelayMs: 1 });

    expect(JSON.parse(readFileSync(target, "utf-8"))).toEqual({ recovered: true });
    expect(existsSync(path.join(locksDir, "data-write.lock"))).toBe(false);
  });

  it("times out instead of writing through a live lock", () => {
    const dataDir = tempDataDir();
    const locksDir = path.join(dataDir, ".locks");
    mkdirSync(locksDir, { recursive: true });
    writeFileSync(path.join(locksDir, "data-write.lock"), JSON.stringify({ pid: process.pid, acquiredAt: new Date().toISOString() }));

    const target = path.join(dataDir, "state.json");
    expect(() => writeJsonAtomicLocked(target, { blocked: true }, { dataDir, timeoutMs: 5, retryDelayMs: 1 }))
      .toThrow(/Timed out waiting for Mission Control data write lock/);
    expect(existsSync(target)).toBe(false);
  });
});

describe("daemon start autonomy policy", () => {
  it("blocks direct daemon start when polling, schedules, or field ops auto-execute are enabled outside dispatch modes", () => {
    const config = baseConfig();
    config.polling.enabled = true;

    expect(() => assertDaemonStartAllowed(config, { mode: "EXPLORATION", allowsDaemonDispatch: false, source: "test" }))
      .toThrow(/Autonomy mode EXPLORATION does not allow daemon polling or scheduled dispatch/);
  });

  it("allows direct daemon start in exploration only when dispatch features are disabled", () => {
    expect(() => assertDaemonStartAllowed(baseConfig(), { mode: "EXPLORATION", allowsDaemonDispatch: false, source: "test" }))
      .not.toThrow();
  });
});
