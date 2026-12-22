import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";

import { api } from "../../services/api";
import { useAsyncData } from "../../hooks/useAsyncData";
import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import type { Ticket, TicketComment } from "../../shared";
import { TICKET_STATUSES } from "../../shared";
import { Card } from "../../components/Card";
import { ScreenHeader } from "../../components/ScreenHeader";
import { Button } from "../../components/Button";
import { EmptyState } from "../../components/EmptyState";
import { PriorityBadge, StatusBadge } from "../../components/Badge";
import { colors, radius, spacing } from "../../theme";
import type { TicketsStackParamList } from "../../navigation/types";

type Props = NativeStackScreenProps<TicketsStackParamList, "TicketDetail">;

export function TicketDetailScreen({ route, navigation }: Props) {
  const { ticketId } = route.params;
  const { role } = useAuth();
  const toast = useToast();
  const ticket = useAsyncData(() => api.get<Ticket>(`/api/tickets/${ticketId}`), [ticketId]);
  const comments = useAsyncData(() => api.get<TicketComment[]>(`/api/tickets/${ticketId}/comments`), [ticketId]);
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);

  async function sendComment() {
    if (!comment.trim()) return;
    setBusy(true);
    try {
      const created = await api.post<TicketComment>(`/api/tickets/${ticketId}/comments`, { body: comment.trim() });
      comments.setData((previous) => previous ? [...previous, created] : [created]);
      setComment("");
      toast.show("Comment added", "success");
    } catch (error) {
      toast.show(error instanceof Error ? error.message : "Could not add comment", "error");
    } finally {
      setBusy(false);
    }
  }

  async function setStatus(status: Ticket["status"]) {
    try {
      const updated = await api.patch<Ticket>(`/api/tickets/${ticketId}`, { status });
      ticket.setData(updated);
      toast.show(`Status changed to ${status}`, "success");
    } catch (error) {
      toast.show(error instanceof Error ? error.message : "Could not update ticket", "error");
    }
  }

  const current = ticket.data;
  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScreenHeader title={current ? `Ticket #${current.number}` : "Ticket"} onBack={() => navigation.goBack()} />
      <ScrollView
        contentContainerStyle={styles.wrap}
        keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={ticket.refreshing || comments.refreshing} onRefresh={() => { void ticket.refresh(); void comments.refresh(); }} />}
      >
        {ticket.loading ? <Text style={styles.muted}>Loading ticket...</Text> : ticket.error ? (
          <EmptyState title="Could not load ticket" subtitle={ticket.error} tone="error" action={{ label: "Retry", onPress: () => void ticket.reload() }} />
        ) : current ? (
          <>
            <Card style={styles.card}>
              <View style={styles.badges}><PriorityBadge priority={current.priority} /><StatusBadge status={current.status} /></View>
              <Text style={styles.title}>{current.title}</Text>
              <Text style={styles.description}>{current.description || "No description provided."}</Text>
              <Text style={styles.meta}>{current.category} · Requester: {current.requester?.full_name ?? "Unknown"}</Text>
            </Card>
            {role === "ADMIN" || role === "ENGINEER" ? (
              <Card style={styles.card}>
                <Text style={styles.sectionTitle}>Update status</Text>
                <View style={styles.statuses}>
                  {TICKET_STATUSES.map((status) => (
                    <Button key={status} small title={status} variant={current.status === status ? "primary" : "secondary"} onPress={() => void setStatus(status)} />
                  ))}
                </View>
              </Card>
            ) : null}
            <Text style={styles.commentsTitle}>Comments</Text>
            {comments.error ? (
              <EmptyState title="Could not load comments" subtitle={comments.error} tone="error" action={{ label: "Retry", onPress: () => void comments.reload() }} />
            ) : !comments.data?.length ? (
              <Text style={styles.muted}>No comments yet.</Text>
            ) : comments.data.map((item) => (
              <Card key={item.id} padded={false} style={styles.comment}>
                <Text style={styles.commentAuthor}>{item.author?.full_name ?? "Support"}</Text>
                <Text style={styles.commentBody}>{item.body}</Text>
              </Card>
            ))}
            <View style={styles.reply}>
              <TextInput value={comment} onChangeText={setComment} placeholder="Write a comment…" placeholderTextColor={colors.muted} multiline style={styles.input} />
              <Button small title="Send" loading={busy} disabled={!comment.trim()} onPress={() => void sendComment()} />
            </View>
          </>
        ) : null}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  wrap: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xl },
  muted: { color: colors.muted },
  card: { gap: spacing.sm },
  badges: { flexDirection: "row", gap: spacing.sm },
  title: { color: colors.ink, fontSize: 20, fontWeight: "900" },
  description: { color: colors.ink, lineHeight: 21 },
  meta: { color: colors.muted, fontSize: 12 },
  sectionTitle: { color: colors.ink, fontWeight: "800" },
  statuses: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  commentsTitle: { color: colors.ink, fontSize: 16, fontWeight: "800", marginTop: spacing.sm },
  comment: { padding: spacing.md, gap: 4 },
  commentAuthor: { color: colors.accent, fontWeight: "800", fontSize: 12 },
  commentBody: { color: colors.ink },
  reply: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm, marginTop: spacing.sm },
  input: { flex: 1, minHeight: 44, maxHeight: 100, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, color: colors.ink, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
});
