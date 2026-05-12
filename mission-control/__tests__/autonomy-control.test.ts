import { describe, expect, it } from "vitest";
import {
  groupDryRunItems,
  normalizeAutonomyControlData,
  type AutonomyDryRunItem,
} from "@/lib/autonomy-control-ui";

describe("autonomy control normalization", () => {
  it("defaults to dormant EXPLORATION when the policy endpoint is unavailable", () => {
    const data = normalizeAutonomyControlData(null, null);

    expect(data.mode).toBe("EXPLORATION");
    expect(data.autonomousDispatchArmed).toBe(false);
    expect(data.policy.enabled).toBe(false);
    expect(data.policy.approvalsRequired).toEqual(["All dispatch remains manual until backend policy is verified"]);
  });

  it("groups dry-run rows by decision with stable empty buckets", () => {
    const items: AutonomyDryRunItem[] = [
      { id: "a", title: "Can run", decision: "eligible" },
      { id: "b", title: "Needs owner", decision: "requires_approval" },
      { id: "c", title: "No scope", decision: "blocked" },
    ];

    expect(groupDryRunItems(items)).toEqual({
      eligible: [items[0]],
      requires_approval: [items[1]],
      blocked: [items[2]],
    });
  });
});
