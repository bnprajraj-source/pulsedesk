import React from "react";
import { StyleSheet, Text, View } from "react-native";

import { colors, font, meterColor, radius, spacing } from "../theme";

interface ProgressBarProps {
  label: string;
  /** 0–100 */
  value: number;
  /** Red at/above this %, amber just below it (defaults to 90/75 heuristic). */
  threshold?: number;
}

/** Coloured cpu / memory / disk meter. */
export function ProgressBar({ label, value, threshold }: ProgressBarProps) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  const color = meterColor(pct, threshold);
  return (
    <View style={styles.wrap}>
      <View style={styles.labels}>
        <Text style={styles.label}>{label}</Text>
        <Text style={[styles.value, { color }]}>{pct}%</Text>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${pct}%`, backgroundColor: color }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 4,
  },
  labels: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  label: {
    fontSize: font.small,
    color: colors.muted,
  },
  value: {
    fontSize: font.small,
    fontWeight: "700",
  },
  track: {
    height: 6,
    borderRadius: radius.pill,
    backgroundColor: colors.line,
    overflow: "hidden",
  },
  fill: {
    height: 6,
    borderRadius: radius.pill,
  },
});
