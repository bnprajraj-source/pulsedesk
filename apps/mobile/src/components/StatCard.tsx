import React from "react";
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from "react-native";
import { Ionicons } from "@expo/vector-icons";

import { Card } from "./Card";
import { colors, font, spacing, toneStyles, type Tone } from "../theme";

interface StatCardProps {
  label: string;
  value: string | number;
  icon?: React.ComponentProps<typeof Ionicons>["name"];
  tone?: Tone;
  onPress?: () => void;
  style?: StyleProp<ViewStyle>;
}

/** Compact KPI tile for dashboards. */
export function StatCard({ label, value, icon, tone = "accent", onPress, style }: StatCardProps) {
  const palette = toneStyles[tone];
  const content = (
    <>
      {icon ? (
        <View style={[styles.icon, { backgroundColor: palette.bg }]}>
          <Ionicons name={icon} size={16} color={palette.fg} />
        </View>
      ) : null}
      <Text style={styles.value}>{value}</Text>
      <Text style={styles.label} numberOfLines={2}>
        {label}
      </Text>
    </>
  );

  if (onPress) {
    return (
      <Pressable onPress={onPress} style={({ pressed }) => [pressed && styles.pressed, style]}>
        <Card style={styles.card}>{content}</Card>
      </Pressable>
    );
  }
  return <Card style={[styles.card, style]}>{content}</Card>;
}

const styles = StyleSheet.create({
  card: {
    padding: spacing.md,
    gap: 6,
    minWidth: 110,
    flexGrow: 1,
  },
  icon: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
    alignSelf: "flex-start",
  },
  value: {
    fontSize: 24,
    fontWeight: "800",
    color: colors.ink,
  },
  label: {
    fontSize: font.small,
    color: colors.muted,
  },
  pressed: {
    opacity: 0.85,
  },
});
