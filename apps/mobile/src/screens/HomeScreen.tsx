import React from "react";
import { RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { useNavigation } from "@react-navigation/native";

import { useAuth } from "../context/AuthContext";
import { useAsyncData } from "../hooks/useAsyncData";
import { api } from "../services/api";
import type { AnalyticsOverview, Paginated, Ticket } from "../shared";
import { Card } from "../components/Card";
import { ScreenHeader } from "../components/ScreenHeader";
import { StatCard } from "../components/StatCard";
import { EmptyState } from "../components/EmptyState";
import { StatusBadge } from "../components/Badge";
import { colors, font, spacing } from "../theme";

export function HomeScreen() {
  const { profile, role } = useAuth();
  const navigation = useNavigation();
  const tickets = useAsyncData(() => api.get<Paginated<Ticket>>("/api/tickets", { page: 1, size: 5 }), []);
  const overview = useAsyncData(
    () => api.get<AnalyticsOverview>("/api/analytics/overview"),
    [],
  );
  const showOverview = role === "ADMIN" || role === "ENGINEER" || role === "VIEWER";

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={styles.wrap}
      refreshControl={
        <RefreshControl refreshing={tickets.refreshing} onRefresh={() => { void tickets.refresh(); if (showOverview) void overview.refresh(); }} />
      }
    >
      <ScreenHeader title={`Good day, ${profile?.full_name?.split(" ")[0] ?? "there"}`} subtitle={role ?? "PulseDesk"} />
      {showOverview && overview.data ? (
        <View style={styles.stats}>
          <StatCard label="Open tickets" value={overview.data.tickets.open} icon="file-tray-outline" tone="accent" />
          <StatCard label="Active incidents" value={overview.data.incidents.active} icon="flame-outline" tone="danger" />
          <StatCard label="Open alerts" value={overview.data.alerts.open} icon="warning-outline" tone="warning" />
        </View>
      ) : null}
      <Card>
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Recent tickets</Text>
          <Text style={styles.link} onPress={() => navigation.navigate("Tickets" as never)}>View all</Text>
        </View>
        {tickets.loading ? <Text style={styles.muted}>Loading tickets...</Text> : tickets.error ? (
          <EmptyState title="Could not load tickets" subtitle={tickets.error} tone="error" action={{ label: "Retry", onPress: () => void tickets.reload() }} />
        ) : !tickets.data?.items.length ? (
          <EmptyState title="No tickets yet" subtitle="Create a ticket when you need IT support." />
        ) : (
          tickets.data.items.map((ticket) => (
            <View key={ticket.id} style={styles.ticketRow}>
              <View style={styles.ticketText}>
                <Text style={styles.ticketTitle}>#{ticket.number} {ticket.title}</Text>
                <Text style={styles.ticketMeta}>{ticket.category} · {ticket.priority}</Text>
              </View>
              <StatusBadge status={ticket.status} />
            </View>
          ))
        )}
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  wrap: { paddingBottom: spacing.xl, gap: spacing.md },
  stats: { flexDirection: "row", flexWrap: "wrap", paddingHorizontal: spacing.lg, gap: spacing.sm },
  sectionHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: spacing.sm },
  sectionTitle: { color: colors.ink, fontSize: font.title, fontWeight: "800" },
  link: { color: colors.accent, fontWeight: "700" },
  muted: { color: colors.muted },
  ticketRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, borderTopWidth: 1, borderTopColor: colors.line, paddingVertical: spacing.md },
  ticketText: { flex: 1 },
  ticketTitle: { color: colors.ink, fontWeight: "700", marginBottom: 3 },
  ticketMeta: { color: colors.muted, fontSize: 12 },
});
