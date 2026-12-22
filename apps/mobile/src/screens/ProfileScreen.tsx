import React, { useEffect, useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";

import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { api } from "../services/api";
import type { Profile } from "../shared";
import { Card } from "../components/Card";
import { ScreenHeader } from "../components/ScreenHeader";
import { Button } from "../components/Button";
import { RoleBadge } from "../components/Badge";
import { colors, radius, spacing } from "../theme";

export function ProfileScreen() {
  const { profile, refreshProfile, signOut } = useAuth();
  const toast = useToast();
  const [fullName, setFullName] = useState(profile?.full_name ?? "");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (profile) setFullName(profile.full_name);
  }, [profile]);

  async function save() {
    if (fullName.trim().length < 2) return toast.show("Name must contain at least 2 characters", "error");
    setBusy(true);
    try {
      await api.patch<Profile>("/api/profile", { full_name: fullName.trim() });
      await refreshProfile();
      toast.show("Profile updated", "success");
    } catch (error) {
      toast.show(error instanceof Error ? error.message : "Could not update profile", "error");
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    try {
      await signOut();
    } catch (error) {
      toast.show(error instanceof Error ? error.message : "Could not sign out", "error");
    }
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScreenHeader title="Profile" />
      <ScrollView contentContainerStyle={styles.wrap}>
        <Card style={styles.profile}>
          <View style={styles.avatar}><Text style={styles.avatarText}>{profile?.full_name?.charAt(0)?.toUpperCase() ?? "P"}</Text></View>
          <Text style={styles.email}>{profile?.email ?? ""}</Text>
          {profile ? <RoleBadge role={profile.role} /> : null}
        </Card>
        <Card style={styles.form}>
          <Text style={styles.label}>Full name</Text>
          <TextInput value={fullName} onChangeText={setFullName} style={styles.input} />
          <Button title="Save changes" loading={busy} onPress={() => void save()} />
        </Card>
        <Button title="Sign out" variant="danger" onPress={() => void logout()} />
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  wrap: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
  profile: { alignItems: "center", gap: spacing.sm },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: colors.accentSoft, alignItems: "center", justifyContent: "center" },
  avatarText: { color: colors.accent, fontSize: 30, fontWeight: "900" },
  email: { color: colors.muted },
  form: { gap: spacing.sm },
  label: { color: colors.ink, fontWeight: "800" },
  input: { minHeight: 48, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surfaceAlt, color: colors.ink, paddingHorizontal: spacing.md },
});
