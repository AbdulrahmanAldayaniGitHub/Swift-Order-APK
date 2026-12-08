import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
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
  deleteAdminUser,
  getAdminUserLimits,
  getAdminUsers,
  registerChef,
  registerUser,
  updateUserPassword,
} from "../apis/api";

type Role = "USER" | "CHEF";
type MessageType = "success" | "error" | "";

interface AdminUser {
  id: string | number;
  login: string;
  role: Role | string;
}

interface UserLimits {
  plan?: string;
  userCount?: number;
  userLimit?: number;
  chefCount?: number;
  chefLimit?: number;
}

const COLORS = {
  ink: "#1c1a17",
  paper: "#fffdf8",
  background: "#f2ede1",
  chili: "#e4572e",
  chiliDark: "#c43f1a",
  herb: "#3f6b4f",
  herbDark: "#2d4f39",
  stone: "#6b6459",
  muted: "#a49c8d",
  line: "#ddd4c2",
  successBg: "#eaf3ee",
  errorBg: "#fdece6",
};

const getErrorMessage = (err: any, fallback: string): string => {
  if (typeof err?.response?.data?.message === "string") {
    return err.response.data.message;
  }

  if (typeof err?.response?.data === "string") {
    return err.response.data;
  }

  if (err?.message) {
    return err.message;
  }

  return fallback;
};

export default function RegisterUser() {
  const [loginValue, setLoginValue] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("USER");

  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<MessageType>("");

  const [users, setUsers] = useState<AdminUser[]>([]);

  const [editingUserId, setEditingUserId] = useState<string | number | null>(
    null,
  );
  const [newPassword, setNewPassword] = useState("");

  const [limits, setLimits] = useState<UserLimits | null>(null);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [passwordSaving, setPasswordSaving] = useState(false);

  const showMessage = (text: string, type: MessageType) => {
    setMessage(text);
    setMessageType(type);
  };

  const loadUsers = useCallback(async () => {
    setLoading(true);

    try {
      const results = await Promise.allSettled([
        getAdminUsers(),
        getAdminUserLimits(),
      ]);

      const usersResult = results[0];
      const limitsResult = results[1];

      if (usersResult.status === "fulfilled") {
        const response = usersResult.value;
        const data = Array.isArray(response)
          ? response
          : Array.isArray((response as any)?.data)
            ? (response as any).data
            : [];

        setUsers(data);
      } else {
        console.error("Unable to load users:", usersResult.reason);
        showMessage(
          getErrorMessage(usersResult.reason, "Unable to load users."),
          "error",
        );
      }

      if (limitsResult.status === "fulfilled") {
        const response = limitsResult.value;
        setLimits((response as any)?.data ?? response ?? null);
      } else {
        console.error(
          "Unable to load subscription limits:",
          limitsResult.reason,
        );

        setLimits(null);

        showMessage(
          getErrorMessage(
            limitsResult.reason,
            "Unable to load subscription limits.",
          ),
          "error",
        );
      }
    } catch (error) {
      console.error("Error loading users:", error);
      showMessage(getErrorMessage(error, "Unable to load users."), "error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadUsers();
  }, [loadUsers]);

  const isBasicPlan = limits?.plan === "BASIC";

  const isRoleLimitReached = (selectedRole: Role): boolean => {
    if (!isBasicPlan || !limits) {
      return false;
    }

    if (selectedRole === "CHEF") {
      return Number(limits.chefCount || 0) >= Number(limits.chefLimit ?? 1);
    }

    return Number(limits.userCount || 0) >= Number(limits.userLimit ?? 1);
  };

  const getLimitMessage = (selectedRole: Role) => {
    if (selectedRole === "CHEF") {
      return "Basic plan allows only 1 chef. Upgrade your plan to add more chefs.";
    }

    return "Basic plan allows only 1 staff user. Upgrade your plan to add more staff users.";
  };

  const getDisplayedLimit = (
    count: number | undefined,
    limit: number | undefined,
  ) => {
    if (Number(limit) === -1) {
      return `${count ?? 0} / Unlimited`;
    }

    return `${count ?? 0} / ${limit ?? 0}`;
  };

  const handleSubmit = async () => {
    setMessage("");
    setMessageType("");

    const login = loginValue.trim();

    if (!login) {
      showMessage("Username is required.", "error");
      return;
    }

    if (!password.trim()) {
      showMessage("Password is required.", "error");
      return;
    }

    if (loading) {
      showMessage(
        "Please wait while subscription limits are loading.",
        "error",
      );
      return;
    }

    if (limits && isRoleLimitReached(role)) {
      showMessage(getLimitMessage(role), "error");
      return;
    }

    setSubmitting(true);

    try {
      if (role === "CHEF") {
        await registerChef({
          login,
          password,
        });
      } else {
        await registerUser({
          login,
          password,
        });
      }

      showMessage(
        `${role === "CHEF" ? "Chef" : "User"} "${login}" created successfully!`,
        "success",
      );

      setLoginValue("");
      setPassword("");
      setRole("USER");

      await loadUsers();
    } catch (error) {
      console.error("Create user error:", error);

      showMessage(getErrorMessage(error, "Error creating user."), "error");

      // Refresh the limits in case another request used the last slot.
      await loadUsers();
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = (user: AdminUser) => {
    Alert.alert(
      "Delete User",
      `Are you sure you want to delete ${user.login}?`,
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              await deleteAdminUser(user.id);

              showMessage("User deleted successfully.", "success");

              if (editingUserId === user.id) {
                setEditingUserId(null);
                setNewPassword("");
              }

              await loadUsers();
            } catch (error) {
              console.error("Delete user error:", error);

              showMessage(
                getErrorMessage(error, "Unable to delete user."),
                "error",
              );
            }
          },
        },
      ],
    );
  };

  const handlePasswordUpdate = async (id: string | number) => {
    if (!newPassword.trim()) {
      Alert.alert("Validation", "Please enter a new password.");
      return;
    }

    setPasswordSaving(true);

    try {
      await updateUserPassword(id, newPassword);

      showMessage("Password updated successfully.", "success");

      setEditingUserId(null);
      setNewPassword("");
    } catch (error) {
      console.error("Password update error:", error);

      showMessage(
        getErrorMessage(error, "Failed to update password."),
        "error",
      );
    } finally {
      setPasswordSaving(false);
    }
  };

  const renderUser = ({ item }: { item: AdminUser }) => {
    const isEditing = editingUserId === item.id;
    const isChef = item.role === "CHEF";

    return (
      <View style={styles.userCard}>
        <View style={styles.userHeader}>
          <View style={styles.userInfo}>
            <Text style={styles.userLogin}>{item.login}</Text>
            <Text style={styles.userId}>ID: {item.id}</Text>
          </View>

          <View
            style={[
              styles.roleBadge,
              isChef ? styles.chefBadge : styles.userBadge,
            ]}
          >
            <Text
              style={[
                styles.roleBadgeText,
                isChef ? styles.chefText : styles.userText,
              ]}
            >
              {item.role}
            </Text>
          </View>
        </View>

        {isEditing && (
          <View style={styles.passwordEdit}>
            <Text style={styles.label}>New Password</Text>

            <TextInput
              style={styles.input}
              value={newPassword}
              onChangeText={setNewPassword}
              placeholder="Enter new password"
              placeholderTextColor={COLORS.muted}
              secureTextEntry
              autoCapitalize="none"
            />

            <View style={styles.passwordActions}>
              <TouchableOpacity
                style={styles.saveButton}
                onPress={() => handlePasswordUpdate(item.id)}
                disabled={passwordSaving}
              >
                {passwordSaving ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <Text style={styles.saveButtonText}>Save Password</Text>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.cancelButton}
                onPress={() => {
                  setEditingUserId(null);
                  setNewPassword("");
                }}
                disabled={passwordSaving}
              >
                <Text style={styles.cancelButtonText}>Cancel</Text>
              </TouchableOpacity>
            </View>
          </View>
        )}

        <View style={styles.userActions}>
          {!isEditing && (
            <TouchableOpacity
              style={styles.updateButton}
              onPress={() => {
                setEditingUserId(item.id);
                setNewPassword("");
              }}
            >
              <Text style={styles.updateButtonText}>Update Password</Text>
            </TouchableOpacity>
          )}

          <TouchableOpacity
            style={styles.deleteButton}
            onPress={() => handleDelete(item)}
          >
            <Text style={styles.deleteButtonText}>Delete User</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <Text style={styles.title}>Manage Users</Text>
        <Text style={styles.subtitle}>
          Create and manage staff and kitchen accounts
        </Text>

        {message ? (
          <View
            style={[
              styles.messageBox,
              messageType === "success"
                ? styles.successMessage
                : styles.errorMessage,
            ]}
          >
            <Text
              style={[
                styles.messageText,
                messageType === "success"
                  ? styles.successText
                  : styles.errorText,
              ]}
            >
              {message}
            </Text>
          </View>
        ) : null}

        {/* SUBSCRIPTION LIMITS */}

        {loading ? (
          <View style={styles.planCard}>
            <ActivityIndicator color={COLORS.chili} />
            <Text style={styles.loadingText}>
              Loading subscription limits...
            </Text>
          </View>
        ) : limits ? (
          <View style={styles.planCard}>
            <Text style={styles.planTitle}>
              {limits.plan || "Current"} Plan
            </Text>

            <View style={styles.planGrid}>
              <View style={styles.planItem}>
                <Text style={styles.planLabel}>STAFF USERS</Text>
                <Text style={styles.planValue}>
                  {getDisplayedLimit(limits.userCount, limits.userLimit)}
                </Text>
              </View>

              <View style={styles.planItem}>
                <Text style={styles.planLabel}>CHEFS</Text>
                <Text style={styles.planValue}>
                  {getDisplayedLimit(limits.chefCount, limits.chefLimit)}
                </Text>
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.planCard}>
            <Text style={styles.planTitle}>
              Subscription limits unavailable
            </Text>
            <Text style={styles.helperText}>
              User creation will still be checked by the backend.
            </Text>
          </View>
        )}

        {/* CREATE USER / CHEF */}

        <View style={styles.formCard}>
          <Text style={styles.sectionTitle}>Create New User</Text>

          <Text style={styles.label}>Username</Text>
          <TextInput
            style={styles.input}
            value={loginValue}
            onChangeText={(value) => {
              setLoginValue(value);
              setMessage("");
              setMessageType("");
            }}
            placeholder="Enter username"
            placeholderTextColor={COLORS.muted}
            autoCapitalize="none"
            autoCorrect={false}
          />

          <Text style={styles.label}>Password</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={(value) => {
              setPassword(value);
              setMessage("");
              setMessageType("");
            }}
            placeholder="Enter password"
            placeholderTextColor={COLORS.muted}
            secureTextEntry
            autoCapitalize="none"
          />

          <Text style={styles.label}>Role</Text>

          <View style={styles.roleOptions}>
            {(["USER", "CHEF"] as Role[]).map((item) => {
              const disabled = isRoleLimitReached(item);

              return (
                <TouchableOpacity
                  key={item}
                  disabled={disabled}
                  style={[
                    styles.roleOption,
                    role === item && styles.roleOptionSelected,
                    disabled && styles.disabledOption,
                  ]}
                  onPress={() => setRole(item)}
                >
                  <Text
                    style={[
                      styles.roleOptionText,
                      role === item && styles.roleOptionTextSelected,
                    ]}
                  >
                    {item}
                    {isBasicPlan
                      ? ` (${
                          item === "CHEF"
                            ? (limits?.chefCount ?? 0)
                            : (limits?.userCount ?? 0)
                        }/1)`
                      : ""}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          <TouchableOpacity
            style={[
              styles.createButton,
              (loading ||
                submitting ||
                (!!limits && isRoleLimitReached(role))) &&
                styles.disabledButton,
            ]}
            onPress={handleSubmit}
            disabled={
              loading || submitting || (!!limits && isRoleLimitReached(role))
            }
          >
            {submitting ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.createButtonText}>
                {loading
                  ? "Loading plan limits..."
                  : limits && isRoleLimitReached(role)
                    ? "Plan Limit Reached"
                    : `Create ${role === "CHEF" ? "Chef" : "User"}`}
              </Text>
            )}
          </TouchableOpacity>

          {limits && isRoleLimitReached(role) && (
            <Text style={styles.limitMessage}>{getLimitMessage(role)}</Text>
          )}
        </View>

        {/* USERS LIST */}

        <View style={styles.listHeader}>
          <Text style={styles.sectionTitle}>Users List</Text>
          <Text style={styles.userCount}>
            {users.length} {users.length === 1 ? "USER" : "USERS"}
          </Text>
        </View>

        {loading && users.length === 0 ? (
          <View style={styles.emptyContainer}>
            <ActivityIndicator color={COLORS.chili} size="large" />
            <Text style={styles.loadingText}>Loading users...</Text>
          </View>
        ) : (
          <FlatList
            data={users}
            keyExtractor={(item) => String(item.id)}
            renderItem={renderUser}
            scrollEnabled={false}
            ListEmptyComponent={
              <View style={styles.emptyContainer}>
                <Text style={styles.emptyTitle}>No users created yet.</Text>
              </View>
            }
          />
        )}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: 17,
    paddingBottom: 35,
  },
  title: {
    fontSize: 28,
    fontWeight: "900",
    color: COLORS.ink,
  },
  subtitle: {
    fontSize: 12,
    color: COLORS.stone,
    marginTop: 5,
    marginBottom: 18,
  },
  messageBox: {
    borderRadius: 8,
    padding: 13,
    marginBottom: 15,
    borderWidth: 1,
  },
  successMessage: {
    backgroundColor: COLORS.successBg,
    borderColor: "#bfe0cd",
  },
  errorMessage: {
    backgroundColor: COLORS.errorBg,
    borderColor: "#f3c3b0",
  },
  messageText: {
    fontSize: 13,
    fontWeight: "600",
  },
  successText: {
    color: COLORS.herbDark,
  },
  errorText: {
    color: COLORS.chiliDark,
  },
  planCard: {
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 12,
    padding: 16,
    marginBottom: 20,
  },
  planTitle: {
    fontSize: 16,
    fontWeight: "900",
    color: COLORS.ink,
  },
  planGrid: {
    flexDirection: "row",
    gap: 10,
    marginTop: 13,
  },
  planItem: {
    flex: 1,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 8,
    padding: 12,
  },
  planLabel: {
    fontSize: 10,
    color: COLORS.stone,
    fontWeight: "700",
  },
  planValue: {
    fontSize: 19,
    fontWeight: "900",
    color: COLORS.ink,
    marginTop: 6,
  },
  helperText: {
    color: COLORS.stone,
    fontSize: 12,
    marginTop: 6,
  },
  formCard: {
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 12,
    padding: 18,
    marginBottom: 24,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: "900",
    color: COLORS.ink,
  },
  label: {
    color: COLORS.stone,
    fontSize: 12,
    fontWeight: "800",
    marginTop: 16,
    marginBottom: 7,
  },
  input: {
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === "ios" ? 13 : 10,
    backgroundColor: "#fbf9f4",
    color: COLORS.ink,
    fontSize: 14,
  },
  roleOptions: {
    flexDirection: "row",
    gap: 10,
  },
  roleOption: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 8,
    paddingVertical: 12,
    alignItems: "center",
    backgroundColor: COLORS.background,
  },
  roleOptionSelected: {
    backgroundColor: COLORS.herb,
    borderColor: COLORS.herb,
  },
  roleOptionText: {
    color: COLORS.ink,
    fontWeight: "800",
    fontSize: 12,
  },
  roleOptionTextSelected: {
    color: "#fff",
  },
  disabledOption: {
    opacity: 0.4,
  },
  createButton: {
    backgroundColor: COLORS.herb,
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: "center",
    marginTop: 20,
  },
  createButtonText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "800",
  },
  disabledButton: {
    opacity: 0.55,
  },
  limitMessage: {
    color: COLORS.chiliDark,
    fontSize: 12,
    marginTop: 12,
    lineHeight: 18,
  },
  listHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  userCount: {
    fontSize: 11,
    color: COLORS.stone,
    fontWeight: "700",
  },
  userCard: {
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 12,
    padding: 15,
    marginBottom: 12,
  },
  userHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
  },
  userInfo: {
    flex: 1,
  },
  userLogin: {
    fontSize: 16,
    fontWeight: "800",
    color: COLORS.ink,
  },
  userId: {
    color: COLORS.stone,
    fontSize: 11,
    marginTop: 5,
  },
  roleBadge: {
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chefBadge: {
    backgroundColor: COLORS.errorBg,
  },
  userBadge: {
    backgroundColor: COLORS.successBg,
  },
  roleBadgeText: {
    fontSize: 11,
    fontWeight: "800",
  },
  chefText: {
    color: COLORS.chiliDark,
  },
  userText: {
    color: COLORS.herbDark,
  },
  userActions: {
    flexDirection: "row",
    gap: 9,
    marginTop: 15,
  },
  updateButton: {
    flex: 1,
    backgroundColor: COLORS.background,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 11,
  },
  updateButtonText: {
    color: COLORS.ink,
    fontSize: 12,
    fontWeight: "800",
  },
  deleteButton: {
    flex: 1,
    backgroundColor: COLORS.chili,
    borderRadius: 7,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 11,
  },
  deleteButtonText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "800",
  },
  passwordEdit: {
    marginTop: 15,
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
    paddingTop: 5,
  },
  passwordActions: {
    flexDirection: "row",
    gap: 9,
    marginTop: 12,
  },
  saveButton: {
    flex: 1,
    backgroundColor: COLORS.herb,
    borderRadius: 7,
    paddingVertical: 11,
    alignItems: "center",
  },
  saveButtonText: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 12,
  },
  cancelButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 7,
    paddingVertical: 11,
    alignItems: "center",
  },
  cancelButtonText: {
    color: COLORS.stone,
    fontWeight: "800",
    fontSize: 12,
  },
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 12,
    padding: 25,
  },
  emptyTitle: {
    color: COLORS.stone,
    fontWeight: "700",
    fontSize: 13,
  },
  loadingText: {
    color: COLORS.stone,
    fontSize: 12,
    marginTop: 8,
  },
});
