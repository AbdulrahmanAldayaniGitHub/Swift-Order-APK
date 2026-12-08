import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import {
  createExpense,
  deleteExpense,
  getExpenses,
  getParties,
  updateExpense,
} from "../apis/api";

type Party = {
  id: string | number;
  name: string;
};

type Expense = {
  id: string | number;
  expenseName: string;
  amount: number;
  description?: string;
  expenseDate?: string;
  party?: Party | null;
};

type ExpenseForm = {
  expenseName: string;
  amount: string;
  description: string;
  expenseDate: string;
  partyId: string;
};

const EMPTY_FORM: ExpenseForm = {
  expenseName: "",
  amount: "",
  description: "",
  expenseDate: "",
  partyId: "",
};

const formatCurrency = (amount: number | string) => {
  const value = Number(amount || 0);

  return `₹${value.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

const formatDate = (date?: string) => {
  if (!date) return "Date not specified";

  const parsed = new Date(date);

  if (Number.isNaN(parsed.getTime())) return date;

  return parsed.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

export default function ExpensesView() {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [editingExpense, setEditingExpense] = useState<Expense | null>(null);

  const [form, setForm] = useState<ExpenseForm>(EMPTY_FORM);

  const loadExpenses = useCallback(async () => {
    setLoading(true);

    try {
      const response = await getExpenses();
      const data = Array.isArray(response) ? response : response?.data;

      setExpenses(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Failed to load expenses:", error);
      Alert.alert("Error", "Unable to load expenses.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadParties = useCallback(async () => {
    try {
      const response = await getParties();
      const data = Array.isArray(response) ? response : response?.data;

      setParties(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Failed to load parties:", error);
      Alert.alert("Error", "Unable to load parties.");
    }
  }, []);

  useEffect(() => {
    loadExpenses();
    loadParties();
  }, [loadExpenses, loadParties]);

  const updateForm = (field: keyof ExpenseForm, value: string) => {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  const openAddModal = () => {
    setEditingExpense(null);
    setForm(EMPTY_FORM);
    setShowModal(true);
  };

  const openEditModal = (expense: Expense) => {
    setEditingExpense(expense);

    setForm({
      expenseName: expense.expenseName || "",
      amount: String(expense.amount ?? ""),
      description: expense.description || "",
      expenseDate: expense.expenseDate ? expense.expenseDate.slice(0, 16) : "",
      partyId: expense.party?.id ? String(expense.party.id) : "",
    });

    setShowModal(true);
  };

  const closeModal = () => {
    if (saving) return;

    setShowModal(false);
    setEditingExpense(null);
    setForm(EMPTY_FORM);
  };

  const handleSave = async () => {
    const expenseName = form.expenseName.trim();
    const amount = Number(form.amount);

    if (!expenseName) {
      Alert.alert("Validation", "Please enter an expense name.");
      return;
    }

    if (!form.amount.trim() || !Number.isFinite(amount) || amount <= 0) {
      Alert.alert("Validation", "Please enter a valid amount.");
      return;
    }

    let expenseDate: string | null = null;

    if (form.expenseDate.trim()) {
      const parsedDate = new Date(form.expenseDate);

      if (Number.isNaN(parsedDate.getTime())) {
        Alert.alert("Invalid date", "Please enter a valid date and time.");
        return;
      }

      expenseDate = parsedDate.toISOString();
    }

    const payload = {
      expenseName,
      amount,
      description: form.description.trim(),
      expenseDate,
      party: form.partyId ? { id: form.partyId } : null,
    };

    setSaving(true);

    try {
      if (editingExpense) {
        await updateExpense(editingExpense.id, payload);
      } else {
        await createExpense(payload);
      }

      setShowModal(false);
      setEditingExpense(null);
      setForm(EMPTY_FORM);

      await loadExpenses();

      Alert.alert(
        "Success",
        editingExpense
          ? "Expense updated successfully."
          : "Expense added successfully.",
      );
    } catch (error) {
      console.error("Failed to save expense:", error);
      Alert.alert("Error", "Unable to save expense. Please try again.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (expense: Expense) => {
    Alert.alert(
      "Delete Expense",
      `Are you sure you want to delete "${expense.expenseName}"?`,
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
              await deleteExpense(expense.id);
              await loadExpenses();
            } catch (error) {
              console.error("Failed to delete expense:", error);
              Alert.alert("Error", "Unable to delete this expense.");
            }
          },
        },
      ],
    );
  };

  const renderExpense = ({ item }: { item: Expense }) => (
    <View style={styles.expenseCard}>
      <View style={styles.cardTop}>
        <View style={styles.expenseInfo}>
          <Text style={styles.expenseName}>
            {item.expenseName || "Unnamed Expense"}
          </Text>

          <Text style={styles.expenseDate}>{formatDate(item.expenseDate)}</Text>
        </View>

        <Text style={styles.expenseAmount}>{formatCurrency(item.amount)}</Text>
      </View>

      <View style={styles.cardDetails}>
        <View style={styles.detailRow}>
          <Text style={styles.detailLabel}>Party</Text>
          <Text style={styles.detailValue}>
            {item.party?.name || "No Party"}
          </Text>
        </View>

        {item.description ? (
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Description</Text>
            <Text style={styles.detailValue}>{item.description}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.cardActions}>
        <TouchableOpacity
          style={styles.editButton}
          onPress={() => openEditModal(item)}
          activeOpacity={0.8}
        >
          <Text style={styles.editButtonText}>Edit</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.deleteButton}
          onPress={() => handleDelete(item)}
          activeOpacity={0.8}
        >
          <Text style={styles.deleteButtonText}>Delete</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View>
          <Text style={styles.pageTitle}>Expenses</Text>
          <Text style={styles.pageSubtitle}>
            Manage your restaurant expenses
          </Text>
        </View>

        <TouchableOpacity
          style={styles.addButton}
          onPress={openAddModal}
          activeOpacity={0.85}
        >
          <Text style={styles.addButtonText}>+ Add</Text>
        </TouchableOpacity>
      </View>

      {/* Expense list */}
      {loading && expenses.length === 0 ? (
        <View style={styles.centerContent}>
          <ActivityIndicator size="large" color="#e4572e" />
          <Text style={styles.loadingText}>Loading expenses...</Text>
        </View>
      ) : (
        <FlatList
          data={expenses}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderExpense}
          contentContainerStyle={
            expenses.length === 0 ? styles.emptyList : styles.listContent
          }
          refreshing={loading}
          onRefresh={loadExpenses}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyIcon}>₹</Text>
              <Text style={styles.emptyTitle}>No Expenses Found</Text>
              <Text style={styles.emptySubtitle}>
                Add your first expense to get started.
              </Text>

              <TouchableOpacity
                style={styles.emptyAddButton}
                onPress={openAddModal}
              >
                <Text style={styles.addButtonText}>+ Add Expense</Text>
              </TouchableOpacity>
            </View>
          }
        />
      )}

      {/* Add / Edit Expense Modal */}
      <Modal
        visible={showModal}
        transparent
        animationType="slide"
        onRequestClose={closeModal}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <View>
                <Text style={styles.modalTitle}>
                  {editingExpense ? "Edit Expense" : "Add Expense"}
                </Text>
                <Text style={styles.modalSubtitle}>
                  Enter your expense details below
                </Text>
              </View>

              <TouchableOpacity
                onPress={closeModal}
                disabled={saving}
                style={styles.closeButton}
              >
                <Text style={styles.closeButtonText}>×</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.inputLabel}>Expense Name *</Text>
              <TextInput
                style={styles.input}
                placeholder="Enter expense name"
                placeholderTextColor="#a49c8d"
                value={form.expenseName}
                onChangeText={(value) => updateForm("expenseName", value)}
                editable={!saving}
              />

              <Text style={styles.inputLabel}>Amount (₹) *</Text>
              <TextInput
                style={styles.input}
                placeholder="Enter amount"
                placeholderTextColor="#a49c8d"
                value={form.amount}
                onChangeText={(value) => updateForm("amount", value)}
                keyboardType="decimal-pad"
                editable={!saving}
              />

              <Text style={styles.inputLabel}>Party</Text>

              <View style={styles.partyContainer}>
                <TouchableOpacity
                  style={[
                    styles.partyOption,
                    !form.partyId && styles.partyOptionSelected,
                  ]}
                  onPress={() => updateForm("partyId", "")}
                  disabled={saving}
                >
                  <Text
                    style={[
                      styles.partyOptionText,
                      !form.partyId && styles.partyOptionTextSelected,
                    ]}
                  >
                    No Party
                  </Text>
                </TouchableOpacity>

                {parties.map((party) => {
                  const selected = form.partyId === String(party.id);

                  return (
                    <TouchableOpacity
                      key={String(party.id)}
                      style={[
                        styles.partyOption,
                        selected && styles.partyOptionSelected,
                      ]}
                      onPress={() => updateForm("partyId", String(party.id))}
                      disabled={saving}
                    >
                      <Text
                        style={[
                          styles.partyOptionText,
                          selected && styles.partyOptionTextSelected,
                        ]}
                      >
                        {party.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              <Text style={styles.inputLabel}>Expense Date and Time</Text>
              <TextInput
                style={styles.input}
                placeholder="YYYY-MM-DDTHH:mm"
                placeholderTextColor="#a49c8d"
                value={form.expenseDate}
                onChangeText={(value) => updateForm("expenseDate", value)}
                editable={!saving}
                autoCapitalize="none"
              />

              <Text style={styles.dateHint}>
                Example: 2026-11-30T14:30. Leave blank if not specified.
              </Text>

              <Text style={styles.inputLabel}>Description</Text>
              <TextInput
                style={[styles.input, styles.descriptionInput]}
                placeholder="Enter expense description"
                placeholderTextColor="#a49c8d"
                value={form.description}
                onChangeText={(value) => updateForm("description", value)}
                multiline
                numberOfLines={4}
                textAlignVertical="top"
                editable={!saving}
              />

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.cancelButton}
                  onPress={closeModal}
                  disabled={saving}
                >
                  <Text style={styles.cancelButtonText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.saveButton, saving && styles.disabledButton]}
                  onPress={handleSave}
                  disabled={saving}
                >
                  {saving ? (
                    <ActivityIndicator color="#fff" />
                  ) : (
                    <Text style={styles.saveButtonText}>
                      {editingExpense ? "Update Expense" : "Save Expense"}
                    </Text>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#f2ede1",
    padding: 16,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 20,
  },

  pageTitle: {
    color: "#1c1a17",
    fontSize: 30,
    fontWeight: "900",
    letterSpacing: 0.3,
  },

  pageSubtitle: {
    color: "#6b6459",
    fontSize: 12,
    marginTop: 3,
  },

  addButton: {
    backgroundColor: "#e4572e",
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 8,
    elevation: 3,
  },

  addButtonText: {
    color: "#fbf9f4",
    fontSize: 14,
    fontWeight: "800",
  },

  listContent: {
    paddingBottom: 30,
  },

  emptyList: {
    flexGrow: 1,
    justifyContent: "center",
  },

  expenseCard: {
    backgroundColor: "#fffdf8",
    borderWidth: 1,
    borderColor: "#ddd4c2",
    borderRadius: 12,
    padding: 16,
    marginBottom: 12,
    elevation: 2,
  },

  cardTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 10,
  },

  expenseInfo: {
    flex: 1,
  },

  expenseName: {
    color: "#1c1a17",
    fontSize: 16,
    fontWeight: "800",
  },

  expenseDate: {
    color: "#a49c8d",
    fontSize: 11,
    marginTop: 6,
  },

  expenseAmount: {
    color: "#2d4f39",
    fontSize: 17,
    fontWeight: "900",
  },

  cardDetails: {
    borderTopWidth: 1,
    borderTopColor: "#eee7da",
    marginTop: 14,
    paddingTop: 10,
  },

  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginBottom: 7,
    gap: 12,
  },

  detailLabel: {
    color: "#6b6459",
    fontSize: 12,
    fontWeight: "600",
  },

  detailValue: {
    color: "#1c1a17",
    fontSize: 12,
    fontWeight: "600",
    flex: 1,
    textAlign: "right",
  },

  cardActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 14,
  },

  editButton: {
    flex: 1,
    backgroundColor: "#f2ede1",
    paddingVertical: 11,
    borderRadius: 8,
    alignItems: "center",
  },

  editButtonText: {
    color: "#1c1a17",
    fontSize: 13,
    fontWeight: "700",
  },

  deleteButton: {
    flex: 1,
    backgroundColor: "#fdece6",
    paddingVertical: 11,
    borderRadius: 8,
    alignItems: "center",
  },

  deleteButtonText: {
    color: "#c43f1a",
    fontSize: 13,
    fontWeight: "700",
  },

  centerContent: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },

  loadingText: {
    color: "#6b6459",
    marginTop: 12,
    fontSize: 13,
  },

  emptyContainer: {
    alignItems: "center",
    padding: 25,
  },

  emptyIcon: {
    color: "#e4572e",
    fontSize: 44,
    fontWeight: "900",
    marginBottom: 10,
  },

  emptyTitle: {
    color: "#1c1a17",
    fontSize: 19,
    fontWeight: "800",
  },

  emptySubtitle: {
    color: "#6b6459",
    fontSize: 13,
    textAlign: "center",
    marginTop: 7,
  },

  emptyAddButton: {
    backgroundColor: "#e4572e",
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 8,
    marginTop: 18,
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(28,26,23,0.60)",
    justifyContent: "center",
    padding: 16,
  },

  modalCard: {
    backgroundColor: "#fffdf8",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#ddd4c2",
    padding: 20,
    maxHeight: "90%",
  },

  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 20,
  },

  modalTitle: {
    color: "#1c1a17",
    fontSize: 23,
    fontWeight: "900",
  },

  modalSubtitle: {
    color: "#6b6459",
    fontSize: 12,
    marginTop: 4,
  },

  closeButton: {
    width: 34,
    height: 34,
    backgroundColor: "#f2ede1",
    borderRadius: 8,
    justifyContent: "center",
    alignItems: "center",
  },

  closeButtonText: {
    color: "#1c1a17",
    fontSize: 25,
    lineHeight: 28,
  },

  inputLabel: {
    color: "#1c1a17",
    fontSize: 13,
    fontWeight: "700",
    marginBottom: 7,
    marginTop: 13,
  },

  input: {
    backgroundColor: "#fbf9f4",
    borderWidth: 1,
    borderColor: "#ddd4c2",
    borderRadius: 8,
    paddingHorizontal: 13,
    paddingVertical: 12,
    color: "#1c1a17",
    fontSize: 14,
  },

  descriptionInput: {
    minHeight: 95,
  },

  dateHint: {
    color: "#a49c8d",
    fontSize: 10,
    marginTop: 5,
  },

  partyContainer: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },

  partyOption: {
    borderWidth: 1,
    borderColor: "#ddd4c2",
    backgroundColor: "#fbf9f4",
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 8,
  },

  partyOptionSelected: {
    backgroundColor: "#e4572e",
    borderColor: "#e4572e",
  },

  partyOptionText: {
    color: "#6b6459",
    fontSize: 12,
    fontWeight: "600",
  },

  partyOptionTextSelected: {
    color: "#fffdf8",
  },

  modalActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 24,
    marginBottom: 5,
  },

  cancelButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: "#ddd4c2",
    borderRadius: 8,
    paddingVertical: 13,
    alignItems: "center",
  },

  cancelButtonText: {
    color: "#1c1a17",
    fontSize: 13,
    fontWeight: "700",
  },

  saveButton: {
    flex: 1,
    backgroundColor: "#e4572e",
    borderRadius: 8,
    paddingVertical: 13,
    alignItems: "center",
    justifyContent: "center",
  },

  saveButtonText: {
    color: "#fffdf8",
    fontSize: 13,
    fontWeight: "800",
  },

  disabledButton: {
    opacity: 0.6,
  },
});
