import React from "react";
import {
    ActivityIndicator,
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

import type { RestaurantTable } from "../common/TableCard";

export type TableForm = {
  tableName: string;
  capacity: number;
  notes: string;
};

type TableModalProps = {
  open: boolean;
  onClose: () => void;
  tableForm: TableForm;
  setTableForm: React.Dispatch<React.SetStateAction<TableForm>>;
  onSave: () => void;
  editing: RestaurantTable | null;
  saving?: boolean;
};

export default function TableModal({
  open,
  onClose,
  tableForm,
  setTableForm,
  onSave,
  editing,
  saving = false,
}: TableModalProps) {
  const updateField = (field: keyof TableForm, value: string | number) => {
    setTableForm((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  return (
    <Modal
      visible={open}
      transparent
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        style={styles.overlay}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <View style={styles.modalCard}>
          <View style={styles.header}>
            <Text style={styles.title}>
              {editing ? "Edit Table" : "Add Table"}
            </Text>

            <TouchableOpacity
              onPress={onClose}
              disabled={saving}
              style={styles.closeButton}
            >
              <Text style={styles.closeText}>✕</Text>
            </TouchableOpacity>
          </View>

          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.label}>Table Name</Text>
            <TextInput
              value={tableForm.tableName}
              onChangeText={(value) => updateField("tableName", value)}
              placeholder="Example: Table 1"
              placeholderTextColor="#a49c8d"
              style={styles.input}
              editable={!saving}
              autoCapitalize="words"
            />

            <Text style={styles.label}>Capacity</Text>
            <TextInput
              value={String(tableForm.capacity)}
              onChangeText={(value) =>
                updateField("capacity", value === "" ? 0 : Number(value))
              }
              placeholder="4"
              placeholderTextColor="#a49c8d"
              keyboardType="number-pad"
              style={styles.input}
              editable={!saving}
            />

            <Text style={styles.label}>Notes</Text>
            <TextInput
              value={tableForm.notes}
              onChangeText={(value) => updateField("notes", value)}
              placeholder="Window side, VIP, Family Table..."
              placeholderTextColor="#a49c8d"
              multiline
              numberOfLines={4}
              textAlignVertical="top"
              style={[styles.input, styles.notesInput]}
              editable={!saving}
            />

            <View style={styles.footer}>
              <TouchableOpacity
                onPress={onClose}
                disabled={saving}
                style={styles.cancelButton}
              >
                <Text style={styles.cancelText}>Cancel</Text>
              </TouchableOpacity>

              <TouchableOpacity
                onPress={onSave}
                disabled={saving}
                style={[styles.saveButton, saving && styles.disabledButton]}
              >
                {saving ? (
                  <ActivityIndicator color="#fbf9f4" />
                ) : (
                  <Text style={styles.saveText}>
                    {editing ? "Update Table" : "Save Table"}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(28, 26, 23, 0.58)",
    justifyContent: "center",
    alignItems: "center",
    padding: 18,
  },
  modalCard: {
    width: "100%",
    maxWidth: 500,
    maxHeight: "90%",
    backgroundColor: "#fffdf8",
    borderWidth: 1,
    borderColor: "#ddd4c2",
    borderRadius: 14,
    padding: 20,
    elevation: 12,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 22,
  },
  title: {
    color: "#1c1a17",
    fontSize: 24,
    fontWeight: "900",
  },
  closeButton: {
    padding: 7,
  },
  closeText: {
    color: "#6b6459",
    fontSize: 21,
    fontWeight: "700",
  },
  label: {
    color: "#6b6459",
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 8,
    marginTop: 5,
  },
  input: {
    width: "100%",
    backgroundColor: "#fbf9f4",
    borderWidth: 1,
    borderColor: "#ddd4c2",
    borderRadius: 8,
    paddingHorizontal: 13,
    paddingVertical: 12,
    color: "#1c1a17",
    fontSize: 15,
    marginBottom: 17,
  },
  notesInput: {
    minHeight: 100,
  },
  footer: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 10,
    marginTop: 5,
    marginBottom: 5,
  },
  cancelButton: {
    backgroundColor: "#f2ede1",
    paddingHorizontal: 17,
    paddingVertical: 12,
    borderRadius: 8,
  },
  cancelText: {
    color: "#1c1a17",
    fontWeight: "700",
  },
  saveButton: {
    backgroundColor: "#e4572e",
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 8,
    minWidth: 115,
    alignItems: "center",
  },
  saveText: {
    color: "#fbf9f4",
    fontWeight: "800",
  },
  disabledButton: {
    opacity: 0.65,
  },
});
