import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";

import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { Button } from "../../components/Button";
import { colors, font, radius, spacing } from "../../theme";
import type { AuthStackParamList } from "../../navigation/types";

type Props = NativeStackScreenProps<AuthStackParamList, "Login">;

export function LoginScreen({ navigation }: Props) {
  const { configured, signIn } = useAuth();
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!configured) return;
    if (!email.trim() || !password) {
      toast.show("Enter your email and password", "error");
      return;
    }
    setBusy(true);
    try {
      await signIn(email.trim(), password);
    } catch (error) {
      toast.show(error instanceof Error ? error.message : "Sign in failed", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScrollView contentContainerStyle={styles.wrap} keyboardShouldPersistTaps="handled">
        <View style={styles.brand}>
          <Text style={styles.logo}>PD</Text>
          <Text style={styles.title}>PulseDesk</Text>
          <Text style={styles.subtitle}>Secure IT operations access</Text>
        </View>
        {!configured ? (
          <View style={styles.notice}>
            <Text style={styles.noticeText}>Supabase is not configured. Set the EXPO_PUBLIC_SUPABASE_* variables.</Text>
          </View>
        ) : null}
        <TextInput
          accessibilityLabel="Email"
          placeholder="you@company.com"
          placeholderTextColor={colors.muted}
          autoCapitalize="none"
          keyboardType="email-address"
          value={email}
          onChangeText={setEmail}
          style={styles.input}
        />
        <TextInput
          accessibilityLabel="Password"
          placeholder="Password"
          placeholderTextColor={colors.muted}
          secureTextEntry
          value={password}
          onChangeText={setPassword}
          style={styles.input}
        />
        <Button title="Sign in" loading={busy} disabled={!configured} onPress={() => void submit()} />
        <View style={styles.links}>
          <Text style={styles.link} onPress={() => navigation.navigate("Register")}>Create account</Text>
          <Text style={styles.link} onPress={() => navigation.navigate("ForgotPassword")}>Forgot password?</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  wrap: { flexGrow: 1, justifyContent: "center", padding: spacing.xl, gap: spacing.md },
  brand: { alignItems: "center", marginBottom: spacing.lg },
  logo: { width: 64, height: 64, borderRadius: radius.lg, backgroundColor: colors.accent, color: colors.white, textAlign: "center", textAlignVertical: "center", fontSize: 24, fontWeight: "900", overflow: "hidden" },
  title: { marginTop: spacing.md, color: colors.ink, fontSize: 30, fontWeight: "900" },
  subtitle: { marginTop: 4, color: colors.muted, fontSize: font.body },
  notice: { borderRadius: radius.md, backgroundColor: "#fff7ed", borderWidth: 1, borderColor: "#fed7aa", padding: spacing.md },
  noticeText: { color: "#9a3412", textAlign: "center" },
  input: { minHeight: 48, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, color: colors.ink, paddingHorizontal: spacing.md },
  links: { flexDirection: "row", justifyContent: "space-between", marginTop: spacing.sm },
  link: { color: colors.accent, fontSize: font.body, fontWeight: "700" },
});
