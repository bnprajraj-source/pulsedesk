import React from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";

import { api } from "../services/api";
import { useAsyncData } from "../hooks/useAsyncData";
import { useToast } from "../context/ToastContext";
import type { Alert } from "../shared";
import { Card } from "../components/Card";
import { ScreenHeader } from "../components/ScreenHeader";
import { Button } from "../components/Button";
import { EmptyState } from "../components/EmptyState";
import { PriorityBadge, StatusBadge } from "../components/Badge";
import { colors, spacing } from "../theme";

export function AlertsScreen() {
  const toast = useToast();
  const resource = useAsyncData(() => api.get<Alert[]>("/api/alerts", { limit: 100 }), []);

  async function action(id: string, type: "acknowledge" | "resolve") {
    try {
      await api.patch<Alert>(`/api/alerts/${id}/${type}`);
      await resource.refresh();
      toast.show(type === "acknowledge" ? "Alert acknowledged" : "Alert resolved", "success");
    } catch (error) {
      toast.show(error instanceof Error ? error.message : "Could not update alert", "error");
    }
  }

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={styles.wrap}
      refreshControl={<RefreshControl refreshing={resource.refreshing} onRefresh={() => void resource.refresh()} />}
    >
      <ScreenHeader title="Infrastructure alerts" subtitle={resource.data ? `${resource.data.length} in feed` : undefined} />
      {resource.loading ? <Text style={styles.muted}>Loading alerts...</Text> : resource.error ? (
        <EmptyState title="Could not load alerts" subtitle={resource.error} tone="error" action={{ label: "Retry", onPress: () => void resource.reload() }} />
      ) : !resource.data?.length ? (
        <EmptyState title="No active alerts" subtitle="Infrastructure is currently within thresholds." />
      ) : resource.data.map((alert) => (
        <Card key={alert.id} style={styles.alert}>
          <View style={styles.row}>
            <PriorityBadge priority={alert.severity} />
            <StatusBadge status={alert.status} />
          </View>
          <Text style={styles.title}>{alert.server?.name ?? "Infrastructure"} · {alert.alert_type.replaceAll("_", " ")}</Text>
          <Text style={styles.message}>{alert.message}</Text>
          {alert.status !== "Resolved" ? (
            <View style={styles.actions}>
              {alert.status !== "Acknowledged" ? <Button small title="Acknowledge" variant="secondary" onPress={() => void action(alert.id, "acknowledge")} /> : null}
              <Button small title="Resolve" onPress={() => void action(alert.id, "resolve")} />
            </View>
          ) : null}
        </Card>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  wrap: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xl },
  muted: { color: colors.muted },
  alert: { gap: spacing.sm },
  row: { flexDirection: "row", justifyContent: "space-between" },
  title: { color: colors.ink, fontWeight: "800" },
  message: { color: colors.muted, lineHeight: 20 },
  actions: { flexDirection: "row", justifyContent: "flex-end", gap: spacing.sm },
});
