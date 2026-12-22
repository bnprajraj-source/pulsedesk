import { useEffect, useRef, useSyncExternalStore } from "react";
import { io } from "socket.io-client";
import type { Socket } from "socket.io-client";
import type { ClientToServerEvents, ServerToClientEvents } from "@pulsedesk/shared/types";
import { API_BASE_URL } from "../services/api";

/**
 * REAL-TIME TRANSPORT
 *
 * Web uses Socket.IO as its single live-event transport — there is deliberately
 * no Supabase Realtime channel in this app so a single, auditable event system
 * exists (mirrors `server/src/sockets/index.ts`). All operational events
 * (`notification`, `alert:*`, `ticket:*`, `incident:*`, `metric:new`) arrive on
 * this one connection, and pages refresh through the `useRefreshBus()` below.
 */

export type AppSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

/**
 * Minimal subscriber view for dynamically-selected event names: Socket.IO's
 * generic listener types can't be expressed over a runtime `event` string.
 */
interface UntypedSocket {
  on(event: string, listener: (payload: never) => void): void;
  off(event: string, listener: (payload: never) => void): void;
}
export type SocketStatus = "idle" | "connecting" | "connected" | "error";

const statusListeners = new Set<() => void>();
let socket: AppSocket | null = null;
let status: SocketStatus = "idle";

function subscribeStatus(fn: () => void): () => void {
  statusListeners.add(fn);
  return () => {
    statusListeners.delete(fn);
  };
}

function setStatus(next: SocketStatus): void {
  if (status === next) return;
  status = next;
  for (const fn of statusListeners) fn();
}

/** Open the shared socket (no-op when already connected or in demo mode). */
export function connectSocket(accessToken: string): void {
  if (socket || !accessToken) return;
  setStatus("connecting");
  const s = io(API_BASE_URL, {
    auth: { token: accessToken },
    transports: ["websocket"],
  }) as unknown as AppSocket;
  socket = s;
  s.on("connect", () => {
    if (socket === s) setStatus("connected");
  });
  s.on("disconnect", () => {
    if (socket === s) setStatus("connecting"); // socket.io auto-reconnects
    else setStatus("idle");
  });
  s.on("connect_error", () => {
    if (socket === s) setStatus("error");
  });
}

export function disconnectSocket(): void {
  const s = socket;
  socket = null;
  setStatus("idle");
  s?.disconnect();
}

export function getSocket(): AppSocket | null {
  return socket;
}

export function useSocketStatus(): SocketStatus {
  return useSyncExternalStore(subscribeStatus, () => status, () => status);
}

/**
 * Subscribe to a server event for as long as the component is mounted.
 * The handler lives in a ref, so a fresh closure never re-subscribes.
 */
export function useSocketEvent<E extends keyof ServerToClientEvents>(event: E, handler: ServerToClientEvents[E]): void {
  const handlerRef = useRef(handler);
  useEffect(() => {
    handlerRef.current = handler;
  });

  const currentStatus = useSocketStatus();
  useEffect(() => {
    // Socket.IO's generic listener types don't compose with a dynamically
    // selected event name, so subscribe through a deliberately untyped view.
    const s = socket as unknown as UntypedSocket | null;
    if (!s) return;
    const listener = (payload: never): void => {
      (handlerRef.current as unknown as (p: unknown) => void)(payload);
    };
    s.on(event, listener);
    return () => {
      s.off(event, listener);
    };
  }, [event, currentStatus]);
}

// ---------------------------------------------------------------------------
// Refresh bus — pages subscribe so live events can trigger `reload()` without
// the socket module knowing anything about individual pages.
// ---------------------------------------------------------------------------

type RefreshHandler = () => void;
const refreshHandlers = new Set<RefreshHandler>();

/** Tell every subscribed view to re-fetch its data. */
export function invalidateRefresh(): void {
  for (const handler of refreshHandlers) handler();
}

/** Re-run `handler` whenever a live event asks the current view to refresh. */
export function useRefreshBus(handler: RefreshHandler): void {
  const ref = useRef(handler);
  ref.current = handler;

  useEffect(() => {
    const wrapped = () => ref.current();
    refreshHandlers.add(wrapped);
    return () => {
      refreshHandlers.delete(wrapped);
    };
  }, []);
}
