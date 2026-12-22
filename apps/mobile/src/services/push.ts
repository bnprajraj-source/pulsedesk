// expo-notifications integration.
//
// What works today: foreground + background *local* notifications raised from live
// events (Supabase Realtime inserts for the signed-in user). Tapping a notification
// deep-links into the matching screen via the notification `link` payload.
//
// Registering the device push token with a backend push service is NOT wired up yet:
// the PulseDesk API does not expose an endpoint for expo push tokens, so no token is
// sent anywhere. When that endpoint lands, call `Notifications.getExpoPushTokenAsync()`
// here and POST the token alongside the existing auth handshake.
import { useCallback } from "react";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { navigateFromLink } from "../navigation/navigationRef";

/**
 * `shouldShowBanner` / `shouldShowList` exist in newer expo-notifications builds;
 * this SDK version only declares `shouldShowAlert`, so they are carried as optional
 * extras for forward compatibility (harmless when ignored by the native side).
 */
type NotificationBehaviorCompat = Notifications.NotificationBehavior & {
  shouldShowBanner?: boolean;
  shouldShowList?: boolean;
};

const ANDROID_CHANNEL_ID = "pulsedesk";

let configured = false;

/** Idempotent — call once at app start. Never throws: a permissions denial must not crash the app. */
export async function configurePushNotifications(): Promise<void> {
  if (configured) return;
  configured = true;
  try {
    const behavior: NotificationBehaviorCompat = {
      shouldShowAlert: true,
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    };
    Notifications.setNotificationHandler({
      handleNotification: async () => behavior,
    });

    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL_ID, {
        name: "PulseDesk alerts",
        description: "Ticket, incident and infrastructure updates",
        importance: Notifications.AndroidImportance.DEFAULT,
        vibrationPattern: [0, 200, 100, 200],
        lightColor: "#0f766e",
      });
    }

    const current = await Notifications.getPermissionsAsync();
    if (!current.granted) {
      // Best effort — denial is fine, the in-app Notifications tab still works.
      await Notifications.requestPermissionsAsync();
    }
  } catch (error) {
    console.warn("[push] notification setup skipped:", error);
  }
}

/** Raise a local notification right now (no push server required). */
export async function showLocalNotification(title: string, body: string): Promise<void> {
  try {
    await Notifications.scheduleNotificationAsync({
      content: { title, body, data: {}, ...(Platform.OS === "android" ? { channelId: ANDROID_CHANNEL_ID } : {}) },
      trigger: null,
    });
  } catch (error) {
    console.warn("[push] local notification failed:", error);
  }
}

/**
 * Hook form of `showLocalNotification` — returns a stable callback so screens can
 * fire a toast-equivalent system notification: `const notify = useLocalNotification()`.
 */
export function useLocalNotification(): (title: string, body?: string) => void {
  return useCallback((title: string, body?: string) => {
    void showLocalNotification(title, body ?? "");
  }, []);
}

/**
 * Route notification taps: payload `{ link: "/tickets/:id" }` → in-app screen.
 * Returns an unsubscribe function (safe when notifications are unavailable).
 */
export function registerNotificationTapHandler(): () => void {
  try {
    const subscription = Notifications.addNotificationResponseReceivedListener((response) => {
      const data = response.notification.request.content.data as { link?: unknown } | undefined;
      const link = typeof data?.link === "string" ? data.link : null;
      if (link) navigateFromLink(link);
    });
    return () => subscription.remove();
  } catch (error) {
    console.warn("[push] tap handler unavailable:", error);
    return () => undefined;
  }
}
