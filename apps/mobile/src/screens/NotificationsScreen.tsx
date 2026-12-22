import React from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";

import { useNotifications } from "../hooks/useNotifications";
import { useToast } from "../context/ToastContext";
import { navigateFromLink } from "../navigation/navigationRef";
import { Card } from "../components/Card";
import { ScreenHeader } from "../components/ScreenHeader";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { colors, spacing } from "../theme";

export function NotificationsScreen() {
  const { items, unreadCount, loading, error, refresh, markRead, markAllRead } = useNotifications();
  const toast = useToast();

  async function openNotification(id: string, link: string | null) {
    try {
      await markRead(id);
      if (link) navigateFromLink(link);
    } catch (notificationError) {
      toast.show(notificationError instanceof Error ? notificationError.message : "Could not open notification", "error");
    }
  }

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={styles.wrap}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={() => void refresh()} />}
    >
      <ScreenHeader
        title="Notifications"
        subtitle={`${unreadCount} unread`}
        right={<Button small title="Mark all" variant="secondary" disabled={unreadCount === 0} onPress={() => { void markAllRead().catch((reason) => toast.show(reason instanceof Error ? reason.message : "Could not update notifications", "error")); }} />}
      />
      {error ? (
        <EmptyState title="Could not load notifications" subtitle={error} tone="error" action={{ label: "Retry", onPress: () => void refresh() }} />
      ) : loading && !items.length ? (
        <Text style={styles.muted}>Loading notifications...</Text>
      ) : !items.length ? (
        <EmptyState title="All caught up" subtitle="New ticket, incident and alert updates will appear here." />
      ) : items.map((item) => (
        <Pressable key={item.id} onPress={() => void openNotification(item.id, item.link)}>
          <Card style={[styles.item, !item.is_read && styles.unread]}>
            <View style={styles.row}>
              <Text style={styles.title}>{item.title}</Text>
              {!item.is_read ? <View style={styles.dot} /> : null}
            </View>
            {item.body ? <Text style={styles.body}>{item.body}</Text> : null}
            <Text style={styles.time}>{new Date(item.created_at).toLocaleString()}</Text>
          </Card>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  wrap: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xl },
  muted: { color: colors.muted, padding: spacing.lg, textAlign: "center" },
  item: { gap: 4 },
  unread: { borderColor: colors.accent, backgroundColor: "#f6fffd" },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  title: { flex: 1, color: colors.ink, fontWeight: "800" },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  body: { color: colors.muted, lineHeight: 20 },
  time: { color: colors.muted, fontSize: 12, marginTop: 4 },
});
