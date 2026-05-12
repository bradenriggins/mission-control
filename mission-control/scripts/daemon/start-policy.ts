import { getDaemonAutonomyViolation, readAutonomyPolicy } from "../../src/lib/autonomy-policy";
import type { AutonomyPolicy } from "../../src/lib/autonomy-policy";
import type { DaemonConfig } from "./types";

export function assertDaemonStartAllowed(config: DaemonConfig, policy: AutonomyPolicy = readAutonomyPolicy()): void {
  const violation = getDaemonAutonomyViolation(config, policy);
  if (!violation) return;

  throw new Error(`${violation.message} Blocked settings: ${violation.reasons.join(", ")}. Policy source: ${violation.source}.`);
}
