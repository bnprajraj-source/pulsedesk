// Notification inbox: REST fetch + Supabase Realtime live updates + local push banner.
//
// Realtime (postgres_changes on `notifications` filtered by recipient) is the single
// transport for user notifications — the Socket.IO `notification` event is ignored
// on mobile so nothing arrives twice.
//
// Mounted once via <NotificationsProvider> so the live listener (and its local
// notification) works from every tab; screens read the same state through
// `useNotifications()`.
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";

import { useAuth } from "../context/AuthContext";
import { api, ApiError } from "../services/api";
import { showLocalNotification } from "../services/push";
import { supabase } from "../services/supabase";
import type { Notification } from "../shared";

export interface NotificationsApi {
  items: Notification[];
  unreadCount: number;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
  markRead: (id: string) => Promise<void>;
  markAllRead: () => Promise<void>;
}

function errorMessage(error: unknown): string {
  if (error instanceof ApiError || error instanceof Error) return error.message;
  return "Something went wrong";
}

/** Full implementation — fetch + realtime + unread bookkeeping. */
function useNotificationsStore(): NotificationsApi {
  const { session } = useAuth();
  const uid = session?.user.id ?? null;

  const [items, setItems] = useState<Notification[]>([]);
  const [unreadCount, setUnreadCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async (): Promise<void> => {
    if (!uid) return;
    setError(null);
    try {
      const [list, counts] = await Promise.all([
        api.get<Notification[]>("/api/notifications"),
        api.get<{ count: number }>("/api/notifications/unread-count"),
      ]);
      setItems(list);
      setUnreadCount(counts.count);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [uid]);

  useEffect(() => {
    if (!uid) {
      setItems([]);
      setUnreadCount(0);
      setLoading(false);
      return;
    }
    setLoading(true);
    void refresh();
  }, [uid, refresh]);

  // --- live inserts ------------------------------------------------------
  useEffect(() => {
    if (!uid || !supabase) return;
    const channel = supabase
      .channel(`notifications-${uid}`)
      .on<Record<string, unknown>>(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "notifications", filter: `recipient_id=eq.${uid}` },
        (payload) => {
          const row = payload.new as unknown as Notification;
          setItems((previous) => (previous.some((n) => n.id === row.id) ? previous : [row, ...previous]));
          setUnreadCount((count) => count + 1);
          void showLocalNotification(row.title, row.body ?? "PulseDesk");
        },
      )
      .subscribe();
    return () => {
      void supabase?.removeChannel(channel);
    };
  }, [uid]);

  const markRead = useCallback(
    async (id: string): Promise<void> => {
      const target = items.find((n) => n.id === id);
      if (!target || target.is_read) return;
      // Optimistic — roll back if the API rejects it (e.g. 403/404).
      setItems((previous) => previous.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
      setUnreadCount((count) => Math.max(0, count - 1));
      try {
        await api.patch<Notification>(`/api/notifications/${id}/read`);
      } catch (err) {
        setItems((previous) => previous.map((n) => (n.id === id ? { ...n, is_read: false } : n)));
        setUnreadCount((count) => count + 1);
        throw new Error(errorMessage(err));
      }
    },
    [items],
  );

  const markAllRead = useCallback(async (): Promise<void> => {
    const previousItems = items;
    const previousCount = unreadCount;
    setItems((previous) => previous.map((n) => (n.is_read ? n : { ...n, is_read: true })));
    setUnreadCount(0);
    try {
      await api.post<void>("/api/notifications/read-all");
    } catch (err) {
      setItems(previousItems);
      setUnreadCount(previousCount);
      throw new Error(errorMessage(err));
    }
  }, [items, unreadCount]);

  return { items, unreadCount, loading, error, refresh, markRead, markAllRead };
}

const NotificationsContext = createContext<NotificationsApi | null>(null);

export function NotificationsProvider({ children }: { children: React.ReactNode }) {
  const value = useNotificationsStore();
  return <NotificationsContext.Provider value={value}>{children}</NotificationsContext.Provider>;
}

/** Read the shared notification inbox (list, unread badge, actions). */
export function useNotifications(): NotificationsApi {
  const context = useContext(NotificationsContext);
  if (!context) throw new Error("useNotifications must be used inside <NotificationsProvider>");
  return context;
}
