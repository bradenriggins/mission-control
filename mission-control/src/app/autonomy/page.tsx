"use client";

import { useMemo } from "react";
import type { ReactNode } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  CircleOff,
  Clock3,
  LockKeyhole,
  RefreshCw,
  ShieldCheck,
} from "lucide-react";
import { BreadcrumbNav } from "@/components/breadcrumb-nav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useAutonomyControl } from "@/hooks/use-autonomy-control";
import {
  groupDryRunItems,
  type AgentReadinessState,
  type AutonomyDryRunDecision,
  type AutonomyDryRunItem,
  type AutonomyMode,
} from "@/lib/autonomy-control-ui";
import { cn } from "@/lib/utils";

const DECISIONS: { key: AutonomyDryRunDecision; label: string; tone: string }[] = [
  { key: "eligible", label: "Eligible", tone: "text-emerald-500" },
  { key: "requires_approval", label: "Requires approval", tone: "text-amber-500" },
  { key: "blocked", label: "Blocked", tone: "text-red-500" },
];

function formatDate(value: string | null | undefined, empty = "Not reviewed"): string {
  if (!value) return empty;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function modeClasses(mode: AutonomyMode): string {
  switch (mode) {
    case "AUTONOMOUS":
      return "border-red-500/30 bg-red-500/10 text-red-500";
    case "SUPERVISED":
      return "border-amber-500/30 bg-amber-500/10 text-amber-500";
    case "EXPLORATION":
      return "border-sky-500/30 bg-sky-500/10 text-sky-500";
    default:
      return "border-muted-foreground/30 bg-muted text-muted-foreground";
  }
}

function readinessClasses(readiness: AgentReadinessState): string {
  switch (readiness) {
    case "ready":
      return "border-emerald-500/30 bg-emerald-500/10 text-emerald-500";
    case "needs_review":
      return "border-amber-500/30 bg-amber-500/10 text-amber-500";
    case "blocked":
      return "border-red-500/30 bg-red-500/10 text-red-500";
    default:
      return "border-muted-foreground/30 bg-muted text-muted-foreground";
  }
}

function formatReadiness(readiness: AgentReadinessState): string {
  return readiness.replace("_", " ");
}

function ChipList({ values, empty = "None verified" }: { values: string[]; empty?: string }) {
  if (values.length === 0) {
    return <span className="text-xs text-muted-foreground">{empty}</span>;
  }
  return (
    <div className="flex flex-wrap gap-1">
      {values.map((value) => (
        <Badge key={value} variant="outline" className="px-1.5 py-0 text-[11px] font-medium">
          {value}
        </Badge>
      ))}
    </div>
  );
}

function SectionShell({ title, meta, children }: { title: string; meta?: ReactNode; children: ReactNode }) {
  return (
    <section className="overflow-hidden rounded-lg border bg-card">
      <div className="flex items-center justify-between gap-3 border-b px-3 py-2">
        <h2 className="text-sm font-semibold">{title}</h2>
        {meta}
      </div>
      {children}
    </section>
  );
}

function StatusTile({ label, value, detail, icon }: { label: string; value: ReactNode; detail: string; icon: ReactNode }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium uppercase text-muted-foreground">{label}</p>
        <div className="text-muted-foreground">{icon}</div>
      </div>
      <div className="mt-2 text-base font-semibold">{value}</div>
      <p className="mt-1 text-xs text-muted-foreground">{detail}</p>
    </div>
  );
}

function LoadingSurface() {
  return (
    <div className="space-y-4">
      <BreadcrumbNav items={[{ label: "Autonomy" }]} />
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Skeleton key={index} className="h-24 rounded-lg" />
        ))}
      </div>
      <Skeleton className="h-60 rounded-lg" />
      <Skeleton className="h-72 rounded-lg" />
    </div>
  );
}

function DryRunTable({ items }: { items: AutonomyDryRunItem[] }) {
  if (items.length === 0) {
    return <div className="px-3 py-6 text-sm text-muted-foreground">No dry-run rows verified for this decision.</div>;
  }

  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
          <tr>
            <th className="px-3 py-2 font-medium">Task</th>
            <th className="px-3 py-2 font-medium">Agent</th>
            <th className="px-3 py-2 font-medium">Project</th>
            <th className="px-3 py-2 font-medium">Tags</th>
            <th className="px-3 py-2 font-medium">Reason / evidence</th>
            <th className="px-3 py-2 font-medium">Seen</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {items.map((item) => (
            <tr key={item.id} className="align-top">
              <td className="px-3 py-2 font-medium">{item.title}</td>
              <td className="px-3 py-2 text-muted-foreground">{item.agent ?? "Unassigned"}</td>
              <td className="px-3 py-2 text-muted-foreground">{item.project ?? item.scope ?? "Unscoped"}</td>
              <td className="px-3 py-2"><ChipList values={item.taskTags ?? []} empty="No tags" /></td>
              <td className="max-w-[320px] px-3 py-2 text-muted-foreground">
                <div>{item.reason ?? "No backend reason supplied"}</div>
                {item.evidence && item.evidence.length > 0 && (
                  <div className="mt-1 text-xs">{item.evidence.join("; ")}</div>
                )}
              </td>
              <td className="px-3 py-2 text-muted-foreground">{formatDate(item.createdAt, "Not seen")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function AutonomyPage() {
  const {
    data,
    loading,
    error,
    policyEndpoint,
    dryRunEndpoint,
    backendMissing,
    refetch,
  } = useAutonomyControl();
  const dryRunGroups = useMemo(() => groupDryRunItems(data.dryRunItems), [data.dryRunItems]);

  if (loading && policyEndpoint === "idle" && dryRunEndpoint === "idle") {
    return <LoadingSurface />;
  }

  const totalScopedAgents = data.policy.agentsScoped.length || data.agentReadiness.length;
  const totalScopedProjects = data.policy.projectsScoped.length || data.projectScopes.length;

  return (
    <div className="space-y-4">
      <BreadcrumbNav items={[{ label: "Autonomy" }]} />

      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
        <div className="space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-muted-foreground" />
            <h1 className="text-2xl font-semibold tracking-tight">Autonomy Control</h1>
            <Badge variant="outline" className={cn("uppercase", modeClasses(data.mode))}>{data.mode}</Badge>
            <Badge variant="outline" className="border-slate-500/30 bg-slate-500/10 text-slate-400">Read-only</Badge>
          </div>
          <p className="max-w-3xl text-sm text-muted-foreground">
            Exploration cockpit for policy visibility, dry-run decisions, and scope readiness. No autonomous dispatch controls are exposed here.
          </p>
        </div>
        <Button variant="outline" size="sm" onClick={() => void refetch()} disabled={loading} className="h-8 gap-2 self-start">
          <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          Refresh
        </Button>
      </div>

      <div className="rounded-lg border border-sky-500/20 bg-sky-500/10 px-3 py-2 text-sm text-sky-500">
        Autonomy is dormant in EXPLORATION. The cockpit treats backend data as verified state only after fresh GET responses.
      </div>

      {backendMissing && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-500">
          Backend autonomy endpoints are not present yet. Showing dormant defaults until GET /api/autonomy/policy and GET /api/autonomy/dry-run verify otherwise.
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-500/30 bg-red-500/10 px-3 py-2 text-sm text-red-500">
          {error}. The page remains read-only and dispatch stays represented as off unless verified.
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <StatusTile
          label="Mode"
          value={<span className="uppercase">{data.mode}</span>}
          detail={data.verifiedAt ? `Verified ${formatDate(data.verifiedAt)}` : "No backend verification yet"}
          icon={<ShieldCheck className="h-4 w-4" />}
        />
        <StatusTile
          label="Autonomous dispatch"
          value={data.autonomousDispatchArmed ? "Armed" : "Dormant / off"}
          detail="No auto-dispatch is initiated by this surface"
          icon={data.autonomousDispatchArmed ? <AlertTriangle className="h-4 w-4" /> : <CircleOff className="h-4 w-4" />}
        />
        <StatusTile
          label="Policy enabled"
          value={data.policy.enabled ? "Enabled" : "Disabled"}
          detail={`${totalScopedAgents} agent scopes, ${totalScopedProjects} project scopes`}
          icon={<LockKeyhole className="h-4 w-4" />}
        />
        <StatusTile
          label="Dry-run queue"
          value={`${data.dryRunItems.length} rows`}
          detail={`${dryRunGroups.requires_approval.length} require approval, ${dryRunGroups.blocked.length} blocked`}
          icon={<Clock3 className="h-4 w-4" />}
        />
      </div>

      <SectionShell
        title="Policy Summary"
        meta={<Badge variant="outline" className="text-xs">policy: {policyEndpoint}</Badge>}
      >
        <div className="grid gap-px bg-border text-sm md:grid-cols-2 xl:grid-cols-4">
          <div className="bg-card p-3">
            <p className="text-xs uppercase text-muted-foreground">Enabled</p>
            <p className="mt-1 font-medium">{data.policy.enabled ? "Yes" : "No"}</p>
          </div>
          <div className="bg-card p-3">
            <p className="text-xs uppercase text-muted-foreground">Agents scoped</p>
            <div className="mt-1"><ChipList values={data.policy.agentsScoped} /></div>
          </div>
          <div className="bg-card p-3">
            <p className="text-xs uppercase text-muted-foreground">Projects scoped</p>
            <div className="mt-1"><ChipList values={data.policy.projectsScoped} /></div>
          </div>
          <div className="bg-card p-3">
            <p className="text-xs uppercase text-muted-foreground">Approvals required</p>
            <div className="mt-1"><ChipList values={data.policy.approvalsRequired} /></div>
          </div>
        </div>
      </SectionShell>

      <div className="grid gap-3 xl:grid-cols-3">
        {DECISIONS.map((decision) => (
          <SectionShell
            key={decision.key}
            title={decision.label}
            meta={<span className={cn("text-xs font-medium", decision.tone)}>{dryRunGroups[decision.key].length}</span>}
          >
            <DryRunTable items={dryRunGroups[decision.key]} />
          </SectionShell>
        ))}
      </div>

      <SectionShell title="Agent Readiness" meta={<Badge variant="outline" className="text-xs">{data.agentReadiness.length} agents</Badge>}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-sm">
            <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Agent</th>
                <th className="px-3 py-2 font-medium">Scope</th>
                <th className="px-3 py-2 font-medium">Allowed projects</th>
                <th className="px-3 py-2 font-medium">Task tags</th>
                <th className="px-3 py-2 font-medium">Tool profile</th>
                <th className="px-3 py-2 font-medium">Readiness / evidence</th>
                <th className="px-3 py-2 font-medium">Last reviewed</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.agentReadiness.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-3 py-6 text-muted-foreground">No agent readiness evidence has been verified by the backend yet.</td>
                </tr>
              ) : data.agentReadiness.map((agent) => (
                <tr key={agent.id} className="align-top">
                  <td className="px-3 py-2 font-medium">{agent.agent}</td>
                  <td className="px-3 py-2 text-muted-foreground">{agent.scope}</td>
                  <td className="px-3 py-2"><ChipList values={agent.allowedProjects} /></td>
                  <td className="px-3 py-2"><ChipList values={agent.taskTags} empty="No tag scope" /></td>
                  <td className="px-3 py-2 text-muted-foreground">{agent.toolProfile}</td>
                  <td className="px-3 py-2">
                    <Badge variant="outline" className={readinessClasses(agent.readiness)}>{formatReadiness(agent.readiness)}</Badge>
                    <ChipList values={agent.evidence} empty="No evidence" />
                  </td>
                  <td className="px-3 py-2 text-muted-foreground">{formatDate(agent.lastReviewed)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionShell>

      <SectionShell title="Project / Lane Scope" meta={<Badge variant="outline" className="text-xs">{data.projectScopes.length} lanes</Badge>}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead className="bg-muted/40 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="px-3 py-2 font-medium">Project</th>
                <th className="px-3 py-2 font-medium">Scope</th>
                <th className="px-3 py-2 font-medium">Allowed agents</th>
                <th className="px-3 py-2 font-medium">Approval requirement</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {data.projectScopes.length === 0 ? (
                <tr>
                  <td colSpan={4} className="px-3 py-6 text-muted-foreground">No project or lane autonomy scope has been verified by the backend yet.</td>
                </tr>
              ) : data.projectScopes.map((project) => (
                <tr key={project.id} className="align-top">
                  <td className="px-3 py-2 font-medium">{project.project}</td>
                  <td className="px-3 py-2 text-muted-foreground">{project.scope}</td>
                  <td className="px-3 py-2"><ChipList values={project.allowedAgents} /></td>
                  <td className="px-3 py-2 text-muted-foreground">{project.approvalRequirement}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionShell>

      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <CheckCircle2 className="h-3.5 w-3.5" />
        PUT /api/autonomy/policy controls are intentionally absent from this first read-only cockpit.
      </div>
    </div>
  );
}
