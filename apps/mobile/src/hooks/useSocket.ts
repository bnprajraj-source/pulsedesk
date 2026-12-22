// Socket.IO client — single realtime transport for operational events.
//
// Mobile subscribes to: alert:new/updated, ticket:created/updated,
// incident:created/updated, metric:new.
// The `notification` event is deliberately NOT handled here: notifications reach
// mobile through Supabase Realtime (see useNotifications) — one transport per
// event so users never see duplicates.
import { useEffect } from "react";
import { io, type Socket } from "socket.io-client";

import { API_URL } from "../config";
import type { ServerToClientEvents } from "../shared";

export const MOBILE_SOCKET_EVENTS = [
  "alert:new",
  "alert:updated",
  "ticket:created",
  "ticket:updated",
  "incident:created",
  "incident:updated",
  "metric:new",
] as const;

export type MobileSocketEvent = (typeof MOBILE_SOCKET_EVENTS)[number];

type AnyHandler = (payload: never) => void;

const handlers = new Map<MobileSocketEvent, Set<AnyHandler>>();
let socket: Socket<ServerToClientEvents> | null = null;

function dispatch(event: MobileSocketEvent, payload: unknown): void {
  const registered = handlers.get(event);
  if (!registered) return;
  registered.forEach((handler) => {
    try {
      (handler as (value: unknown) => void)(payload);
    } catch (error) {
      console.warn(`[socket] handler for "${event}" threw:`, error);
    }
  });
}

/** Open (or reuse) the authenticated socket. Safe to call repeatedly. */
export function connectSocket(accessToken: string): void {
  if (socket) return;
  const instance = io(API_URL, {
    auth: { token: accessToken },
    transports: ["websocket"],
    reconnection: true,
    reconnectionAttempts: Infinity,
  }) as unknown as Socket<ServerToClientEvents>;

  // Attach one dispatcher per operational event; individual handlers live in the map
  // so components can mount/unmount freely without touching the connection.
  const raw = instance as unknown as { on(event: string, callback: (payload: unknown) => void): void };
  MOBILE_SOCKET_EVENTS.forEach((event) => {
    raw.on(event, (payload) => dispatch(event, payload));
  });

  socket = instance;
}

export function disconnectSocket(): void {
  if (!socket) return;
  socket.removeAllListeners();
  socket.disconnect();
  socket = null;
}

export function getSocket(): Socket<ServerToClientEvents> | null {
  return socket;
}

/** Keeps the socket alive for as long as the access token exists (signed in). */
export function useSocketConnection(accessToken: string | null): void {
  useEffect(() => {
    if (!accessToken) {
      disconnectSocket();
      return;
    }
    connectSocket(accessToken);
    return () => disconnectSocket();
  }, [accessToken]);
}

/** Subscribe to a single operational event for the lifetime of the component. */
export function useSocketEvent<K extends MobileSocketEvent>(
  event: K,
  handler: ServerToClientEvents[K],
): void {
  useEffect(() => {
    let registered = handlers.get(event);
    if (!registered) {
      registered = new Set();
      handlers.set(event, registered);
    }
    const bound = handler as unknown as AnyHandler;
    registered.add(bound);
    return () => {
      registered?.delete(bound);
    };
  }, [event, handler]);
}
