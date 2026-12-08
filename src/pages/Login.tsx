import {
  GoogleSignin,
  statusCodes,
} from "@react-native-google-signin/google-signin";
import { router } from "expo-router";
import { useCallback, useState } from "react";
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

import {
  googleLogin,
  login,
  requestRecoveryEmailOtp,
  resetRecoveredPassword,
  verifyRecoveryEmailOtp,
} from "../apis/api";

import { setToken } from "../auth";

// Web client ID: used by native Google Sign-In to obtain an ID token
// whose audience your Spring Boot backend can validate.
const GOOGLE_CLIENT_ID =
  "364319276279-j8qdq53tshcbhsbjkbmecbem7tfjacn2.apps.googleusercontent.com";

GoogleSignin.configure({
  webClientId: GOOGLE_CLIENT_ID,
  offlineAccess: false,
  scopes: ["openid", "profile", "email"],
});

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const COLORS = {
  ink: "#1c1a17",
  paper: "#fbf9f4",
  paperDim: "#f2ede1",
  white: "#fffdf8",
  chili: "#e4572e",
  chiliDark: "#c43f1a",
  herb: "#3f6b4f",
  herbDark: "#2d4f39",
  stone: "#6b6459",
  stoneLight: "#a49c8d",
  line: "#ddd4c2",
};

type Screen = "login" | "request" | "verify" | "reset" | "done";

export default function Login() {
  // Login state
  const [loginValue, setLoginValue] = useState("");
  const [password, setPassword] = useState("");
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [message, setMessage] = useState("");

  // Current screen
  const [screen, setScreen] = useState<Screen>("login");

  // Recovery state
  const [recoveryEmail, setRecoveryEmail] = useState("");
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [resetToken, setResetToken] = useState("");

  const [recoveryMessage, setRecoveryMessage] = useState("");
  const [recoveryError, setRecoveryError] = useState("");

  const [loading, setLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);

  const busy = loading || googleLoading;

  // Common API error message.
  const getErrorMessage = (error: any, fallback: string): string => {
    if (!error?.response) {
      return "Unable to connect to the server. Check your connection.";
    }

    const data = error.response.data;

    if (typeof data === "string" && data.length < 200) {
      return data;
    }

    return data?.message || data?.error || fallback;
  };

  // Normal login.
  const handleSubmit = async () => {
    if (busy) return;

    if (!loginValue.trim() || !password) {
      setMessage("Please enter your email/username and password.");
      return;
    }

    setMessage("");
    setLoading(true);

    try {
      const response = await login({
        login: loginValue.trim(),
        password,
      });

      const token = response?.token ?? response?.data?.token;

      if (!token) {
        setMessage("The server did not return an authentication token.");
        return;
      }

      await setToken(token);

      router.replace("/tabs" as any);
    } catch (error: any) {
      console.error("Login failed:", error);

      setMessage(getErrorMessage(error, "Invalid credentials."));
    } finally {
      setLoading(false);
    }
  };

  // Send Google ID token to your Spring Boot backend.
  const handleGoogleCredentialResponse = useCallback(
    async (idToken: string) => {
      if (!idToken) {
        setMessage("Google did not return an authentication token.");
        return;
      }

      setMessage("");
      setGoogleLoading(true);

      try {
        const result = await googleLogin(idToken);

        const token = result?.token ?? result?.data?.token;

        if (!token) {
          setMessage("The server did not return an authentication token.");
          return;
        }

        await setToken(token);

        router.replace("/tabs" as any);
      } catch (error: any) {
        console.error("Google login failed:", error);

        setMessage(getErrorMessage(error, "Google sign-in failed."));
      } finally {
        setGoogleLoading(false);
      }
    },
    [],
  );

  // Start native Google login.
  const handleGoogleLogin = async () => {
    if (busy) return;

    setMessage("");
    setGoogleLoading(true);

    try {
      // Check Google Play Services.
      await GoogleSignin.hasPlayServices({
        showPlayServicesUpdateDialog: true,
      });

      // Clear the remembered account so the account picker shows.
      await GoogleSignin.signOut();

      // Open native Google account selection.
      const response = await GoogleSignin.signIn();

      // User cancelled sign-in.
      if (response.type !== "success") {
        return;
      }

      const idToken = response.data.idToken;

      if (!idToken) {
        setMessage("Google did not return an ID token.");
        return;
      }

      // Authenticate with your existing Spring Boot backend.
      await handleGoogleCredentialResponse(idToken);
    } catch (error: any) {
      console.error("Google authentication error:", error);

      if (error?.code === statusCodes.SIGN_IN_CANCELLED) {
        return;
      }

      if (error?.code === statusCodes.IN_PROGRESS) {
        setMessage("Google sign-in is already in progress.");
        return;
      }

      if (error?.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
        setMessage("Google Play Services is unavailable or needs updating.");
        return;
      }

      setMessage(error?.message || "Unable to sign in with Google.");
    } finally {
      setGoogleLoading(false);
    }
  };

  // Open forgot password screen.
  const openForgotPassword = () => {
    if (busy) return;

    setRecoveryEmail(loginValue.includes("@") ? loginValue.trim() : "");

    setRecoveryMessage("");
    setRecoveryError("");
    setCode("");
    setResetToken("");
    setNewPassword("");
    setConfirmPassword("");

    setScreen("request");
    setMessage("");
  };

  // Request email OTP.
  const handleRequestCode = async () => {
    const email = recoveryEmail.trim().toLowerCase();

    if (!EMAIL_PATTERN.test(email)) {
      setRecoveryError("Enter a valid email address.");
      return;
    }

    setLoading(true);
    setRecoveryMessage("");
    setRecoveryError("");

    try {
      await requestRecoveryEmailOtp(email);

      setRecoveryEmail(email);
      setCode("");
      setScreen("verify");

      setRecoveryMessage(
        "If this email matches an account, a recovery code will be sent.",
      );
    } catch (error: any) {
      console.error("Recovery code request failed:", error);

      setRecoveryError(
        getErrorMessage(error, "Could not request a code. Please try again."),
      );
    } finally {
      setLoading(false);
    }
  };

  // Verify six-digit OTP.
  const handleVerifyCode = async () => {
    const otp = code.trim();

    if (!/^\d{6}$/.test(otp)) {
      setRecoveryError("Enter the six-digit code from your email.");
      return;
    }

    setLoading(true);
    setRecoveryMessage("");
    setRecoveryError("");

    try {
      const result = await verifyRecoveryEmailOtp(
        recoveryEmail.trim().toLowerCase(),
        otp,
      );

      if (!result?.resetToken) {
        setRecoveryError("Verification failed. Please request a new code.");
        return;
      }

      setResetToken(result.resetToken);
      setCode("");
      setScreen("reset");

      setRecoveryMessage("Email verified. You can now choose a new password.");
    } catch (error: any) {
      console.error("OTP verification failed:", error);

      setRecoveryError(
        getErrorMessage(
          error,
          "The code is invalid or expired. Request a new code.",
        ),
      );
    } finally {
      setLoading(false);
    }
  };

  // Resend OTP.
  const handleResendCode = async () => {
    if (busy) return;

    setLoading(true);
    setRecoveryMessage("");
    setRecoveryError("");

    try {
      await requestRecoveryEmailOtp(recoveryEmail.trim().toLowerCase());

      setCode("");

      setRecoveryMessage(
        "If this email matches an account, a new code will be sent.",
      );
    } catch (error: any) {
      console.error("Resending recovery code failed:", error);

      setRecoveryError(
        getErrorMessage(
          error,
          "Could not send another code. Please try again later.",
        ),
      );
    } finally {
      setLoading(false);
    }
  };

  // Reset password.
  const handleResetPassword = async () => {
    if (newPassword.length < 10 || newPassword.length > 72) {
      setRecoveryError("Password must be between 10 and 72 characters.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setRecoveryError("Passwords do not match.");
      return;
    }

    setLoading(true);
    setRecoveryMessage("");
    setRecoveryError("");

    try {
      await resetRecoveredPassword(resetToken, newPassword);

      setResetToken("");
      setNewPassword("");
      setConfirmPassword("");
      setCode("");

      setScreen("done");

      setRecoveryMessage("Your password has been reset successfully.");
    } catch (error: any) {
      console.error("Password reset failed:", error);

      setRecoveryError(
        getErrorMessage(
          error,
          "Could not reset the password. Please start again.",
        ),
      );
    } finally {
      setLoading(false);
    }
  };

  // Return to login.
  const returnToLogin = () => {
    setScreen("login");
    setPassword("");
    setMessage("");
    setRecoveryMessage("");
    setRecoveryError("");
    setCode("");
    setNewPassword("");
    setConfirmPassword("");
    setResetToken("");
  };

  // Navigate backwards through recovery.
  const goBackFromRecovery = () => {
    if (screen === "verify") {
      setScreen("request");
      setCode("");
    } else if (screen === "reset") {
      setScreen("request");
      setCode("");
      setResetToken("");
      setNewPassword("");
      setConfirmPassword("");
    } else {
      returnToLogin();
    }

    setRecoveryMessage("");
    setRecoveryError("");
  };

  // Reusable UI components.
  const renderBrand = () => (
    <View style={styles.brand}>
      <View style={styles.brandMark}>
        <Text style={styles.brandMarkText}>SO</Text>
      </View>

      <Text style={styles.brandName}>
        Swift<Text style={styles.brandAccent}>Order</Text>
      </Text>
    </View>
  );

  const renderEyebrow = (label: string) => (
    <View style={styles.eyebrowContainer}>
      <View style={styles.eyebrowDot} />
      <Text style={styles.eyebrow}>{label.toUpperCase()}</Text>
    </View>
  );

  const renderMessage = (text: string, success = false) => {
    if (!text) return null;

    return (
      <View
        style={[
          styles.messageBox,
          success ? styles.successBox : styles.errorBox,
        ]}
      >
        <Text
          style={[
            styles.messageText,
            success ? styles.successText : styles.errorText,
          ]}
        >
          {text}
        </Text>
      </View>
    );
  };

  const renderInput = (
    label: string,
    value: string,
    onChangeText: (value: string) => void,
    options: {
      placeholder?: string;
      secureTextEntry?: boolean;
      keyboardType?: any;
      maxLength?: number;
      autoCapitalize?: any;
      editable?: boolean;
    } = {},
  ) => (
    <View style={styles.field}>
      <Text style={styles.label}>{label.toUpperCase()}</Text>

      <TextInput
        style={styles.input}
        value={value}
        onChangeText={onChangeText}
        placeholder={options.placeholder || ""}
        placeholderTextColor={COLORS.stoneLight}
        secureTextEntry={options.secureTextEntry}
        keyboardType={options.keyboardType || "default"}
        maxLength={options.maxLength}
        autoCapitalize={options.autoCapitalize || "none"}
        autoCorrect={false}
        editable={options.editable ?? !busy}
      />
    </View>
  );

  const renderPrimaryButton = (
    label: string,
    onPress: () => void,
    disabled = false,
  ) => (
    <TouchableOpacity
      activeOpacity={0.8}
      style={[styles.primaryButton, disabled && styles.disabledButton]}
      onPress={onPress}
      disabled={disabled}
    >
      {disabled && loading ? (
        <View style={styles.buttonLoading}>
          <ActivityIndicator color={COLORS.paper} />
          <Text style={styles.primaryButtonText}>{label}</Text>
        </View>
      ) : (
        <Text style={styles.primaryButtonText}>{label}</Text>
      )}
    </TouchableOpacity>
  );

  const renderSecondaryButton = (
    label: string,
    onPress: () => void,
    disabled = false,
  ) => (
    <TouchableOpacity
      activeOpacity={0.75}
      style={[styles.secondaryButton, disabled && styles.disabledButton]}
      onPress={onPress}
      disabled={disabled}
    >
      <Text style={styles.secondaryButtonText}>{label}</Text>
    </TouchableOpacity>
  );

  const renderBackButton = (onPress: () => void) => (
    <TouchableOpacity style={styles.backButton} onPress={onPress}>
      <Text style={styles.backButtonText}>← BACK</Text>
    </TouchableOpacity>
  );

  // Main screen.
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
          {renderBrand()}

          <View style={styles.card}>
            {/* NORMAL LOGIN */}
            {screen === "login" && (
              <>
                {renderEyebrow("Welcome back")}

                <Text style={styles.title}>Log in to SwiftOrder</Text>

                <Text style={styles.description}>
                  Enter your credentials to continue.
                </Text>

                {renderInput("Email or username", loginValue, setLoginValue, {
                  placeholder: "Enter email or username",
                  autoCapitalize: "none",
                })}

                <View style={styles.field}>
                  <Text style={styles.label}>PASSWORD</Text>

                  <View style={styles.passwordContainer}>
                    <TextInput
                      style={styles.passwordInput}
                      value={password}
                      onChangeText={setPassword}
                      placeholder="Enter password"
                      placeholderTextColor={COLORS.stoneLight}
                      secureTextEntry={!passwordVisible}
                      autoCapitalize="none"
                      autoCorrect={false}
                      editable={!busy}
                      onSubmitEditing={handleSubmit}
                      returnKeyType="done"
                    />

                    <TouchableOpacity
                      onPress={() => setPasswordVisible((value) => !value)}
                      style={styles.passwordToggle}
                    >
                      <Text style={styles.passwordToggleText}>
                        {passwordVisible ? "HIDE" : "SHOW"}
                      </Text>
                    </TouchableOpacity>
                  </View>
                </View>

                <View style={styles.forgotRow}>
                  <TouchableOpacity
                    onPress={openForgotPassword}
                    disabled={busy}
                  >
                    <Text style={styles.linkText}>Forgot password?</Text>
                  </TouchableOpacity>
                </View>

                {renderPrimaryButton(
                  loading ? "Signing in..." : "Log in",
                  handleSubmit,
                  busy,
                )}

                {renderMessage(message)}

                <View style={styles.divider}>
                  <View style={styles.dividerLine} />
                  <Text style={styles.dividerText}>OR</Text>
                  <View style={styles.dividerLine} />
                </View>

                <TouchableOpacity
                  style={[styles.googleButton, busy && styles.disabledButton]}
                  onPress={handleGoogleLogin}
                  disabled={busy}
                >
                  <Text style={styles.googleButtonText}>
                    {googleLoading
                      ? "Signing in with Google..."
                      : "G Continue with Google"}
                  </Text>
                </TouchableOpacity>

                <View style={styles.bottomBlock}>
                  <Text style={styles.bottomText}>Don't have an account?</Text>

                  <TouchableOpacity
                    onPress={() => router.push("/auth/register")}
                  >
                    <Text style={styles.linkText}>Create an account</Text>
                  </TouchableOpacity>
                </View>
              </>
            )}

            {/* REQUEST RECOVERY CODE */}
            {screen === "request" && (
              <>
                {renderBackButton(returnToLogin)}

                {renderEyebrow("Account recovery")}

                <Text style={styles.title}>Forgot password?</Text>

                <Text style={styles.description}>
                  Enter the email address used to sign in to your SwiftOrder
                  account. We will send a verification code if the account
                  qualifies for recovery.
                </Text>

                {renderMessage(recoveryMessage, true)}
                {renderMessage(recoveryError)}

                {renderInput("Login email", recoveryEmail, setRecoveryEmail, {
                  placeholder: "Enter your email",
                  keyboardType: "email-address",
                })}

                {renderPrimaryButton(
                  loading ? "Sending..." : "Send verification code",
                  handleRequestCode,
                  loading,
                )}
              </>
            )}

            {/* VERIFY OTP */}
            {screen === "verify" && (
              <>
                {renderBackButton(goBackFromRecovery)}

                {renderEyebrow("Verify email")}

                <Text style={styles.title}>Enter your code</Text>

                <Text style={styles.description}>
                  Enter the six-digit code sent to {recoveryEmail}.
                </Text>

                {renderMessage(recoveryMessage, true)}
                {renderMessage(recoveryError)}

                {renderInput(
                  "Six-digit code",
                  code,
                  (value) => setCode(value.replace(/\D/g, "").slice(0, 6)),
                  {
                    placeholder: "000000",
                    keyboardType: "number-pad",
                    maxLength: 6,
                  },
                )}

                {renderPrimaryButton(
                  loading ? "Verifying..." : "Verify code",
                  handleVerifyCode,
                  loading,
                )}

                {renderSecondaryButton(
                  loading ? "Please wait..." : "Send a new code",
                  handleResendCode,
                  loading,
                )}
              </>
            )}

            {/* RESET PASSWORD */}
            {screen === "reset" && (
              <>
                {renderBackButton(goBackFromRecovery)}

                {renderEyebrow("Secure your account")}

                <Text style={styles.title}>Choose a new password</Text>

                <Text style={styles.description}>
                  Use a password between 10 and 72 characters.
                </Text>

                {renderMessage(recoveryMessage, true)}
                {renderMessage(recoveryError)}

                {renderInput("New password", newPassword, setNewPassword, {
                  placeholder: "Enter new password",
                  secureTextEntry: true,
                  maxLength: 72,
                })}

                {renderInput(
                  "Confirm new password",
                  confirmPassword,
                  setConfirmPassword,
                  {
                    placeholder: "Confirm new password",
                    secureTextEntry: true,
                    maxLength: 72,
                  },
                )}

                {renderPrimaryButton(
                  loading ? "Updating..." : "Reset password",
                  handleResetPassword,
                  loading,
                )}
              </>
            )}

            {/* SUCCESS */}
            {screen === "done" && (
              <>
                {renderEyebrow("Completed")}

                <Text style={styles.title}>Password updated</Text>

                <Text style={styles.description}>
                  You can now sign in with your new password.
                </Text>

                {renderMessage(
                  recoveryMessage ||
                    "Your password has been reset successfully.",
                  true,
                )}

                {renderPrimaryButton("Return to login", returnToLogin)}
              </>
            )}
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
    paddingHorizontal: 20,
    paddingVertical: 30,
  },

  brand: {
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
    gap: 10,
    marginBottom: 22,
  },

  brandMark: {
    width: 36,
    height: 36,
    borderRadius: 5,
    backgroundColor: COLORS.ink,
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
    paddingHorizontal: 23,
    paddingTop: 29,
    paddingBottom: 26,
    elevation: 5,
  },

  eyebrowContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginBottom: 10,
  },

  eyebrowDot: {
    width: 7,
    height: 7,
    borderRadius: 5,
    backgroundColor: COLORS.chili,
  },

  eyebrow: {
    color: COLORS.chili,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 2,
  },

  title: {
    color: COLORS.ink,
    fontSize: 29,
    fontWeight: "900",
    marginBottom: 10,
  },

  description: {
    color: COLORS.stone,
    fontSize: 13,
    lineHeight: 21,
    marginBottom: 22,
  },

  field: {
    marginBottom: 16,
  },

  label: {
    color: COLORS.stone,
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 1,
    marginBottom: 7,
  },

  input: {
    height: 48,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 6,
    paddingHorizontal: 13,
    backgroundColor: COLORS.paper,
    color: COLORS.ink,
    fontSize: 14,
  },

  passwordContainer: {
    height: 48,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 6,
    backgroundColor: COLORS.paper,
  },

  passwordInput: {
    flex: 1,
    height: "100%",
    paddingHorizontal: 13,
    color: COLORS.ink,
    fontSize: 14,
  },

  passwordToggle: {
    paddingHorizontal: 12,
    paddingVertical: 10,
  },

  passwordToggleText: {
    color: COLORS.chili,
    fontSize: 10,
    fontWeight: "900",
  },

  forgotRow: {
    alignItems: "flex-end",
    marginBottom: 17,
    marginTop: -5,
  },

  linkText: {
    color: COLORS.chili,
    fontSize: 13,
    fontWeight: "800",
    marginTop: 7,
  },

  primaryButton: {
    minHeight: 49,
    backgroundColor: COLORS.chili,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    marginTop: 4,
    elevation: 3,
  },

  disabledButton: {
    opacity: 0.6,
  },

  primaryButtonText: {
    color: COLORS.paper,
    fontSize: 14,
    fontWeight: "800",
  },

  buttonLoading: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },

  secondaryButton: {
    minHeight: 46,
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: COLORS.line,
    borderRadius: 6,
    alignItems: "center",
    justifyContent: "center",
    marginTop: 12,
  },

  secondaryButtonText: {
    color: COLORS.herb,
    fontSize: 13,
    fontWeight: "800",
  },

  messageBox: {
    padding: 12,
    borderRadius: 6,
    marginTop: 12,
    marginBottom: 12,
  },

  messageText: {
    fontSize: 12,
    lineHeight: 19,
  },

  errorBox: {
    backgroundColor: "#fdece6",
    borderWidth: 1,
    borderColor: COLORS.chili,
  },

  errorText: {
    color: COLORS.chiliDark,
  },

  successBox: {
    backgroundColor: "#eaf3ee",
    borderWidth: 1,
    borderColor: "#bfe0cd",
  },

  successText: {
    color: COLORS.herbDark,
  },

  divider: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    marginVertical: 22,
  },

  dividerLine: {
    flex: 1,
    height: 1,
    backgroundColor: COLORS.line,
  },

  dividerText: {
    color: COLORS.stoneLight,
    fontSize: 10,
    fontWeight: "700",
    letterSpacing: 2,
  },

  googleButton: {
    minHeight: 47,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 6,
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: COLORS.white,
  },

  googleButtonText: {
    color: COLORS.ink,
    fontSize: 14,
    fontWeight: "700",
  },

  bottomBlock: {
    alignItems: "center",
    borderTopWidth: 1,
    borderStyle: "dashed",
    borderColor: COLORS.line,
    marginTop: 20,
    paddingTop: 17,
  },

  bottomText: {
    color: COLORS.stone,
    fontSize: 13,
  },

  backButton: {
    alignSelf: "flex-start",
    marginBottom: 20,
    paddingVertical: 5,
  },

  backButtonText: {
    color: COLORS.stone,
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 1,
  },

  footer: {
    textAlign: "center",
    color: COLORS.stoneLight,
    fontSize: 9,
    letterSpacing: 1.5,
    marginTop: 25,
  },
});

// import {
//   GoogleSignin,
//   statusCodes,
// } from "@react-native-google-signin/google-signin";
// import { router } from "expo-router";
// import { useCallback, useState } from "react";
// import {
//   ActivityIndicator,
//   KeyboardAvoidingView,
//   Platform,
//   ScrollView,
//   StyleSheet,
//   Text,
//   TextInput,
//   TouchableOpacity,
//   View,
// } from "react-native";

// import {
//   googleLogin,
//   login,
//   requestRecoveryEmailOtp,
//   resetRecoveredPassword,
//   verifyRecoveryEmailOtp,
// } from "../apis/api";

// import { setToken } from "../auth";

// // Web client ID: used by native Google Sign-In to obtain an ID token
// // whose audience your Spring Boot backend can validate.
// const GOOGLE_CLIENT_ID =
//   "364319276279-j8qdq53tshcbhsbjkbmecbem7tfjacn2.apps.googleusercontent.com";

// GoogleSignin.configure({
//   webClientId: GOOGLE_CLIENT_ID,
//   offlineAccess: false,
//   scopes: ["openid", "profile", "email"],
// });

// const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// const COLORS = {
//   ink: "#1c1a17",
//   paper: "#fbf9f4",
//   paperDim: "#f2ede1",
//   white: "#fffdf8",
//   chili: "#e4572e",
//   chiliDark: "#c43f1a",
//   herb: "#3f6b4f",
//   herbDark: "#2d4f39",
//   stone: "#6b6459",
//   stoneLight: "#a49c8d",
//   line: "#ddd4c2",
// };

// type Screen = "login" | "request" | "verify" | "reset" | "done";

// export default function Login() {
//   // Login state
//   const [loginValue, setLoginValue] = useState("");
//   const [password, setPassword] = useState("");
//   const [passwordVisible, setPasswordVisible] = useState(false);
//   const [message, setMessage] = useState("");

//   // Current screen
//   const [screen, setScreen] = useState<Screen>("login");

//   // Recovery state
//   const [recoveryEmail, setRecoveryEmail] = useState("");
//   const [code, setCode] = useState("");
//   const [newPassword, setNewPassword] = useState("");
//   const [confirmPassword, setConfirmPassword] = useState("");
//   const [resetToken, setResetToken] = useState("");

//   const [recoveryMessage, setRecoveryMessage] = useState("");
//   const [recoveryError, setRecoveryError] = useState("");

//   const [loading, setLoading] = useState(false);
//   const [googleLoading, setGoogleLoading] = useState(false);

//   const busy = loading || googleLoading;

//   // Common API error message.
//   const getErrorMessage = (error: any, fallback: string): string => {
//     if (!error?.response) {
//       return "Unable to connect to the server. Check your connection.";
//     }

//     const data = error.response.data;

//     if (typeof data === "string" && data.length < 200) {
//       return data;
//     }

//     return data?.message || data?.error || fallback;
//   };

//   // Normal login.
//   const handleSubmit = async () => {
//     if (busy) return;

//     if (!loginValue.trim() || !password) {
//       setMessage("Please enter your email/username and password.");
//       return;
//     }

//     setMessage("");
//     setLoading(true);

//     try {
//       const response = await login({
//         login: loginValue.trim(),
//         password,
//       });

//       const token = response?.token ?? response?.data?.token;

//       if (!token) {
//         setMessage("The server did not return an authentication token.");
//         return;
//       }

//       await setToken(token);

//       router.replace("/tabs" as any);
//     } catch (error: any) {
//       console.error("Login failed:", error);

//       setMessage(getErrorMessage(error, "Invalid credentials."));
//     } finally {
//       setLoading(false);
//     }
//   };

//   // Send Google ID token to your Spring Boot backend.
//   const handleGoogleCredentialResponse = useCallback(
//     async (idToken: string) => {
//       if (!idToken) {
//         setMessage("Google did not return an authentication token.");
//         return;
//       }

//       setMessage("");
//       setGoogleLoading(true);

//       try {
//         const result = await googleLogin(idToken);

//         const token = result?.token ?? result?.data?.token;

//         if (!token) {
//           setMessage("The server did not return an authentication token.");
//           return;
//         }

//         await setToken(token);

//         router.replace("/tabs" as any);
//       } catch (error: any) {
//         console.error("Google login failed:", error);

//         setMessage(getErrorMessage(error, "Google sign-in failed."));
//       } finally {
//         setGoogleLoading(false);
//       }
//     },
//     [],
//   );

//   // Start native Google login.
//   const handleGoogleLogin = async () => {
//     if (busy) return;

//     setMessage("");
//     setGoogleLoading(true);

//     try {
//       // Check Google Play Services.
//       await GoogleSignin.hasPlayServices({
//         showPlayServicesUpdateDialog: true,
//       });

//       // Open native Google account selection.
//       const response = await GoogleSignin.signIn();

//       // User cancelled sign-in.
//       if (response.type !== "success") {
//         return;
//       }

//       const idToken = response.data.idToken;

//       if (!idToken) {
//         setMessage("Google did not return an ID token.");
//         return;
//       }

//       // Authenticate with your existing Spring Boot backend.
//       await handleGoogleCredentialResponse(idToken);
//     } catch (error: any) {
//       console.error("Google authentication error:", error);

//       if (error?.code === statusCodes.SIGN_IN_CANCELLED) {
//         return;
//       }

//       if (error?.code === statusCodes.IN_PROGRESS) {
//         setMessage("Google sign-in is already in progress.");
//         return;
//       }

//       if (error?.code === statusCodes.PLAY_SERVICES_NOT_AVAILABLE) {
//         setMessage("Google Play Services is unavailable or needs updating.");
//         return;
//       }

//       setMessage(error?.message || "Unable to sign in with Google.");
//     } finally {
//       setGoogleLoading(false);
//     }
//   };

//   // Open forgot password screen.
//   const openForgotPassword = () => {
//     if (busy) return;

//     setRecoveryEmail(loginValue.includes("@") ? loginValue.trim() : "");

//     setRecoveryMessage("");
//     setRecoveryError("");
//     setCode("");
//     setResetToken("");
//     setNewPassword("");
//     setConfirmPassword("");

//     setScreen("request");
//     setMessage("");
//   };

//   // Request email OTP.
//   const handleRequestCode = async () => {
//     const email = recoveryEmail.trim().toLowerCase();

//     if (!EMAIL_PATTERN.test(email)) {
//       setRecoveryError("Enter a valid email address.");
//       return;
//     }

//     setLoading(true);
//     setRecoveryMessage("");
//     setRecoveryError("");

//     try {
//       await requestRecoveryEmailOtp(email);

//       setRecoveryEmail(email);
//       setCode("");
//       setScreen("verify");

//       setRecoveryMessage(
//         "If this email matches an account, a recovery code will be sent.",
//       );
//     } catch (error: any) {
//       console.error("Recovery code request failed:", error);

//       setRecoveryError(
//         getErrorMessage(error, "Could not request a code. Please try again."),
//       );
//     } finally {
//       setLoading(false);
//     }
//   };

//   // Verify six-digit OTP.
//   const handleVerifyCode = async () => {
//     const otp = code.trim();

//     if (!/^\d{6}$/.test(otp)) {
//       setRecoveryError("Enter the six-digit code from your email.");
//       return;
//     }

//     setLoading(true);
//     setRecoveryMessage("");
//     setRecoveryError("");

//     try {
//       const result = await verifyRecoveryEmailOtp(
//         recoveryEmail.trim().toLowerCase(),
//         otp,
//       );

//       if (!result?.resetToken) {
//         setRecoveryError("Verification failed. Please request a new code.");
//         return;
//       }

//       setResetToken(result.resetToken);
//       setCode("");
//       setScreen("reset");

//       setRecoveryMessage("Email verified. You can now choose a new password.");
//     } catch (error: any) {
//       console.error("OTP verification failed:", error);

//       setRecoveryError(
//         getErrorMessage(
//           error,
//           "The code is invalid or expired. Request a new code.",
//         ),
//       );
//     } finally {
//       setLoading(false);
//     }
//   };

//   // Resend OTP.
//   const handleResendCode = async () => {
//     if (busy) return;

//     setLoading(true);
//     setRecoveryMessage("");
//     setRecoveryError("");

//     try {
//       await requestRecoveryEmailOtp(recoveryEmail.trim().toLowerCase());

//       setCode("");

//       setRecoveryMessage(
//         "If this email matches an account, a new code will be sent.",
//       );
//     } catch (error: any) {
//       console.error("Resending recovery code failed:", error);

//       setRecoveryError(
//         getErrorMessage(
//           error,
//           "Could not send another code. Please try again later.",
//         ),
//       );
//     } finally {
//       setLoading(false);
//     }
//   };

//   // Reset password.
//   const handleResetPassword = async () => {
//     if (newPassword.length < 10 || newPassword.length > 72) {
//       setRecoveryError("Password must be between 10 and 72 characters.");
//       return;
//     }

//     if (newPassword !== confirmPassword) {
//       setRecoveryError("Passwords do not match.");
//       return;
//     }

//     setLoading(true);
//     setRecoveryMessage("");
//     setRecoveryError("");

//     try {
//       await resetRecoveredPassword(resetToken, newPassword);

//       setResetToken("");
//       setNewPassword("");
//       setConfirmPassword("");
//       setCode("");

//       setScreen("done");

//       setRecoveryMessage("Your password has been reset successfully.");
//     } catch (error: any) {
//       console.error("Password reset failed:", error);

//       setRecoveryError(
//         getErrorMessage(
//           error,
//           "Could not reset the password. Please start again.",
//         ),
//       );
//     } finally {
//       setLoading(false);
//     }
//   };

//   // Return to login.
//   const returnToLogin = () => {
//     setScreen("login");
//     setPassword("");
//     setMessage("");
//     setRecoveryMessage("");
//     setRecoveryError("");
//     setCode("");
//     setNewPassword("");
//     setConfirmPassword("");
//     setResetToken("");
//   };

//   // Navigate backwards through recovery.
//   const goBackFromRecovery = () => {
//     if (screen === "verify") {
//       setScreen("request");
//       setCode("");
//     } else if (screen === "reset") {
//       setScreen("request");
//       setCode("");
//       setResetToken("");
//       setNewPassword("");
//       setConfirmPassword("");
//     } else {
//       returnToLogin();
//     }

//     setRecoveryMessage("");
//     setRecoveryError("");
//   };

//   // Reusable UI components.
//   const renderBrand = () => (
//     <View style={styles.brand}>
//       <View style={styles.brandMark}>
//         <Text style={styles.brandMarkText}>SO</Text>
//       </View>

//       <Text style={styles.brandName}>
//         Swift<Text style={styles.brandAccent}>Order</Text>
//       </Text>
//     </View>
//   );

//   const renderEyebrow = (label: string) => (
//     <View style={styles.eyebrowContainer}>
//       <View style={styles.eyebrowDot} />
//       <Text style={styles.eyebrow}>{label.toUpperCase()}</Text>
//     </View>
//   );

//   const renderMessage = (text: string, success = false) => {
//     if (!text) return null;

//     return (
//       <View
//         style={[
//           styles.messageBox,
//           success ? styles.successBox : styles.errorBox,
//         ]}
//       >
//         <Text
//           style={[
//             styles.messageText,
//             success ? styles.successText : styles.errorText,
//           ]}
//         >
//           {text}
//         </Text>
//       </View>
//     );
//   };

//   const renderInput = (
//     label: string,
//     value: string,
//     onChangeText: (value: string) => void,
//     options: {
//       placeholder?: string;
//       secureTextEntry?: boolean;
//       keyboardType?: any;
//       maxLength?: number;
//       autoCapitalize?: any;
//       editable?: boolean;
//     } = {},
//   ) => (
//     <View style={styles.field}>
//       <Text style={styles.label}>{label.toUpperCase()}</Text>

//       <TextInput
//         style={styles.input}
//         value={value}
//         onChangeText={onChangeText}
//         placeholder={options.placeholder || ""}
//         placeholderTextColor={COLORS.stoneLight}
//         secureTextEntry={options.secureTextEntry}
//         keyboardType={options.keyboardType || "default"}
//         maxLength={options.maxLength}
//         autoCapitalize={options.autoCapitalize || "none"}
//         autoCorrect={false}
//         editable={options.editable ?? !busy}
//       />
//     </View>
//   );

//   const renderPrimaryButton = (
//     label: string,
//     onPress: () => void,
//     disabled = false,
//   ) => (
//     <TouchableOpacity
//       activeOpacity={0.8}
//       style={[styles.primaryButton, disabled && styles.disabledButton]}
//       onPress={onPress}
//       disabled={disabled}
//     >
//       {disabled && loading ? (
//         <View style={styles.buttonLoading}>
//           <ActivityIndicator color={COLORS.paper} />
//           <Text style={styles.primaryButtonText}>{label}</Text>
//         </View>
//       ) : (
//         <Text style={styles.primaryButtonText}>{label}</Text>
//       )}
//     </TouchableOpacity>
//   );

//   const renderSecondaryButton = (
//     label: string,
//     onPress: () => void,
//     disabled = false,
//   ) => (
//     <TouchableOpacity
//       activeOpacity={0.75}
//       style={[styles.secondaryButton, disabled && styles.disabledButton]}
//       onPress={onPress}
//       disabled={disabled}
//     >
//       <Text style={styles.secondaryButtonText}>{label}</Text>
//     </TouchableOpacity>
//   );

//   const renderBackButton = (onPress: () => void) => (
//     <TouchableOpacity style={styles.backButton} onPress={onPress}>
//       <Text style={styles.backButtonText}>← BACK</Text>
//     </TouchableOpacity>
//   );

//   // Main screen.
//   return (
//     <KeyboardAvoidingView
//       style={styles.keyboardContainer}
//       behavior={Platform.OS === "ios" ? "padding" : undefined}
//     >
//       <ScrollView
//         contentContainerStyle={styles.scrollContent}
//         keyboardShouldPersistTaps="handled"
//         showsVerticalScrollIndicator={false}
//       >
//         <View style={styles.container}>
//           {renderBrand()}

//           <View style={styles.card}>
//             {/* NORMAL LOGIN */}
//             {screen === "login" && (
//               <>
//                 {renderEyebrow("Welcome back")}

//                 <Text style={styles.title}>Log in to SwiftOrder</Text>

//                 <Text style={styles.description}>
//                   Enter your credentials to continue.
//                 </Text>

//                 {renderInput("Email or username", loginValue, setLoginValue, {
//                   placeholder: "Enter email or username",
//                   autoCapitalize: "none",
//                 })}

//                 <View style={styles.field}>
//                   <Text style={styles.label}>PASSWORD</Text>

//                   <View style={styles.passwordContainer}>
//                     <TextInput
//                       style={styles.passwordInput}
//                       value={password}
//                       onChangeText={setPassword}
//                       placeholder="Enter password"
//                       placeholderTextColor={COLORS.stoneLight}
//                       secureTextEntry={!passwordVisible}
//                       autoCapitalize="none"
//                       autoCorrect={false}
//                       editable={!busy}
//                       onSubmitEditing={handleSubmit}
//                       returnKeyType="done"
//                     />

//                     <TouchableOpacity
//                       onPress={() => setPasswordVisible((value) => !value)}
//                       style={styles.passwordToggle}
//                     >
//                       <Text style={styles.passwordToggleText}>
//                         {passwordVisible ? "HIDE" : "SHOW"}
//                       </Text>
//                     </TouchableOpacity>
//                   </View>
//                 </View>

//                 <View style={styles.forgotRow}>
//                   <TouchableOpacity
//                     onPress={openForgotPassword}
//                     disabled={busy}
//                   >
//                     <Text style={styles.linkText}>Forgot password?</Text>
//                   </TouchableOpacity>
//                 </View>

//                 {renderPrimaryButton(
//                   loading ? "Signing in..." : "Log in",
//                   handleSubmit,
//                   busy,
//                 )}

//                 {renderMessage(message)}

//                 <View style={styles.divider}>
//                   <View style={styles.dividerLine} />
//                   <Text style={styles.dividerText}>OR</Text>
//                   <View style={styles.dividerLine} />
//                 </View>

//                 <TouchableOpacity
//                   style={[styles.googleButton, busy && styles.disabledButton]}
//                   onPress={handleGoogleLogin}
//                   disabled={busy}
//                 >
//                   <Text style={styles.googleButtonText}>
//                     {googleLoading
//                       ? "Signing in with Google..."
//                       : "G Continue with Google"}
//                   </Text>
//                 </TouchableOpacity>

//                 <View style={styles.bottomBlock}>
//                   <Text style={styles.bottomText}>Don't have an account?</Text>

//                   <TouchableOpacity
//                     onPress={() => router.push("/auth/register")}
//                   >
//                     <Text style={styles.linkText}>Create an account</Text>
//                   </TouchableOpacity>
//                 </View>
//               </>
//             )}

//             {/* REQUEST RECOVERY CODE */}
//             {screen === "request" && (
//               <>
//                 {renderBackButton(returnToLogin)}

//                 {renderEyebrow("Account recovery")}

//                 <Text style={styles.title}>Forgot password?</Text>

//                 <Text style={styles.description}>
//                   Enter the email address used to sign in to your SwiftOrder
//                   account. We will send a verification code if the account
//                   qualifies for recovery.
//                 </Text>

//                 {renderMessage(recoveryMessage, true)}
//                 {renderMessage(recoveryError)}

//                 {renderInput("Login email", recoveryEmail, setRecoveryEmail, {
//                   placeholder: "Enter your email",
//                   keyboardType: "email-address",
//                 })}

//                 {renderPrimaryButton(
//                   loading ? "Sending..." : "Send verification code",
//                   handleRequestCode,
//                   loading,
//                 )}
//               </>
//             )}

//             {/* VERIFY OTP */}
//             {screen === "verify" && (
//               <>
//                 {renderBackButton(goBackFromRecovery)}

//                 {renderEyebrow("Verify email")}

//                 <Text style={styles.title}>Enter your code</Text>

//                 <Text style={styles.description}>
//                   Enter the six-digit code sent to {recoveryEmail}.
//                 </Text>

//                 {renderMessage(recoveryMessage, true)}
//                 {renderMessage(recoveryError)}

//                 {renderInput(
//                   "Six-digit code",
//                   code,
//                   (value) => setCode(value.replace(/\D/g, "").slice(0, 6)),
//                   {
//                     placeholder: "000000",
//                     keyboardType: "number-pad",
//                     maxLength: 6,
//                   },
//                 )}

//                 {renderPrimaryButton(
//                   loading ? "Verifying..." : "Verify code",
//                   handleVerifyCode,
//                   loading,
//                 )}

//                 {renderSecondaryButton(
//                   loading ? "Please wait..." : "Send a new code",
//                   handleResendCode,
//                   loading,
//                 )}
//               </>
//             )}

//             {/* RESET PASSWORD */}
//             {screen === "reset" && (
//               <>
//                 {renderBackButton(goBackFromRecovery)}

//                 {renderEyebrow("Secure your account")}

//                 <Text style={styles.title}>Choose a new password</Text>

//                 <Text style={styles.description}>
//                   Use a password between 10 and 72 characters.
//                 </Text>

//                 {renderMessage(recoveryMessage, true)}
//                 {renderMessage(recoveryError)}

//                 {renderInput("New password", newPassword, setNewPassword, {
//                   placeholder: "Enter new password",
//                   secureTextEntry: true,
//                   maxLength: 72,
//                 })}

//                 {renderInput(
//                   "Confirm new password",
//                   confirmPassword,
//                   setConfirmPassword,
//                   {
//                     placeholder: "Confirm new password",
//                     secureTextEntry: true,
//                     maxLength: 72,
//                   },
//                 )}

//                 {renderPrimaryButton(
//                   loading ? "Updating..." : "Reset password",
//                   handleResetPassword,
//                   loading,
//                 )}
//               </>
//             )}

//             {/* SUCCESS */}
//             {screen === "done" && (
//               <>
//                 {renderEyebrow("Completed")}

//                 <Text style={styles.title}>Password updated</Text>

//                 <Text style={styles.description}>
//                   You can now sign in with your new password.
//                 </Text>

//                 {renderMessage(
//                   recoveryMessage ||
//                     "Your password has been reset successfully.",
//                   true,
//                 )}

//                 {renderPrimaryButton("Return to login", returnToLogin)}
//               </>
//             )}
//           </View>

//           <Text style={styles.footer}>SWIFTORDER RESTAURANT MANAGEMENT</Text>
//         </View>
//       </ScrollView>
//     </KeyboardAvoidingView>
//   );
// }

// const styles = StyleSheet.create({
//   keyboardContainer: {
//     flex: 1,
//     backgroundColor: COLORS.paper,
//   },

//   scrollContent: {
//     flexGrow: 1,
//     justifyContent: "center",
//   },

//   container: {
//     flex: 1,
//     justifyContent: "center",
//     paddingHorizontal: 20,
//     paddingVertical: 30,
//   },

//   brand: {
//     flexDirection: "row",
//     justifyContent: "center",
//     alignItems: "center",
//     gap: 10,
//     marginBottom: 22,
//   },

//   brandMark: {
//     width: 36,
//     height: 36,
//     borderRadius: 5,
//     backgroundColor: COLORS.ink,
//     alignItems: "center",
//     justifyContent: "center",
//   },

//   brandMarkText: {
//     color: COLORS.paper,
//     fontSize: 13,
//     fontWeight: "900",
//   },

//   brandName: {
//     color: COLORS.ink,
//     fontSize: 28,
//     fontWeight: "900",
//   },

//   brandAccent: {
//     color: COLORS.chili,
//   },

//   card: {
//     width: "100%",
//     maxWidth: 420,
//     alignSelf: "center",
//     backgroundColor: COLORS.white,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     borderRadius: 10,
//     paddingHorizontal: 23,
//     paddingTop: 29,
//     paddingBottom: 26,
//     elevation: 5,
//   },

//   eyebrowContainer: {
//     flexDirection: "row",
//     alignItems: "center",
//     gap: 8,
//     marginBottom: 10,
//   },

//   eyebrowDot: {
//     width: 7,
//     height: 7,
//     borderRadius: 5,
//     backgroundColor: COLORS.chili,
//   },

//   eyebrow: {
//     color: COLORS.chili,
//     fontSize: 10,
//     fontWeight: "800",
//     letterSpacing: 2,
//   },

//   title: {
//     color: COLORS.ink,
//     fontSize: 29,
//     fontWeight: "900",
//     marginBottom: 10,
//   },

//   description: {
//     color: COLORS.stone,
//     fontSize: 13,
//     lineHeight: 21,
//     marginBottom: 22,
//   },

//   field: {
//     marginBottom: 16,
//   },

//   label: {
//     color: COLORS.stone,
//     fontSize: 11,
//     fontWeight: "800",
//     letterSpacing: 1,
//     marginBottom: 7,
//   },

//   input: {
//     height: 48,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     borderRadius: 6,
//     paddingHorizontal: 13,
//     backgroundColor: COLORS.paper,
//     color: COLORS.ink,
//     fontSize: 14,
//   },

//   passwordContainer: {
//     height: 48,
//     flexDirection: "row",
//     alignItems: "center",
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     borderRadius: 6,
//     backgroundColor: COLORS.paper,
//   },

//   passwordInput: {
//     flex: 1,
//     height: "100%",
//     paddingHorizontal: 13,
//     color: COLORS.ink,
//     fontSize: 14,
//   },

//   passwordToggle: {
//     paddingHorizontal: 12,
//     paddingVertical: 10,
//   },

//   passwordToggleText: {
//     color: COLORS.chili,
//     fontSize: 10,
//     fontWeight: "900",
//   },

//   forgotRow: {
//     alignItems: "flex-end",
//     marginBottom: 17,
//     marginTop: -5,
//   },

//   linkText: {
//     color: COLORS.chili,
//     fontSize: 13,
//     fontWeight: "800",
//     marginTop: 7,
//   },

//   primaryButton: {
//     minHeight: 49,
//     backgroundColor: COLORS.chili,
//     borderRadius: 6,
//     alignItems: "center",
//     justifyContent: "center",
//     paddingHorizontal: 12,
//     marginTop: 4,
//     elevation: 3,
//   },

//   disabledButton: {
//     opacity: 0.6,
//   },

//   primaryButtonText: {
//     color: COLORS.paper,
//     fontSize: 14,
//     fontWeight: "800",
//   },

//   buttonLoading: {
//     flexDirection: "row",
//     alignItems: "center",
//     gap: 10,
//   },

//   secondaryButton: {
//     minHeight: 46,
//     borderWidth: 1,
//     borderStyle: "dashed",
//     borderColor: COLORS.line,
//     borderRadius: 6,
//     alignItems: "center",
//     justifyContent: "center",
//     marginTop: 12,
//   },

//   secondaryButtonText: {
//     color: COLORS.herb,
//     fontSize: 13,
//     fontWeight: "800",
//   },

//   messageBox: {
//     padding: 12,
//     borderRadius: 6,
//     marginTop: 12,
//     marginBottom: 12,
//   },

//   messageText: {
//     fontSize: 12,
//     lineHeight: 19,
//   },

//   errorBox: {
//     backgroundColor: "#fdece6",
//     borderWidth: 1,
//     borderColor: COLORS.chili,
//   },

//   errorText: {
//     color: COLORS.chiliDark,
//   },

//   successBox: {
//     backgroundColor: "#eaf3ee",
//     borderWidth: 1,
//     borderColor: "#bfe0cd",
//   },

//   successText: {
//     color: COLORS.herbDark,
//   },

//   divider: {
//     flexDirection: "row",
//     alignItems: "center",
//     gap: 12,
//     marginVertical: 22,
//   },

//   dividerLine: {
//     flex: 1,
//     height: 1,
//     backgroundColor: COLORS.line,
//   },

//   dividerText: {
//     color: COLORS.stoneLight,
//     fontSize: 10,
//     fontWeight: "700",
//     letterSpacing: 2,
//   },

//   googleButton: {
//     minHeight: 47,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     borderRadius: 6,
//     justifyContent: "center",
//     alignItems: "center",
//     backgroundColor: COLORS.white,
//   },

//   googleButtonText: {
//     color: COLORS.ink,
//     fontSize: 14,
//     fontWeight: "700",
//   },

//   bottomBlock: {
//     alignItems: "center",
//     borderTopWidth: 1,
//     borderStyle: "dashed",
//     borderColor: COLORS.line,
//     marginTop: 20,
//     paddingTop: 17,
//   },

//   bottomText: {
//     color: COLORS.stone,
//     fontSize: 13,
//   },

//   backButton: {
//     alignSelf: "flex-start",
//     marginBottom: 20,
//     paddingVertical: 5,
//   },

//   backButtonText: {
//     color: COLORS.stone,
//     fontSize: 11,
//     fontWeight: "900",
//     letterSpacing: 1,
//   },

//   footer: {
//     textAlign: "center",
//     color: COLORS.stoneLight,
//     fontSize: 9,
//     letterSpacing: 1.5,
//     marginTop: 25,
//   },
// });
