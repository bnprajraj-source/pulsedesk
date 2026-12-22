import React, { useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";

import { api } from "../../services/api";
import { useAsyncData } from "../../hooks/useAsyncData";
import type { Paginated, Ticket } from "../../shared";
import { Card } from "../../components/Card";
import { ScreenHeader } from "../../components/ScreenHeader";
import { Button } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import { PriorityBadge, StatusBadge } from "../../components/Badge";
import { colors, radius, spacing } from "../../theme";
import type { TicketsStackParamList } from "../../navigation/types";

type Props = NativeStackScreenProps<TicketsStackParamList, "TicketsList">;

export function TicketsScreen({ navigation }: Props) {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const resource = useAsyncData(
    () => api.get<Paginated<Ticket>>("/api/tickets", { page: 1, size: 50, search: search || undefined, status: status || undefined }),
    [search, status],
  );

  return (
    <ScrollView
      style={styles.flex}
      contentContainerStyle={styles.wrap}
      refreshControl={<RefreshControl refreshing={resource.refreshing} onRefresh={() => void resource.refresh()} />}
    >
      <ScreenHeader
        title="Tickets"
        subtitle={resource.data ? `${resource.data.total} total` : undefined}
        right={<Button small title="New" onPress={() => navigation.navigate("CreateTicket")} />}
      />
      <View style={styles.filters}>
        <TextInput value={search} onChangeText={setSearch} placeholder="Search tickets" placeholderTextColor={colors.muted} style={styles.search} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.statuses}>
          {["", "Open", "In Progress", "Pending", "Resolved", "Closed"].map((value) => (
            <Pressable key={value} onPress={() => setStatus(value)} style={[styles.chip, status === value && styles.chipActive]}>
              <Text style={[styles.chipText, status === value && styles.chipTextActive]}>{value || "All"}</Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>
      {resource.loading ? <Text style={styles.muted}>Loading tickets...</Text> : resource.error ? (
        <EmptyState title="Could not load tickets" subtitle={resource.error} tone="error" action={{ label: "Retry", onPress: () => void resource.reload() }} />
      ) : !resource.data?.items.length ? (
        <EmptyState title="No tickets found" subtitle="Try another search or create a new request." />
      ) : resource.data.items.map((ticket) => (
        <Pressable key={ticket.id} onPress={() => navigation.navigate("TicketDetail", { ticketId: ticket.id })}>
          <Card style={styles.ticket}>
            <View style={styles.row}>
              <Text style={styles.number}>#{ticket.number}</Text>
              <PriorityBadge priority={ticket.priority} />
            </View>
            <Text style={styles.title}>{ticket.title}</Text>
            <Text style={styles.meta}>{ticket.category} · {ticket.requester?.full_name ?? "Requester"}</Text>
            <StatusBadge status={ticket.status} />
          </Card>
        </Pressable>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  wrap: { paddingBottom: spacing.xl, gap: spacing.sm },
  filters: { paddingHorizontal: spacing.lg, gap: spacing.sm },
  search: { minHeight: 44, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, color: colors.ink, paddingHorizontal: spacing.md },
  statuses: { gap: spacing.sm, paddingBottom: 4 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, paddingHorizontal: spacing.md, paddingVertical: 7 },
  chipActive: { borderColor: colors.accent, backgroundColor: colors.accentSoft },
  chipText: { color: colors.muted, fontWeight: "700" },
  chipTextActive: { color: colors.accent },
  muted: { color: colors.muted, padding: spacing.lg },
  ticket: { marginHorizontal: spacing.lg, marginBottom: spacing.xs, gap: spacing.sm },
  row: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  number: { color: colors.muted, fontWeight: "700" },
  title: { color: colors.ink, fontSize: 16, fontWeight: "800" },
  meta: { color: colors.muted, fontSize: 12 },
});
