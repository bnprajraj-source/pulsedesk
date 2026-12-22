import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { Button } from "./Button";
import { colors, font, spacing } from "../theme";

interface EmptyStateProps {
  title: string;
  subtitle?: string;
  icon?: React.ComponentProps<typeof Ionicons>["name"];
  tone?: "default" | "error";
  action?: { label: string; onPress: () => void };
}

/** Empty list / error-with-retry placeholder, centred in the available space. */
export function EmptyState({ title, subtitle, icon = "file-tray-outline", tone = "default", action }: EmptyStateProps) {
  const iconColor = tone === "error" ? colors.danger : colors.accent;
  return (
    <View style={styles.wrap}>
      <View style={[styles.iconCircle, { backgroundColor: tone === "error" ? "#fee2e2" : colors.accentSoft }]}>
        <Ionicons name={icon} size={30} color={iconColor} />
      </View>
      <Text style={styles.title}>{title}</Text>
      {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      {action ? (
        <View style={styles.action}>
          <Button title={action.label} onPress={action.onPress} variant="secondary" small />
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.xl,
    paddingHorizontal: spacing.lg,
    gap: spacing.sm,
  },
  iconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: spacing.xs,
  },
  title: {
    fontSize: font.medium,
    fontWeight: "700",
    color: colors.ink,
    textAlign: "center",
  },
  subtitle: {
    fontSize: font.body,
    color: colors.muted,
    textAlign: "center",
    lineHeight: 20,
  },
  action: {
    marginTop: spacing.sm,
  },
});
