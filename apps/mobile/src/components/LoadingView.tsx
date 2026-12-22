import React from "react";
import { ActivityIndicator, StyleSheet, Text, View } from "react-native";

import { colors, font, spacing } from "../theme";

interface LoadingViewProps {
  label?: string;
  /** Keep the parent's background (e.g. when embedded in a card). */
  embedded?: boolean;
}

/** Centred spinner used for every first load. */
export function LoadingView({ label, embedded = false }: LoadingViewProps) {
  return (
    <View style={[styles.wrap, embedded && styles.embedded]}>
      <ActivityIndicator size="large" color={colors.accent} />
      {label ? <Text style={styles.label}>{label}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: colors.bg,
    padding: spacing.xl,
    gap: spacing.md,
  },
  embedded: {
    backgroundColor: "transparent",
    paddingVertical: spacing.xl,
  },
  label: {
    fontSize: font.body,
    color: colors.muted,
  },
});
