import React, { useState } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import type { NativeStackScreenProps } from "@react-navigation/native-stack";

import { useAuth } from "../../context/AuthContext";
import { useToast } from "../../context/ToastContext";
import { Button } from "../../components/Button";
import { ScreenHeader } from "../../components/ScreenHeader";
import { colors, radius, spacing } from "../../theme";
import type { AuthStackParamList } from "../../navigation/types";

type Props = NativeStackScreenProps<AuthStackParamList, "Register">;

export function RegisterScreen({ navigation }: Props) {
  const { configured, signUp } = useAuth();
  const toast = useToast();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (!fullName.trim() || !email.trim() || password.length < 8) {
      toast.show("Enter a name, email, and password of at least 8 characters", "error");
      return;
    }
    setBusy(true);
    try {
      await signUp(fullName.trim(), email.trim(), password);
      toast.show("Account created. Check email if confirmation is enabled.", "success");
      navigation.navigate("Login");
    } catch (error) {
      toast.show(error instanceof Error ? error.message : "Registration failed", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <ScreenHeader title="Create account" onBack={() => navigation.goBack()} />
      <ScrollView contentContainerStyle={styles.wrap}>
        <Text style={styles.help}>A demo or employee account can be used to submit IT requests.</Text>
        <View style={styles.form}>
          <TextInput accessibilityLabel="Full name" placeholder="Full name" value={fullName} onChangeText={setFullName} style={styles.input} />
          <TextInput accessibilityLabel="Email" placeholder="you@company.com" autoCapitalize="none" keyboardType="email-address" value={email} onChangeText={setEmail} style={styles.input} />
          <TextInput accessibilityLabel="Password" placeholder="Password (8+ characters)" secureTextEntry value={password} onChangeText={setPassword} style={styles.input} />
          <Button title="Create account" loading={busy} disabled={!configured} onPress={() => void submit()} />
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1, backgroundColor: colors.bg },
  wrap: { padding: spacing.lg, gap: spacing.lg },
  help: { color: colors.muted, textAlign: "center" },
  form: { gap: spacing.md },
  input: { minHeight: 48, borderRadius: radius.sm, borderWidth: 1, borderColor: colors.line, backgroundColor: colors.surface, color: colors.ink, paddingHorizontal: spacing.md },
});
