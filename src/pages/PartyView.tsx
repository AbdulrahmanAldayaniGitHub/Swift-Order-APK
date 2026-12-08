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

import { createParty, deleteParty, getParties, updateParty } from "../apis/api";

type PaymentStatus = "Pending" | "Paid";

interface Party {
  id: string | number;
  name?: string;
  contact?: string;
  address?: string;
  debit?: number;
  credit?: number;
  paymentStatus?: PaymentStatus;
  createdAt?: string;
}

interface PartyForm {
  name: string;
  contact: string;
  address: string;
  debit: string;
  credit: string;
  paymentStatus: PaymentStatus;
}

const initialForm: PartyForm = {
  name: "",
  contact: "",
  address: "",
  debit: "0",
  credit: "0",
  paymentStatus: "Pending",
};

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
  dangerBg: "#fdece6",
};

const formatCreatedAt = (value?: string) => {
  if (!value) return "—";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return "—";
  }

  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
  }).format(date);
};

const formatMoney = (value?: number) => `₹${Number(value || 0).toFixed(2)}`;

export default function PartyView() {
  const [parties, setParties] = useState<Party[]>([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [editingParty, setEditingParty] = useState<Party | null>(null);

  const [form, setForm] = useState<PartyForm>(initialForm);

  const loadParties = useCallback(async () => {
    setLoading(true);

    try {
      const response = await getParties();

      const data = Array.isArray(response)
        ? response
        : Array.isArray(response?.data)
          ? response.data
          : [];

      setParties(data);
    } catch (error) {
      console.error("Failed to load parties:", error);
      Alert.alert("Error", "Failed to load parties.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadParties();
  }, [loadParties]);

  const openAddModal = () => {
    setEditingParty(null);
    setForm({ ...initialForm });
    setShowModal(true);
  };

  const openEditModal = (party: Party) => {
    setEditingParty(party);

    setForm({
      name: party.name || "",
      contact: party.contact || "",
      address: party.address || "",
      debit: String(party.debit ?? 0),
      credit: String(party.credit ?? 0),
      paymentStatus: party.paymentStatus || "Pending",
    });

    setShowModal(true);
  };

  const closeModal = () => {
    setShowModal(false);
    setEditingParty(null);
    setForm({ ...initialForm });
  };

  const updateForm = (key: keyof PartyForm, value: string) => {
    setForm((previous) => ({
      ...previous,
      [key]: value,
    }));
  };

  const handleSave = async () => {
    if (!form.name.trim()) {
      Alert.alert("Validation", "Please enter the party name.");
      return;
    }

    const debit = Number(form.debit || 0);
    const credit = Number(form.credit || 0);

    if (
      !Number.isFinite(debit) ||
      !Number.isFinite(credit) ||
      debit < 0 ||
      credit < 0
    ) {
      Alert.alert("Validation", "Enter valid debit and credit amounts.");
      return;
    }

    const payload = {
      name: form.name.trim(),
      contact: form.contact.trim(),
      address: form.address.trim(),
      debit,
      credit,
      paymentStatus: form.paymentStatus,
    };

    setSaving(true);

    try {
      if (editingParty) {
        await updateParty(editingParty.id, payload);
      } else {
        await createParty(payload);
      }

      closeModal();
      await loadParties();

      Alert.alert(
        "Success",
        editingParty
          ? "Party updated successfully."
          : "Party added successfully.",
      );
    } catch (error) {
      console.error("Failed to save party:", error);
      Alert.alert("Error", "Failed to save party.");
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (party: Party) => {
    Alert.alert(
      "Delete Party",
      `Delete ${party.name || "this party"} and linked expenses?`,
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
              await deleteParty(party.id);
              await loadParties();
              Alert.alert("Deleted", "Party deleted successfully.");
            } catch (error) {
              console.error("Failed to delete party:", error);
              Alert.alert("Error", "Failed to delete party.");
            }
          },
        },
      ],
    );
  };

  const handleStatusChange = async (
    party: Party,
    paymentStatus: PaymentStatus,
  ) => {
    try {
      await updateParty(party.id, {
        name: party.name || "",
        contact: party.contact || "",
        address: party.address || "",
        debit: Number(party.debit || 0),
        credit: Number(party.credit || 0),
        paymentStatus,
      });

      await loadParties();
    } catch (error) {
      console.error("Failed to update payment status:", error);
      Alert.alert("Error", "Failed to update payment status.");
    }
  };

  const renderParty = ({ item }: { item: Party }) => (
    <View style={styles.partyCard}>
      <View style={styles.partyHeader}>
        <View style={styles.partyNameContainer}>
          <Text style={styles.partyName}>{item.name || "—"}</Text>
          <Text style={styles.createdDate}>
            Created: {formatCreatedAt(item.createdAt)}
          </Text>
        </View>

        <View
          style={[
            styles.statusBadge,
            item.paymentStatus === "Paid"
              ? styles.paidBadge
              : styles.pendingBadge,
          ]}
        >
          <Text
            style={[
              styles.statusText,
              item.paymentStatus === "Paid"
                ? styles.paidText
                : styles.pendingText,
            ]}
          >
            {item.paymentStatus || "Pending"}
          </Text>
        </View>
      </View>

      <View style={styles.divider} />

      <View style={styles.detailRow}>
        <Text style={styles.detailLabel}>Contact</Text>
        <Text style={styles.detailValue}>{item.contact || "—"}</Text>
      </View>

      <View style={styles.detailRow}>
        <Text style={styles.detailLabel}>Address</Text>
        <Text style={styles.detailValue}>{item.address || "—"}</Text>
      </View>

      <View style={styles.moneyRow}>
        <View style={styles.moneyBox}>
          <Text style={styles.moneyLabel}>Debit</Text>
          <Text style={styles.debitAmount}>{formatMoney(item.debit)}</Text>
          <Text style={styles.moneyHint}>They owe us</Text>
        </View>

        <View style={styles.moneyBox}>
          <Text style={styles.moneyLabel}>Credit</Text>
          <Text style={styles.creditAmount}>{formatMoney(item.credit)}</Text>
          <Text style={styles.moneyHint}>We owe them</Text>
        </View>
      </View>

      <View style={styles.statusActions}>
        <Text style={styles.detailLabel}>Payment status</Text>

        <View style={styles.statusButtons}>
          <TouchableOpacity
            style={[
              styles.statusButton,
              item.paymentStatus === "Pending" && styles.pendingSelected,
            ]}
            onPress={() => handleStatusChange(item, "Pending")}
          >
            <Text
              style={[
                styles.statusButtonText,
                item.paymentStatus === "Pending" && styles.pendingSelectedText,
              ]}
            >
              Pending
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[
              styles.statusButton,
              item.paymentStatus === "Paid" && styles.paidSelected,
            ]}
            onPress={() => handleStatusChange(item, "Paid")}
          >
            <Text
              style={[
                styles.statusButtonText,
                item.paymentStatus === "Paid" && styles.paidSelectedText,
              ]}
            >
              Paid ✓
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.actionRow}>
        <TouchableOpacity
          style={styles.editButton}
          onPress={() => openEditModal(item)}
        >
          <Text style={styles.editButtonText}>Edit</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.deleteButton}
          onPress={() => handleDelete(item)}
        >
          <Text style={styles.deleteButtonText}>Delete</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title}>Parties</Text>
          <Text style={styles.subtitle}>Customers / Suppliers</Text>
        </View>

        <TouchableOpacity style={styles.addButton} onPress={openAddModal}>
          <Text style={styles.addButtonText}>+ Add Party</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.summaryRow}>
        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Total Parties</Text>
          <Text style={styles.summaryValue}>{parties.length}</Text>
        </View>

        <View style={styles.summaryCard}>
          <Text style={styles.summaryLabel}>Pending</Text>
          <Text style={[styles.summaryValue, { color: COLORS.chiliDark }]}>
            {
              parties.filter(
                (party) => (party.paymentStatus || "Pending") === "Pending",
              ).length
            }
          </Text>
        </View>
      </View>

      {loading && parties.length === 0 ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="large" color={COLORS.chili} />
          <Text style={styles.loadingText}>Loading parties...</Text>
        </View>
      ) : (
        <FlatList
          data={parties}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderParty}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          refreshing={loading}
          onRefresh={loadParties}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyTitle}>No parties yet</Text>
              <Text style={styles.emptyText}>
                Add your first customer or supplier.
              </Text>
            </View>
          }
        />
      )}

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
                  {editingParty ? "Edit Party" : "Add Party"}
                </Text>
                <Text style={styles.modalSubtitle}>
                  Party details and account balance
                </Text>
              </View>

              <TouchableOpacity style={styles.closeButton} onPress={closeModal}>
                <Text style={styles.closeButtonText}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              contentContainerStyle={styles.formContent}
            >
              <Text style={styles.label}>Name *</Text>
              <TextInput
                style={styles.input}
                value={form.name}
                onChangeText={(value) => updateForm("name", value)}
                placeholder="Enter party name"
                placeholderTextColor={COLORS.muted}
                autoCapitalize="words"
              />

              <Text style={styles.label}>Contact</Text>
              <TextInput
                style={styles.input}
                value={form.contact}
                onChangeText={(value) => updateForm("contact", value)}
                placeholder="Enter contact number"
                placeholderTextColor={COLORS.muted}
                keyboardType="phone-pad"
              />

              <Text style={styles.label}>Address</Text>
              <TextInput
                style={[styles.input, styles.textArea]}
                value={form.address}
                onChangeText={(value) => updateForm("address", value)}
                placeholder="Enter address"
                placeholderTextColor={COLORS.muted}
                multiline
                textAlignVertical="top"
              />

              <View style={styles.amountRow}>
                <View style={styles.amountColumn}>
                  <Text style={styles.label}>Debit (They owe us)</Text>
                  <TextInput
                    style={styles.input}
                    value={form.debit}
                    onChangeText={(value) => updateForm("debit", value)}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    placeholderTextColor={COLORS.muted}
                  />
                </View>

                <View style={styles.amountColumn}>
                  <Text style={styles.label}>Credit (We owe them)</Text>
                  <TextInput
                    style={styles.input}
                    value={form.credit}
                    onChangeText={(value) => updateForm("credit", value)}
                    keyboardType="decimal-pad"
                    placeholder="0.00"
                    placeholderTextColor={COLORS.muted}
                  />
                </View>
              </View>

              <Text style={styles.label}>Payment Status</Text>

              <View style={styles.formStatusRow}>
                {(["Pending", "Paid"] as PaymentStatus[]).map((status) => (
                  <TouchableOpacity
                    key={status}
                    style={[
                      styles.formStatusButton,
                      form.paymentStatus === status &&
                        (status === "Paid"
                          ? styles.paidSelected
                          : styles.pendingSelected),
                    ]}
                    onPress={() => updateForm("paymentStatus", status)}
                  >
                    <Text
                      style={[
                        styles.statusButtonText,
                        form.paymentStatus === status &&
                          (status === "Paid"
                            ? styles.paidSelectedText
                            : styles.pendingSelectedText),
                      ]}
                    >
                      {status === "Paid" ? "Paid ✓" : "Pending"}
                    </Text>
                  </TouchableOpacity>
                ))}
              </View>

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
                      {editingParty ? "Update Party" : "Add Party"}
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
    backgroundColor: COLORS.background,
    paddingHorizontal: 16,
    paddingTop: 18,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 18,
    gap: 10,
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontSize: 27,
    fontWeight: "900",
    color: COLORS.ink,
  },
  subtitle: {
    fontSize: 12,
    color: COLORS.stone,
    marginTop: 3,
  },
  addButton: {
    backgroundColor: COLORS.chili,
    borderRadius: 8,
    paddingHorizontal: 15,
    paddingVertical: 12,
  },
  addButtonText: {
    color: "#fff",
    fontWeight: "800",
    fontSize: 13,
  },
  summaryRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 14,
  },
  summaryCard: {
    flex: 1,
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 10,
    padding: 13,
  },
  summaryLabel: {
    color: COLORS.stone,
    fontSize: 12,
    fontWeight: "600",
  },
  summaryValue: {
    color: COLORS.ink,
    fontSize: 23,
    fontWeight: "900",
    marginTop: 5,
  },
  listContent: {
    paddingBottom: 30,
    flexGrow: 1,
  },
  partyCard: {
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 12,
    padding: 15,
    marginBottom: 13,
  },
  partyHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
  },
  partyNameContainer: {
    flex: 1,
  },
  partyName: {
    fontSize: 17,
    fontWeight: "900",
    color: COLORS.ink,
  },
  createdDate: {
    fontSize: 10,
    color: COLORS.stone,
    marginTop: 5,
  },
  statusBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
  },
  paidBadge: {
    backgroundColor: "#e4f1e7",
  },
  pendingBadge: {
    backgroundColor: "#fdece6",
  },
  statusText: {
    fontSize: 11,
    fontWeight: "800",
  },
  paidText: {
    color: COLORS.herbDark,
  },
  pendingText: {
    color: COLORS.chiliDark,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.line,
    marginVertical: 12,
  },
  detailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 10,
    gap: 12,
  },
  detailLabel: {
    color: COLORS.stone,
    fontSize: 12,
    fontWeight: "600",
  },
  detailValue: {
    color: COLORS.ink,
    fontSize: 12,
    fontWeight: "600",
    flex: 1,
    textAlign: "right",
  },
  moneyRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 5,
    marginBottom: 14,
  },
  moneyBox: {
    flex: 1,
    backgroundColor: COLORS.background,
    borderRadius: 9,
    padding: 12,
  },
  moneyLabel: {
    color: COLORS.stone,
    fontSize: 11,
    fontWeight: "700",
  },
  debitAmount: {
    color: COLORS.chiliDark,
    fontSize: 17,
    fontWeight: "900",
    marginTop: 5,
  },
  creditAmount: {
    color: COLORS.herbDark,
    fontSize: 17,
    fontWeight: "900",
    marginTop: 5,
  },
  moneyHint: {
    color: COLORS.stone,
    fontSize: 10,
    marginTop: 3,
  },
  statusActions: {
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
    paddingTop: 12,
  },
  statusButtons: {
    flexDirection: "row",
    gap: 8,
    marginTop: 8,
  },
  statusButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 7,
    paddingVertical: 9,
    alignItems: "center",
    backgroundColor: COLORS.paper,
  },
  statusButtonText: {
    color: COLORS.stone,
    fontSize: 12,
    fontWeight: "700",
  },
  pendingSelected: {
    backgroundColor: "#fdece6",
    borderColor: COLORS.chili,
  },
  pendingSelectedText: {
    color: COLORS.chiliDark,
  },
  paidSelected: {
    backgroundColor: "#e4f1e7",
    borderColor: COLORS.herb,
  },
  paidSelectedText: {
    color: COLORS.herbDark,
  },
  actionRow: {
    flexDirection: "row",
    gap: 10,
    marginTop: 13,
  },
  editButton: {
    flex: 1,
    backgroundColor: COLORS.background,
    borderRadius: 7,
    paddingVertical: 11,
    alignItems: "center",
  },
  editButtonText: {
    color: COLORS.ink,
    fontWeight: "800",
    fontSize: 13,
  },
  deleteButton: {
    flex: 1,
    backgroundColor: COLORS.dangerBg,
    borderRadius: 7,
    paddingVertical: 11,
    alignItems: "center",
  },
  deleteButtonText: {
    color: COLORS.chiliDark,
    fontWeight: "800",
    fontSize: 13,
  },
  centerContainer: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    color: COLORS.stone,
    marginTop: 10,
  },
  emptyContainer: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 55,
  },
  emptyTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: COLORS.ink,
  },
  emptyText: {
    color: COLORS.stone,
    fontSize: 13,
    marginTop: 6,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(28,26,23,0.6)",
    justifyContent: "center",
    padding: 16,
  },
  modalCard: {
    backgroundColor: COLORS.paper,
    borderRadius: 14,
    maxHeight: "92%",
    overflow: "hidden",
  },
  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 19,
    paddingVertical: 17,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },
  modalTitle: {
    fontSize: 21,
    fontWeight: "900",
    color: COLORS.ink,
  },
  modalSubtitle: {
    fontSize: 11,
    color: COLORS.stone,
    marginTop: 3,
  },
  closeButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.background,
    justifyContent: "center",
    alignItems: "center",
  },
  closeButtonText: {
    color: COLORS.stone,
    fontSize: 16,
    fontWeight: "800",
  },
  formContent: {
    padding: 19,
    paddingBottom: 25,
  },
  label: {
    color: COLORS.stone,
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 7,
    marginTop: 12,
  },
  input: {
    width: "100%",
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 8,
    backgroundColor: "#fbf9f4",
    paddingHorizontal: 12,
    paddingVertical: Platform.OS === "ios" ? 12 : 9,
    color: COLORS.ink,
    fontSize: 14,
  },
  textArea: {
    minHeight: 85,
    paddingTop: 12,
  },
  amountRow: {
    flexDirection: "row",
    gap: 10,
  },
  amountColumn: {
    flex: 1,
  },
  formStatusRow: {
    flexDirection: "row",
    gap: 10,
  },
  formStatusButton: {
    flex: 1,
    alignItems: "center",
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  modalActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 25,
  },
  cancelButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 8,
    paddingVertical: 13,
  },
  cancelButtonText: {
    color: COLORS.ink,
    fontWeight: "800",
  },
  saveButton: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.chili,
    borderRadius: 8,
    paddingVertical: 13,
  },
  saveButtonText: {
    color: "#fff",
    fontWeight: "800",
  },
  disabledButton: {
    opacity: 0.6,
  },
});
