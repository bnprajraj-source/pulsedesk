import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";

import { api } from "../../services/api";
import { useToast } from "../../context/ToastContext";
import { ScreenHeader } from "../../components/ScreenHeader";
import { Button } from "../../components/Button";
import { TICKET_CATEGORIES, TICKET_PRIORITIES } from "../../shared";
import type { Ticket, TicketPriority } from "../../shared";
import { colors, radius, spacing } from "../../theme";
import type { TicketsStackParamList } from "../../navigation/types";

type Props = NativeStackScreenProps<TicketsStackParamList, "CreateTicket">;

export function CreateTicketScreen({ navigation }: Props) {
  const toast = useToast();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState<(typeof TICKET_CATEGORIES)[number]>("General");
  const [priority, setPriority] = useState<TicketPriority>("Medium");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (title.trim().length < 3) return toast.show("Add a title of at least 3 characters", "error");
    setBusy(true);
    try {
      const ticket = await api.post<Ticket>("/api/tickets", { title: title.trim(), description: description.trim() || null, category, priority });
      toast.show(`Ticket #${ticket.number} created`, "success");
      navigation.replace("TicketDetail", { ticketId: ticket.id });
    } catch (error) {
      toast.show(error instanceof Error ? error.message : "Could not create ticket", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScreenHeader title="New ticket" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        <Text style={styles.label}>Title</Text>
        <TextInput value={title} onChangeText={setTitle} placeholder="Short summary of the issue" style={styles.input} />
        <Text style={styles.label}>Description</Text>
        <TextInput value={description} onChangeText={setDescription} placeholder="Steps to reproduce or useful details" multiline style={[styles.input, styles.textArea]} />
        <Text style={styles.label}>Category</Text>
        <View style={styles.options}>
          {TICKET_CATEGORIES.map((value) => (
            <Button key={value} small title={value} variant={category === value ? "primary" : "secondary"} onPress={() => setCategory(value)} />
          ))}
        </View>
        <Text style={styles.label}>Priority</Text>
        <View style={styles.options}>
          {TICKET_PRIORITIES.map((value) => (
            <Button key={value} small title={value} variant={priority === value ? "primary" : "secondary"} onPress={() => setPriority(value)} />
          ))}
        </View>
        <Button title="Create ticket" loading={busy} onPress={() => void submit()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  wrap: { padding: spacing.lg, gap: spacing.sm, paddingBottom: spacing.xl },
  label: { color: colors.ink, fontWeight: "800", marginTop: spacing.sm },
  input: { minHeight: 48, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, color: colors.ink, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  textArea: { minHeight: 110, textAlignVertical: "top" },
  options: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
});
