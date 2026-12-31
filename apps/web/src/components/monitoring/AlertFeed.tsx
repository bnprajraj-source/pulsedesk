import { useState } from "react";
import type { Alert } from "@pulsedesk/shared/types";
import { api, errorMessage } from "../../services/api";
import { useToast } from "../../context/ToastContext";
import { timeAgo } from "../../utils/format";
import { AlertStatusBadge, SeverityBadge } from "../common/Badge";
import { EmptyState } from "../common/EmptyState";
import { ErrorState } from "../common/ErrorState";
import { Skeleton } from "../common/Skeleton";
import { BellOff, Siren } from "lucide-react";
import { sourceBadgeClass, sourceBadgeLabel } from "../../components/monitoring/ServerCard";

type Action = "acknowledge" | "escalate" | "resolve";

interface AlertFeedProps {
  alerts: Alert[];
  loading: boolean;
  error: unknown;
  onReload: () => void;
  canAct: boolean;
  limit?: number;
}

const ACTION_LABEL: Record<Action, string> = { acknowledge: "Acknowledge", escalate: "Escalate", resolve: "Resolve" };

function availableActions(alert: Alert): Action[] {
  if (alert.status === "Resolved") return [];
  const actions: Action[] = ["resolve"];
  if (alert.status === "Open" || alert.status === "Escalated") actions.unshift("acknowledge");
  if (alert.status === "Open" || alert.status === "Acknowledged") actions.unshift("escalate");
  return actions;
}

/** Live alert feed with acknowledge / escalate / resolve triage actions. */
export function AlertFeed({ alerts, loading, error, onReload, canAct, limit }: AlertFeedProps) {
  const toast = useToast();
  const [busyId, setBusyId] = useState<string | null>(null);

  const run = async (alert: Alert, action: Action) => {
    setBusyId(alert.id);
    try {
      await api.patch(`/api/alerts/${alert.id}/${action}`);
      toast.success(`Alert ${action}${action.endsWith("e") ? "d" : "ed"}`);
      onReload();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusyId(null);
    }
  };

  if (loading) {
    return (
      <div className="space-y-3">
        {Array.from({ length: 4 }, (_, i) => (
          <div key={i} className="card space-y-2 p-3.5">
            <Skeleton className="h-3 w-24" />
            <Skeleton className="h-3.5 w-full" />
            <Skeleton className="h-3 w-32" />
          </div>
        ))}
      </div>
    );
  }

  if (error) return <ErrorState error={error} onRetry={onReload} />;

  const shown = limit ? alerts.slice(0, limit) : alerts;
  if (shown.length === 0) {
    return (
      <EmptyState
        icon={BellOff}
        title="No alerts"
        hint="Alerts raised by threshold breaches and health checks will appear here in real time."
      />
    );
  }

  return (
    <div className="space-y-3">
      {shown.map((alert) => (
        <article key={alert.id} className="card p-3.5">
          <div className="flex flex-wrap items-center gap-2">
            <SeverityBadge severity={alert.severity} />
            <AlertStatusBadge status={alert.status} />
            <span className="ml-auto text-[11px] text-muted">{timeAgo(alert.opened_at)}</span>
          </div>
          <p className="mt-2 text-[13px] font-medium leading-snug">{alert.message}</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted">
            <span className="inline-flex items-center gap-1">
              <Siren size={12} /> {alert.alert_type.replaceAll("_", " ")}
            </span>
            <span>{alert.server?.name ?? "Platform"}</span>
            {alert.acknowledged_by_profile ? <span>ack by {alert.acknowledged_by_profile.full_name}</span> : null}
            {alert.source ? (
              <span className={`ml-2 rounded-full border px-2 py-0.5 font-medium text-[10px] ${sourceBadgeClass(alert.source)} text-sm`}>
                {sourceBadgeLabel(alert.source)}
              </span>
            ) : null}
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {availableActions(alert).map((action) => (
              <button
                key={action}
                type="button"
                className="btn-ghost px-2.5 py-1 text-[12px]"
                disabled={busyId === alert.id || !canAct}
                title={!canAct ? "Viewers cannot triage alerts — ask an administrator for ENGINEER access." : undefined}
                onClick={() => void run(alert, action)}
              >
                {ACTION_LABEL[action]}
              </button>
            ))}
            {!canAct ? <span className="self-center text-[11px] text-muted">Read-only</span> : null}
          </div>
        </article>
      ))}
    </div>
  );
}
