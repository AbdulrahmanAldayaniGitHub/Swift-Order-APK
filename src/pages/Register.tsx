import { router } from "expo-router";
import { useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import { registerAdmin } from "../apis/api";

const COLORS = {
  ink: "#1c1a17",
  paper: "#fbf9f4",
  paperDim: "#f2ede1",
  chili: "#e4572e",
  chiliDark: "#c43f1a",
  stone: "#6b6459",
  stoneLight: "#a49c8d",
  line: "#ddd4c2",
  white: "#fffdf8",
};

export default function Register() {
  const [loginValue, setLoginValue] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleSubmit = async () => {
    if (!loginValue.trim() || !password) {
      setError("Please enter your login and password.");
      return;
    }

    setError("");
    setLoading(true);

    try {
      await registerAdmin({
        login: loginValue.trim(),
        password,
      });

      router.replace("/auth/login");
    } catch (err) {
      console.error("Registration failed:", err);
      setError("Registration failed. Try another login.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.keyboardContainer}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.container}>
          {/* SwiftOrder brand */}
          <View style={styles.brand}>
            <View style={styles.brandMark}>
              <Text style={styles.brandMarkText}>SO</Text>
            </View>

            <Text style={styles.brandName}>
              Swift
              <Text style={styles.brandAccent}>Order</Text>
            </Text>
          </View>

          {/* Registration card */}
          <View style={styles.card}>
            <View style={styles.eyebrowContainer}>
              <View style={styles.eyebrowDot} />
              <Text style={styles.eyebrow}>GET STARTED</Text>
            </View>

            <Text style={styles.title}>Register Admin</Text>

            {/* Login field */}
            <View style={styles.field}>
              <Text style={styles.label}>LOGIN</Text>

              <TextInput
                style={styles.input}
                value={loginValue}
                onChangeText={setLoginValue}
                placeholder="Enter login"
                placeholderTextColor={COLORS.stoneLight}
                autoCapitalize="none"
                autoCorrect={false}
                editable={!loading}
                returnKeyType="next"
              />
            </View>

            {/* Password field */}
            <View style={styles.field}>
              <Text style={styles.label}>PASSWORD</Text>

              <TextInput
                style={styles.input}
                value={password}
                onChangeText={setPassword}
                placeholder="Enter password"
                placeholderTextColor={COLORS.stoneLight}
                secureTextEntry
                editable={!loading}
                autoCapitalize="none"
                returnKeyType="done"
                onSubmitEditing={handleSubmit}
              />
            </View>

            {/* Error message */}
            {error !== "" && (
              <View style={styles.errorBox}>
                <Text style={styles.errorText}>{error}</Text>
              </View>
            )}

            {/* Register button */}
            <TouchableOpacity
              activeOpacity={0.8}
              style={[styles.submitButton, loading && styles.disabledButton]}
              onPress={handleSubmit}
              disabled={loading}
            >
              {loading ? (
                <View style={styles.loadingRow}>
                  <ActivityIndicator color={COLORS.paper} />
                  <Text style={styles.submitButtonText}>Registering...</Text>
                </View>
              ) : (
                <Text style={styles.submitButtonText}>Register Admin</Text>
              )}
            </TouchableOpacity>

            {/* Login navigation */}
            <View style={styles.loginBlock}>
              <Text style={styles.loginText}>Already have account?</Text>

              <TouchableOpacity
                onPress={() => router.replace("/auth/login")}
                disabled={loading}
                style={styles.loginLinkButton}
              >
                <Text style={styles.loginLink}>Login</Text>
              </TouchableOpacity>
            </View>
          </View>

          <Text style={styles.footer}>SWIFTORDER RESTAURANT MANAGEMENT</Text>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  keyboardContainer: {
    flex: 1,
    backgroundColor: COLORS.paper,
  },

  scrollContent: {
    flexGrow: 1,
    justifyContent: "center",
  },

  container: {
    flex: 1,
    justifyContent: "center",
    paddingHorizontal: 22,
    paddingVertical: 35,
  },

  brand: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 10,
    marginBottom: 22,
  },

  brandMark: {
    width: 36,
    height: 36,
    backgroundColor: COLORS.ink,
    borderRadius: 5,
    alignItems: "center",
    justifyContent: "center",
  },

  brandMarkText: {
    color: COLORS.paper,
    fontSize: 13,
    fontWeight: "900",
  },

  brandName: {
    color: COLORS.ink,
    fontSize: 28,
    fontWeight: "900",
    letterSpacing: 0.4,
  },

  brandAccent: {
    color: COLORS.chili,
  },

  card: {
    width: "100%",
    maxWidth: 420,
    alignSelf: "center",
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 10,
    paddingHorizontal: 24,
    paddingTop: 30,
    paddingBottom: 28,
    elevation: 5,
  },

  eyebrowContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },

  eyebrowDot: {
    width: 7,
    height: 7,
    borderRadius: 5,
    backgroundColor: COLORS.chili,
  },

  eyebrow: {
    color: COLORS.chili,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 2,
  },

  title: {
    color: COLORS.ink,
    fontSize: 31,
    fontWeight: "900",
    marginTop: 12,
    marginBottom: 26,
  },

  field: {
    marginBottom: 17,
  },

  label: {
    color: COLORS.stone,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
    marginBottom: 7,
  },

  input: {
    height: 49,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 7,
    paddingHorizontal: 13,
    backgroundColor: COLORS.paper,
    color: COLORS.ink,
    fontSize: 15,
  },

  errorBox: {
    backgroundColor: "#fdece6",
    borderWidth: 1,
    borderColor: COLORS.chili,
    borderRadius: 7,
    padding: 12,
    marginBottom: 16,
  },

  errorText: {
    color: COLORS.chiliDark,
    textAlign: "center",
    fontSize: 13,
    fontWeight: "600",
  },

  submitButton: {
    minHeight: 49,
    backgroundColor: COLORS.chili,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 3,
    elevation: 3,
  },

  disabledButton: {
    opacity: 0.6,
  },

  submitButtonText: {
    color: COLORS.paper,
    fontSize: 15,
    fontWeight: "800",
  },

  loadingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  loginBlock: {
    borderTopWidth: 1,
    borderStyle: "dashed",
    borderColor: COLORS.line,
    marginTop: 22,
    paddingTop: 18,
    alignItems: "center",
  },

  loginText: {
    color: COLORS.stone,
    fontSize: 13,
  },

  loginLinkButton: {
    paddingVertical: 9,
    paddingHorizontal: 15,
  },

  loginLink: {
    color: COLORS.chili,
    fontWeight: "800",
    fontSize: 14,
  },

  footer: {
    color: COLORS.stoneLight,
    fontSize: 9,
    letterSpacing: 1.5,
    textAlign: "center",
    marginTop: 25,
  },
});
