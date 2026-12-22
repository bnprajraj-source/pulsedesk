import { useState } from "react";
import { useNavigate } from "react-router-dom";
import type { Notification } from "@pulsedesk/shared/types";
import { ArrowUpRight, Bell, CheckCheck, Mail } from "lucide-react";
import { api, errorMessage } from "../services/api";
import { useApi } from "../hooks/useApi";
import { useRefreshBus } from "../hooks/useSocket";
import { useToast } from "../context/ToastContext";
import { PageHeader } from "../components/common/PageHeader";
import { Tabs } from "../components/common/Tabs";
import { Skeleton } from "../components/common/Skeleton";
import { ErrorState } from "../components/common/ErrorState";
import { EmptyState } from "../components/common/EmptyState";
import { timeAgo } from "../utils/format";

const INBOX_LIMIT = 100;

function ListSkeleton() {
  return (
    <div className="card divide-y divide-line" aria-hidden="true">
      {Array.from({ length: 6 }, (_, index) => (
        <div key={index} className="flex items-start gap-3 px-4 py-3.5">
          <Skeleton className="h-8 w-8 rounded-full" />
          <div className="flex-1 space-y-2">
            <Skeleton className="h-3.5 w-1/3" />
            <Skeleton className="h-3 w-2/3" />
          </div>
        </div>
      ))}
    </div>
  );
}

export default function Notifications() {
  const toast = useToast();
  const navigate = useNavigate();
  const [tab, setTab] = useState<"all" | "unread">("all");
  const [markingAll, setMarkingAll] = useState(false);

  const state = useApi<Notification[]>(
    () =>
      api.get<Notification[]>("/api/notifications", {
        limit: INBOX_LIMIT,
        unread: tab === "unread" ? "true" : undefined,
      }),
    [tab],
  );
  useRefreshBus(() => state.reload());

  const notifications = state.data ?? [];
  const unreadCount = notifications.filter((notification) => !notification.is_read).length;

  const openNotification = async (notification: Notification) => {
    if (!notification.is_read) {
      try {
        await api.patch(`/api/notifications/${notification.id}/read`);
        state.reload();
      } catch {
        /* the click still navigates even if marking read fails */
      }
    }
    if (notification.link) navigate(notification.link);
  };

  const markAllRead = async () => {
    setMarkingAll(true);
    try {
      await api.post("/api/notifications/read-all");
      toast.success("All notifications marked as read");
      state.reload();
    } catch (error) {
      toast.error(errorMessage(error, "Could not mark all notifications as read"));
    } finally {
      setMarkingAll(false);
    }
  };

  return (
    <div>
      <PageHeader
        title="Notifications"
        subtitle="Everything that needs your attention, newest first."
        actions={
          <button
            type="button"
            className="btn-ghost inline-flex items-center gap-1.5"
            onClick={() => void markAllRead()}
            disabled={markingAll || unreadCount === 0}
            title={unreadCount === 0 ? "No unread notifications" : undefined}
          >
            <CheckCheck size={14} />
            {markingAll ? "Marking…" : "Mark all read"}
          </button>
        }
      />

      <Tabs
        tabs={[
          { id: "all", label: "All", count: state.data ? notifications.length : undefined },
          { id: "unread", label: "Unread", count: state.data ? unreadCount : undefined },
        ]}
        active={tab}
        onChange={(id) => setTab(id === "unread" ? "unread" : "all")}
        className="mb-4"
      />

      {state.loading && !state.data ? <ListSkeleton /> : null}
      {state.error ? <ErrorState error={state.error} onRetry={state.reload} /> : null}

      {state.data && !state.error ? (
        notifications.length === 0 ? (
          <EmptyState
            icon={tab === "unread" ? CheckCheck : Bell}
            title={tab === "unread" ? "No unread notifications" : "No notifications yet"}
            hint={
              tab === "unread"
                ? "You're all caught up — every notification has been read."
                : "Ticket updates, alerts and incident changes will appear here as they happen."
            }
          />
        ) : (
          <ul className="card divide-y divide-line overflow-hidden">
            {notifications.map((notification) => (
              <li key={notification.id}>
                <button
                  type="button"
                  onClick={() => void openNotification(notification)}
                  className={`flex w-full items-start gap-3 px-4 py-3.5 text-left transition-colors hover:bg-bg/70 ${
                    notification.is_read ? "" : "bg-accent/5"
                  }`}
                >
                  <span
                    className={`mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full ${
                      notification.is_read ? "bg-muted/10 text-muted" : "bg-accent/15 text-accent"
                    }`}
                  >
                    {notification.is_read ? <Bell size={15} /> : <Mail size={15} />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center gap-2">
                      {notification.is_read ? null : <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />}
                      <span className={`truncate text-[13px] ${notification.is_read ? "text-ink" : "font-semibold text-ink"}`}>
                        {notification.title}
                      </span>
                    </span>
                    {notification.body ? (
                      <span className="mt-0.5 block text-[12px] leading-snug text-muted">{notification.body}</span>
                    ) : null}
                    <span className="mt-1 flex items-center gap-2 text-[11px] text-muted">
                      {timeAgo(notification.created_at)}
                      {notification.link ? (
                        <span className="inline-flex items-center gap-0.5 text-accent">
                          Open <ArrowUpRight size={11} />
                        </span>
                      ) : null}
                    </span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )
      ) : null}
    </div>
  );
}
