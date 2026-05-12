"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api-client";
import {
  normalizeAutonomyControlData,
  type AutonomyControlData,
} from "@/lib/autonomy-control-ui";

export type AutonomyEndpointState = "idle" | "ready" | "missing" | "error";

interface EndpointResult {
  state: AutonomyEndpointState;
  data: unknown;
  message: string | null;
}

export interface UseAutonomyControlResult {
  data: AutonomyControlData;
  loading: boolean;
  error: string | null;
  policyEndpoint: AutonomyEndpointState;
  dryRunEndpoint: AutonomyEndpointState;
  backendMissing: boolean;
  refetch: () => Promise<void>;
}

async function fetchEndpoint(path: string): Promise<EndpointResult> {
  try {
    const response = await apiFetch(path);
    if (response.status === 404 || response.status === 405) {
      return { state: "missing", data: null, message: `${path} is not available yet` };
    }
    if (!response.ok) {
      return { state: "error", data: null, message: `Failed to fetch ${path}` };
    }
    return { state: "ready", data: await response.json(), message: null };
  } catch (err) {
    return {
      state: "error",
      data: null,
      message: err instanceof Error ? err.message : `Failed to fetch ${path}`,
    };
  }
}

export function useAutonomyControl(): UseAutonomyControlResult {
  const [data, setData] = useState<AutonomyControlData>(() => normalizeAutonomyControlData(null, null));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [policyEndpoint, setPolicyEndpoint] = useState<AutonomyEndpointState>("idle");
  const [dryRunEndpoint, setDryRunEndpoint] = useState<AutonomyEndpointState>("idle");

  const refetch = useCallback(async () => {
    setLoading(true);
    const [policy, dryRun] = await Promise.all([
      fetchEndpoint("/api/autonomy/policy"),
      fetchEndpoint("/api/autonomy/dry-run"),
    ]);

    setPolicyEndpoint(policy.state);
    setDryRunEndpoint(dryRun.state);
    setData(normalizeAutonomyControlData(policy.data, dryRun.data));

    const errors = [policy, dryRun]
      .filter((result) => result.state === "error")
      .map((result) => result.message)
      .filter(Boolean) as string[];
    setError(errors.length > 0 ? errors.join("; ") : null);
    setLoading(false);
  }, []);

  useEffect(() => {
    void refetch();
  }, [refetch]);

  return {
    data,
    loading,
    error,
    policyEndpoint,
    dryRunEndpoint,
    backendMissing: policyEndpoint === "missing" || dryRunEndpoint === "missing",
    refetch,
  };
}
