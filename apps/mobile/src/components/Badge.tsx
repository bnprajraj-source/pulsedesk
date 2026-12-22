import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { priorityTone, statusToneFor, toneStyles, type Tone } from "../theme";
import type { TicketPriority } from "../shared";

interface BadgeProps {
  label: string;
  tone?: Tone;
}

/** Small pill used for statuses, priorities, severities and roles. */
export function Badge({ label, tone = "neutral" }: BadgeProps) {
  const palette = toneStyles[tone];
  return (
    <View style={[styles.pill, { backgroundColor: palette.bg }]}>
      <Text style={[styles.text, { color: palette.fg }]} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

/** Badge driven by any status string (ticket, incident or alert). */
export function StatusBadge({ status }: { status: string }) {
  return <Badge label={status} tone={statusToneFor(status)} />;
}

/** Badge for a ticket priority (also used for alert severity). */
export function PriorityBadge({ priority }: { priority: TicketPriority }) {
  return <Badge label={priority} tone={priorityTone[priority]} />;
}

export function RoleBadge({ role }: { role: string }) {
  return <Badge label={role} tone="accent" />;
}

const styles = StyleSheet.create({
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 999,
    alignSelf: "flex-start",
  },
  text: {
    fontSize: 12,
    fontWeight: "700",
    letterSpacing: 0.2,
  },
});
