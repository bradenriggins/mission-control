import { describe, it, expect, vi } from "vitest";

import {
  buildPostRunVerificationCommands,
  resolveProjectCwd,
  runPostRunVerification,
} from "../scripts/daemon/gates";

describe("resolveProjectCwd", () => {
  const workspaceRoot = "/opt/mission-control/mission-control";
  const configPath = "/etc/mission-control/project-cwds.json";

  it("uses the workspace root only for unassigned tasks", () => {
    expect(resolveProjectCwd(null, { workspaceRoot })).toBe(workspaceRoot);
  });

  it("returns a mapped absolute project cwd when it exists", () => {
    const cwd = resolveProjectCwd("proj_chcp", {
      workspaceRoot,
      configPath,
      exists: (candidate) => candidate === "/etc/mission-control/project-cwds.json" || candidate === "/opt/chcp-team-agent-kit",
      readFile: () => JSON.stringify({ proj_chcp: "/opt/chcp-team-agent-kit" }),
    });

    expect(cwd).toBe("/opt/chcp-team-agent-kit");
  });

  it("fails closed when a task has a project but the map is missing", () => {
    expect(() => resolveProjectCwd("proj_missing", {
      workspaceRoot,
      configPath,
      exists: () => false,
      readFile: () => "{}",
    })).toThrow(/project-cwds.json is missing/);
  });

  it("fails closed when a project id is not mapped", () => {
    expect(() => resolveProjectCwd("proj_missing", {
      workspaceRoot,
      configPath,
      exists: (candidate) => candidate === "/etc/mission-control/project-cwds.json",
      readFile: () => JSON.stringify({ proj_other: "/opt/chcp-team-agent-kit" }),
    })).toThrow(/not mapped/);
  });

  it("fails closed when a mapped cwd no longer exists", () => {
    expect(() => resolveProjectCwd("proj_chcp", {
      workspaceRoot,
      configPath,
      exists: (candidate) => candidate === "/etc/mission-control/project-cwds.json",
      readFile: () => JSON.stringify({ proj_chcp: "/opt/chcp-team-agent-kit-old" }),
    })).toThrow(/does not exist/);
  });
});

describe("post-run verification plan", () => {
  it("always includes the non-posting MC drift detector", () => {
    const commands = buildPostRunVerificationCommands("proj_any", "/var/lib/mission-control/projects/saas");
    const drift = commands.find((command) => command.label === "Mission Control drift detector");
    expect(drift?.command).toBe("/usr/local/bin/mc-drift-report.sh --check");
  });

  it("adds MC tests for Mission Control project work", () => {
    const labels = buildPostRunVerificationCommands("proj_mc", "/opt/mission-control/mission-control")
      .map((command) => command.label);

    expect(labels).toContain("Mission Control validation tests");
  });

  it("adds CHCP ops guardrails for canonical kit work", () => {
    const labels = buildPostRunVerificationCommands("proj_chcp", "/opt/chcp-team-agent-kit")
      .map((command) => command.label);

    expect(labels).toContain("CHCP ops guardrails");
  });

  it("adds privacy/runtime regression tests for compliance work", () => {
    const labels = buildPostRunVerificationCommands("proj_s4ut0lIHhOdY", "/opt/chcp-team-agent-kit")
      .map((command) => command.label);

    expect(labels).toContain("CHCP privacy/runtime regression tests");
  });

  it("returns pass summaries and stops on the first failed verifier", () => {
    const exec = vi.fn((command: string) => {
      if (command.includes("validations")) throw new Error("validation exploded");
      return "ok";
    });

    expect(() => runPostRunVerification("proj_mc", "/opt/mission-control/mission-control", { exec }))
      .toThrow(/Mission Control validation tests failed/);
    expect(exec).toHaveBeenCalledTimes(2);
  });
});
