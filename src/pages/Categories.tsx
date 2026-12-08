import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import {
  createCategory,
  deleteCategory,
  getCategories,
  updateCategory,
} from "../apis/api";

import { logout } from "../auth";

type Category = {
  id: string | number;
  name: string;
};

export default function Categories() {
  const [categories, setCategories] = useState<Category[]>([]);
  const [name, setName] = useState("");
  const [editingId, setEditingId] = useState<string | number | null>(null);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | number | null>(null);

  // -----------------------------------------------
  // LOAD CATEGORIES
  // -----------------------------------------------

  const loadCategories = useCallback(async () => {
    try {
      const data = await getCategories();
      setCategories(Array.isArray(data) ? data : []);
    } catch (error: any) {
      console.error("Load categories error:", error);

      if (error?.response?.status === 401) {
        await logout();
        return;
      }

      Alert.alert("Error", "Unable to load categories.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadCategories();
  }, [loadCategories]);

  // -----------------------------------------------
  // SAVE CATEGORY
  // -----------------------------------------------

  const handleSave = async () => {
    const trimmedName = name.trim();

    if (!trimmedName) {
      Alert.alert("Required", "Please enter a category name.");
      return;
    }

    if (saving) return;

    Keyboard.dismiss();
    setSaving(true);

    try {
      if (editingId !== null) {
        await updateCategory(editingId, {
          name: trimmedName,
        });
      } else {
        await createCategory({
          name: trimmedName,
        });
      }

      setName("");
      setEditingId(null);

      await loadCategories();

      Alert.alert(
        "Success",
        editingId !== null
          ? "Category updated successfully."
          : "Category added successfully.",
      );
    } catch (error: any) {
      console.error("Save category error:", error);

      if (error?.response?.status === 401) {
        await logout();
        return;
      }

      Alert.alert(
        "Error",
        error?.response?.data?.message || "Unable to save category.",
      );
    } finally {
      setSaving(false);
    }
  };

  // -----------------------------------------------
  // EDIT CATEGORY
  // -----------------------------------------------

  const handleEdit = (category: Category) => {
    setName(category.name);
    setEditingId(category.id);
  };

  // -----------------------------------------------
  // CANCEL EDIT
  // -----------------------------------------------

  const handleCancel = () => {
    setName("");
    setEditingId(null);
    Keyboard.dismiss();
  };

  // -----------------------------------------------
  // DELETE CATEGORY
  // -----------------------------------------------

  const handleDelete = (id: string | number) => {
    Alert.alert(
      "Delete Category",
      "Are you sure you want to delete this category?",
      [
        {
          text: "Cancel",
          style: "cancel",
        },
        {
          text: "Delete",
          style: "destructive",
          onPress: () => confirmDelete(id),
        },
      ],
    );
  };

  const confirmDelete = async (id: string | number) => {
    if (deletingId !== null) return;

    setDeletingId(id);

    try {
      await deleteCategory(id);
      await loadCategories();

      if (editingId === id) {
        handleCancel();
      }

      Alert.alert("Success", "Category deleted successfully.");
    } catch (error: any) {
      console.error("Delete category error:", error);

      if (error?.response?.status === 401) {
        await logout();
        return;
      }

      Alert.alert(
        "Error",
        error?.response?.data?.message || "Unable to delete category.",
      );
    } finally {
      setDeletingId(null);
    }
  };

  // -----------------------------------------------
  // CATEGORY ROW
  // -----------------------------------------------

  const renderCategory = ({
    item,
    index,
  }: {
    item: Category;
    index: number;
  }) => {
    const isDeleting = deletingId === item.id;

    return (
      <View style={styles.categoryRow}>
        <Text style={styles.categoryNumber}>{index + 1}</Text>

        <View style={styles.categoryNameContainer}>
          <Text style={styles.categoryName}>{item.name}</Text>
        </View>

        <View style={styles.actions}>
          <TouchableOpacity
            style={styles.editButton}
            onPress={() => handleEdit(item)}
            disabled={isDeleting}
          >
            <Text style={styles.editButtonText}>Edit</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.deleteButton, isDeleting && styles.disabledButton]}
            onPress={() => handleDelete(item.id)}
            disabled={isDeleting}
          >
            {isDeleting ? (
              <ActivityIndicator size="small" color="#c43f1a" />
            ) : (
              <Text style={styles.deleteButtonText}>Delete</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  // -----------------------------------------------
  // MAIN SCREEN
  // -----------------------------------------------

  return (
    <View style={styles.screen}>
      <FlatList
        data={categories}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderCategory}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.listContent}
        ListHeaderComponent={
          <View>
            <View style={styles.header}>
              <Text style={styles.eyebrow}>● MENU MANAGEMENT</Text>

              <Text style={styles.title}>Categories</Text>

              <Text style={styles.subtitle}>
                Organize your restaurant menu into categories.
              </Text>
            </View>

            {/* ADD / EDIT FORM */}

            <View style={styles.formCard}>
              <Text style={styles.formTitle}>
                {editingId !== null ? "Edit Category" : "Add New Category"}
              </Text>

              <Text style={styles.label}>Category Name</Text>

              <TextInput
                style={styles.input}
                placeholder="Enter category name"
                placeholderTextColor="#a49c8d"
                value={name}
                onChangeText={setName}
                autoCapitalize="words"
                returnKeyType="done"
                onSubmitEditing={handleSave}
                editable={!saving}
              />

              <View style={styles.formActions}>
                <TouchableOpacity
                  style={[styles.saveButton, saving && styles.disabledButton]}
                  onPress={handleSave}
                  disabled={saving}
                >
                  {saving ? (
                    <ActivityIndicator color="#fffdf8" />
                  ) : (
                    <Text style={styles.saveButtonText}>
                      {editingId !== null ? "Update" : "Add Category"}
                    </Text>
                  )}
                </TouchableOpacity>

                {editingId !== null && (
                  <TouchableOpacity
                    style={styles.cancelButton}
                    onPress={handleCancel}
                    disabled={saving}
                  >
                    <Text style={styles.cancelButtonText}>Cancel</Text>
                  </TouchableOpacity>
                )}
              </View>
            </View>

            {/* CATEGORY LIST HEADER */}

            <View style={styles.listHeader}>
              <View>
                <Text style={styles.listTitle}>All Categories</Text>

                <Text style={styles.listSubtitle}>
                  {categories.length}{" "}
                  {categories.length === 1 ? "category" : "categories"}
                </Text>
              </View>

              <TouchableOpacity
                style={styles.refreshButton}
                onPress={() => {
                  setLoading(true);
                  loadCategories();
                }}
              >
                <Text style={styles.refreshText}>Refresh</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.tableHeader}>
              <Text style={[styles.tableHeading, styles.numberColumn]}>#</Text>

              <Text style={[styles.tableHeading, styles.nameColumn]}>NAME</Text>

              <Text style={[styles.tableHeading, styles.actionColumn]}>
                ACTIONS
              </Text>
            </View>
          </View>
        }
        ListEmptyComponent={
          loading ? (
            <View style={styles.emptyContainer}>
              <ActivityIndicator size="large" color="#e4572e" />
              <Text style={styles.emptyText}>Loading categories...</Text>
            </View>
          ) : (
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyIcon}>▤</Text>
              <Text style={styles.emptyTitle}>No categories found</Text>
              <Text style={styles.emptyText}>
                Add your first category using the form above.
              </Text>
            </View>
          )
        }
        ListFooterComponent={
          categories.length > 0 ? (
            <Text style={styles.footer}>End of categories</Text>
          ) : null
        }
      />
    </View>
  );
}

// -----------------------------------------------
// STYLES
// -----------------------------------------------

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#f2ede1",
  },
  listContent: {
    padding: 18,
    paddingBottom: 40,
  },
  header: {
    marginBottom: 22,
  },
  eyebrow: {
    color: "#e4572e",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 2,
    marginBottom: 8,
  },
  title: {
    color: "#1c1a17",
    fontSize: 30,
    fontWeight: "900",
  },
  subtitle: {
    color: "#6b6459",
    fontSize: 13,
    marginTop: 6,
    lineHeight: 19,
  },
  formCard: {
    backgroundColor: "#fffdf8",
    borderWidth: 1,
    borderColor: "#ddd4c2",
    borderRadius: 12,
    padding: 17,
    marginBottom: 25,
    elevation: 2,
  },
  formTitle: {
    color: "#1c1a17",
    fontSize: 18,
    fontWeight: "800",
    marginBottom: 18,
  },
  label: {
    color: "#6b6459",
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 7,
  },
  input: {
    height: 48,
    backgroundColor: "#fbf9f4",
    borderWidth: 1,
    borderColor: "#ddd4c2",
    borderRadius: 8,
    paddingHorizontal: 13,
    color: "#1c1a17",
    fontSize: 14,
  },
  formActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 16,
  },
  saveButton: {
    flex: 1,
    minHeight: 46,
    backgroundColor: "#e4572e",
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
  },
  saveButtonText: {
    color: "#fffdf8",
    fontSize: 13,
    fontWeight: "800",
  },
  cancelButton: {
    minHeight: 46,
    paddingHorizontal: 18,
    backgroundColor: "#fffdf8",
    borderWidth: 1,
    borderColor: "#ddd4c2",
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  cancelButtonText: {
    color: "#1c1a17",
    fontSize: 13,
    fontWeight: "700",
  },
  disabledButton: {
    opacity: 0.55,
  },
  listHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 13,
  },
  listTitle: {
    color: "#1c1a17",
    fontSize: 19,
    fontWeight: "900",
  },
  listSubtitle: {
    color: "#6b6459",
    fontSize: 12,
    marginTop: 4,
  },
  refreshButton: {
    backgroundColor: "#fffdf8",
    borderWidth: 1,
    borderColor: "#ddd4c2",
    borderRadius: 7,
    paddingHorizontal: 13,
    paddingVertical: 9,
  },
  refreshText: {
    color: "#1c1a17",
    fontSize: 12,
    fontWeight: "700",
  },
  tableHeader: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#e8e1d4",
    borderTopLeftRadius: 9,
    borderTopRightRadius: 9,
    paddingVertical: 13,
    paddingHorizontal: 12,
  },
  tableHeading: {
    color: "#6b6459",
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.7,
  },
  numberColumn: {
    width: 30,
  },
  nameColumn: {
    flex: 1,
  },
  actionColumn: {
    width: 125,
    textAlign: "center",
  },
  categoryRow: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#fffdf8",
    borderTopWidth: 1,
    borderTopColor: "#ddd4c2",
    paddingVertical: 13,
    paddingHorizontal: 12,
  },
  categoryNumber: {
    width: 30,
    color: "#6b6459",
    fontSize: 13,
  },
  categoryNameContainer: {
    flex: 1,
    paddingRight: 5,
  },
  categoryName: {
    color: "#1c1a17",
    fontSize: 13,
    fontWeight: "600",
  },
  actions: {
    width: 125,
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: 6,
  },
  editButton: {
    backgroundColor: "#f2ede1",
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  editButtonText: {
    color: "#1c1a17",
    fontSize: 11,
    fontWeight: "700",
  },
  deleteButton: {
    backgroundColor: "#fdece6",
    borderRadius: 6,
    minWidth: 54,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 8,
    paddingVertical: 8,
  },
  deleteButtonText: {
    color: "#c43f1a",
    fontSize: 11,
    fontWeight: "700",
  },
  emptyContainer: {
    backgroundColor: "#fffdf8",
    borderWidth: 1,
    borderTopWidth: 0,
    borderColor: "#ddd4c2",
    alignItems: "center",
    padding: 30,
  },
  emptyIcon: {
    color: "#a49c8d",
    fontSize: 30,
    marginBottom: 8,
  },
  emptyTitle: {
    color: "#1c1a17",
    fontSize: 15,
    fontWeight: "800",
  },
  emptyText: {
    color: "#a49c8d",
    fontSize: 12,
    marginTop: 7,
    textAlign: "center",
  },
  footer: {
    color: "#a49c8d",
    fontSize: 11,
    textAlign: "center",
    paddingVertical: 18,
  },
});
