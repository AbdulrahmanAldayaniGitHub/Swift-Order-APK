import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";

import {
  createMenuItem,
  deleteMenuItem,
  getCategories,
  getMenuItemImage,
  getMenuItems,
  updateMenuItem,
} from "../apis/api";

const IMAGE_MAX_SIDE = 800;
const IMAGE_MAX_BYTES = 100 * 1024;

type Category = {
  id: string | number;
  name: string;
};

type MenuItem = {
  id: string | number;
  name: string;
  description?: string;
  price: number;
  costPrice?: number;
  category?: Category | null;
  available: boolean;
};

type FormData = {
  name: string;
  description: string;
  price: string;
  costPrice: string;
  categoryId: string;
  available: boolean;
};

type UploadImage = {
  uri: string;
  name: string;
  type: string;
  size?: number;
};

const EMPTY_FORM: FormData = {
  name: "",
  description: "",
  price: "",
  costPrice: "",
  categoryId: "",
  available: true,
};

const formatCurrency = (value: number | string) =>
  `₹${Number(value || 0).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

async function compressImage(uri: string): Promise<UploadImage> {
  let width = IMAGE_MAX_SIDE;
  let height = IMAGE_MAX_SIDE;
  let quality = 0.85;
  let resultUri = uri;
  let resultSize = 0;

  for (let attempt = 0; attempt < 12; attempt++) {
    const result = await ImageManipulator.manipulateAsync(
      uri,
      [{ resize: { width, height } }],
      {
        compress: quality,
        format: ImageManipulator.SaveFormat.JPEG,
      },
    );

    resultUri = result.uri;

    const response = await fetch(resultUri);
    const blob = await response.blob();
    resultSize = blob.size;

    if (resultSize <= IMAGE_MAX_BYTES) {
      return {
        uri: resultUri,
        name: "menu-item.jpg",
        type: "image/jpeg",
        size: resultSize,
      };
    }

    if (quality > 0.55) {
      quality -= 0.1;
    } else {
      width = Math.max(200, Math.round(width * 0.85));
      height = Math.max(200, Math.round(height * 0.85));
    }
  }

  throw new Error(
    "Image could not be compressed below 100 KB. Please select a smaller image.",
  );
}

const formatKb = (bytes: number) =>
  `${Math.max(1, Math.round(bytes / 1024))} KB`;

export default function MenuManagement() {
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);

  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  const [showModal, setShowModal] = useState(false);
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);

  const [formData, setFormData] = useState<FormData>(EMPTY_FORM);

  const [imageFile, setImageFile] = useState<UploadImage | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(null);
  const [compressing, setCompressing] = useState(false);
  const [imageInfo, setImageInfo] = useState("");

  const [itemImages, setItemImages] = useState<Record<string, string>>({});
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  const loadMenuItems = useCallback(async () => {
    setLoading(true);
    try {
      const response = await getMenuItems();
      const data = Array.isArray(response) ? response : response?.data;
      const items: MenuItem[] = Array.isArray(data) ? data : [];

      setMenuItems(items);

      const imageEntries = await Promise.all(
        items.map(async (item) => {
          const key = String(item.id);

          try {
            const imageUri = await getMenuItemImage(item.id);
            return [key, imageUri] as const;
          } catch (error) {
            console.warn(`Image unavailable for ${key}:`, error);
            return [key, null] as const;
          }
        }),
      );

      const nextImages: Record<string, string> = {};
      const nextFailures: Record<string, boolean> = {};

      imageEntries.forEach(([key, uri]) => {
        if (uri) {
          nextImages[key] = uri;
        } else {
          nextFailures[key] = true;
        }
      });

      setItemImages(nextImages);
      setFailedImages(nextFailures);
    } catch (error) {
      console.error("Error loading menu items:", error);
      Alert.alert("Error", "Unable to load menu items.");
    } finally {
      setLoading(false);
    }
  }, []);

  const loadCategories = useCallback(async () => {
    try {
      const response = await getCategories();
      const data = Array.isArray(response) ? response : response?.data;

      setCategories(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Error loading categories:", error);
      Alert.alert("Error", "Unable to load categories.");
    }
  }, []);

  useEffect(() => {
    loadMenuItems();
    loadCategories();
  }, [loadMenuItems, loadCategories]);

  const updateForm = (field: keyof FormData, value: string | boolean) => {
    setFormData((previous) => ({
      ...previous,
      [field]: value,
    }));
  };

  const openAddModal = () => {
    setEditingItem(null);
    setFormData(EMPTY_FORM);
    setImageFile(null);
    setImagePreview(null);
    setImageInfo("");
    setShowModal(true);
  };

  const handleEdit = (item: MenuItem) => {
    setEditingItem(item);

    setFormData({
      name: item.name || "",
      description: item.description || "",
      price: String(item.price ?? ""),
      costPrice: String(item.costPrice ?? ""),
      categoryId: item.category?.id ? String(item.category.id) : "",
      available: item.available ?? true,
    });

    setImageFile(null);
    setImageInfo("");
    setImagePreview(itemImages[String(item.id)] || null);
    setShowModal(true);
  };

  const closeModal = () => {
    if (saving || compressing) return;

    setShowModal(false);
    setEditingItem(null);
    setFormData(EMPTY_FORM);
    setImageFile(null);
    setImagePreview(null);
    setImageInfo("");
  };

  const handleImagePick = async () => {
    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert(
          "Permission required",
          "Please allow photo library access to upload menu images.",
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        quality: 1,
      });

      if (result.canceled || !result.assets?.length) return;

      const asset = result.assets[0];

      setCompressing(true);
      setImageInfo("");

      const compressed = await compressImage(asset.uri);

      setImageFile(compressed);
      setImagePreview(compressed.uri);

      const originalSize = asset.fileSize || 0;
      const compressedSize = compressed.size || 0;

      setImageInfo(
        originalSize
          ? `${formatKb(originalSize)} → ${formatKb(compressedSize)}`
          : `Compressed to ${formatKb(compressedSize)}`,
      );
    } catch (error: any) {
      console.error("Image selection error:", error);

      Alert.alert("Image error", error?.message || "Unable to use this image.");

      setImageFile(null);
      setImagePreview(null);
      setImageInfo("");
    } finally {
      setCompressing(false);
    }
  };

  const handleRemoveImage = () => {
    setImageFile(null);
    setImagePreview(null);
    setImageInfo("");
  };

  const handleDelete = (id: string | number) => {
    Alert.alert(
      "Delete Menu Item",
      "Are you sure you want to delete this menu item?",
      [
        { text: "Cancel", style: "cancel" },
        {
          text: "Delete",
          style: "destructive",
          onPress: async () => {
            try {
              const response = await deleteMenuItem(id);

              Alert.alert(
                "Success",
                typeof response === "string"
                  ? response
                  : "Item deleted successfully.",
              );

              setItemImages({});
              setFailedImages({});
              await loadMenuItems();
            } catch (error) {
              console.error("Error deleting item:", error);
              Alert.alert(
                "Delete failed",
                "Failed to delete item. It may be linked to existing orders.",
              );
            }
          },
        },
      ],
    );
  };

  const handleSubmit = async () => {
    const name = formData.name.trim();
    const price = Number(formData.price);
    const costPrice = Number(formData.costPrice || 0);

    if (!name) {
      Alert.alert("Validation", "Please enter the item name.");
      return;
    }

    if (!formData.price.trim() || !Number.isFinite(price) || price < 0) {
      Alert.alert("Validation", "Please enter a valid selling price.");
      return;
    }

    if (!Number.isFinite(costPrice) || costPrice < 0) {
      Alert.alert("Validation", "Please enter a valid cost price.");
      return;
    }

    const itemData = {
      name,
      description: formData.description.trim(),
      price,
      costPrice,
      categoryId: formData.categoryId || null,
      available: formData.available,
    };

    setSaving(true);

    try {
      if (editingItem) {
        await updateMenuItem(editingItem.id, itemData, imageFile);
      } else {
        await createMenuItem(itemData, imageFile);
      }

      setShowModal(false);
      setEditingItem(null);
      setFormData(EMPTY_FORM);
      setImageFile(null);
      setImagePreview(null);
      setImageInfo("");

      setItemImages({});
      setFailedImages({});

      await loadMenuItems();

      Alert.alert(
        "Success",
        editingItem
          ? "Menu item updated successfully."
          : "Menu item added successfully.",
      );
    } catch (error) {
      console.error("Error saving item:", error);
      Alert.alert("Error", "Unable to save menu item.");
    } finally {
      setSaving(false);
    }
  };

  const renderMenuItem = ({ item }: { item: MenuItem }) => {
    const key = String(item.id);
    const imageUri = itemImages[key];
    const imageFailed = failedImages[key];

    return (
      <View style={styles.menuCard}>
        <View style={styles.imageContainer}>
          {!imageFailed && imageUri ? (
            <Image
              source={{ uri: imageUri }}
              style={styles.menuImage}
              resizeMode="contain"
              onError={() =>
                setFailedImages((previous) => ({
                  ...previous,
                  [key]: true,
                }))
              }
            />
          ) : (
            <View style={styles.noImage}>
              <Text style={styles.noImageSteam}>〰 〰 〰</Text>
              <Text style={styles.noImageIcon}>♨</Text>
              <Text style={styles.noImagePlate}>━━━━━━</Text>
              <Text style={styles.noImageText}>SWIFTORDER</Text>
            </View>
          )}
        </View>

        <View style={styles.cardContent}>
          <Text style={styles.itemName}>{item.name}</Text>

          {!!item.description && (
            <Text style={styles.itemDescription} numberOfLines={2}>
              {item.description}
            </Text>
          )}

          <View style={styles.priceRow}>
            <Text style={styles.itemPrice}>{formatCurrency(item.price)}</Text>

            <View
              style={[
                styles.statusBadge,
                item.available
                  ? styles.availableBadge
                  : styles.unavailableBadge,
              ]}
            >
              <Text
                style={[
                  styles.statusText,
                  item.available
                    ? styles.availableText
                    : styles.unavailableText,
                ]}
              >
                {item.available ? "Available" : "Unavailable"}
              </Text>
            </View>
          </View>

          <Text style={styles.categoryText}>
            {item.category?.name || "No category"}
          </Text>

          <View style={styles.cardActions}>
            <TouchableOpacity
              style={styles.editButton}
              onPress={() => handleEdit(item)}
            >
              <Text style={styles.editButtonText}>Edit</Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.deleteButton}
              onPress={() => handleDelete(item.id)}
            >
              <Text style={styles.deleteButtonText}>Delete</Text>
            </TouchableOpacity>
          </View>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.pageTitle}>Menu Items</Text>
          <Text style={styles.pageSubtitle}>Manage your restaurant menu</Text>
        </View>

        <TouchableOpacity
          style={styles.addButton}
          onPress={openAddModal}
          activeOpacity={0.85}
        >
          <Text style={styles.addButtonText}>+ Add Item</Text>
        </TouchableOpacity>
      </View>

      {loading && menuItems.length === 0 ? (
        <View style={styles.centerContent}>
          <ActivityIndicator size="large" color="#e4572e" />
          <Text style={styles.loadingText}>Loading menu items...</Text>
        </View>
      ) : (
        <FlatList
          data={menuItems}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderMenuItem}
          numColumns={2}
          columnWrapperStyle={styles.columnWrapper}
          contentContainerStyle={styles.listContent}
          refreshing={loading}
          onRefresh={loadMenuItems}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyIcon}>♨</Text>
              <Text style={styles.emptyTitle}>No Menu Items Yet</Text>
              <Text style={styles.emptySubtitle}>
                Add your first menu item to get started.
              </Text>
              <TouchableOpacity style={styles.addButton} onPress={openAddModal}>
                <Text style={styles.addButtonText}>+ Add Item</Text>
              </TouchableOpacity>
            </View>
          }
        />
      )}

      {/* Add / Edit Modal */}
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
                  {editingItem ? "Edit Item" : "Add New Item"}
                </Text>
                <Text style={styles.modalSubtitle}>
                  Enter your menu item details
                </Text>
              </View>

              <TouchableOpacity
                onPress={closeModal}
                disabled={saving || compressing}
                style={styles.closeButton}
              >
                <Text style={styles.closeButtonText}>×</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
            >
              <Text style={styles.inputLabel}>Item Name *</Text>
              <TextInput
                style={styles.input}
                placeholder="Enter item name"
                placeholderTextColor="#a49c8d"
                value={formData.name}
                onChangeText={(value) => updateForm("name", value)}
                editable={!saving}
              />

              <Text style={styles.inputLabel}>Description</Text>
              <TextInput
                style={[styles.input, styles.descriptionInput]}
                placeholder="Enter item description"
                placeholderTextColor="#a49c8d"
                value={formData.description}
                onChangeText={(value) => updateForm("description", value)}
                multiline
                textAlignVertical="top"
                editable={!saving}
              />

              <Text style={styles.inputLabel}>Selling Price (₹) *</Text>
              <TextInput
                style={styles.input}
                placeholder="Enter selling price"
                placeholderTextColor="#a49c8d"
                value={formData.price}
                onChangeText={(value) => updateForm("price", value)}
                keyboardType="decimal-pad"
                editable={!saving}
              />

              <Text style={styles.inputLabel}>Cost Price (₹) *</Text>
              <TextInput
                style={styles.input}
                placeholder="Enter cost price"
                placeholderTextColor="#a49c8d"
                value={formData.costPrice}
                onChangeText={(value) => updateForm("costPrice", value)}
                keyboardType="decimal-pad"
                editable={!saving}
              />

              <Text style={styles.inputLabel}>Category</Text>

              <View style={styles.categoryList}>
                <TouchableOpacity
                  style={[
                    styles.categoryOption,
                    !formData.categoryId && styles.categorySelected,
                  ]}
                  onPress={() => updateForm("categoryId", "")}
                  disabled={saving}
                >
                  <Text
                    style={[
                      styles.categoryOptionText,
                      !formData.categoryId && styles.categorySelectedText,
                    ]}
                  >
                    No Category
                  </Text>
                </TouchableOpacity>

                {categories.map((category) => {
                  const selected = formData.categoryId === String(category.id);

                  return (
                    <TouchableOpacity
                      key={String(category.id)}
                      style={[
                        styles.categoryOption,
                        selected && styles.categorySelected,
                      ]}
                      onPress={() =>
                        updateForm("categoryId", String(category.id))
                      }
                      disabled={saving}
                    >
                      <Text
                        style={[
                          styles.categoryOptionText,
                          selected && styles.categorySelectedText,
                        ]}
                      >
                        {category.name}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </View>

              {/* Image upload */}
              <Text style={styles.inputLabel}>Item Image (Optional)</Text>

              <TouchableOpacity
                style={styles.imagePickerButton}
                onPress={handleImagePick}
                disabled={compressing || saving}
              >
                {compressing ? (
                  <ActivityIndicator color="#e4572e" />
                ) : (
                  <Text style={styles.imagePickerText}>
                    Choose Image from Gallery
                  </Text>
                )}
              </TouchableOpacity>

              <Text style={styles.imageHint}>
                PNG, JPG or WEBP images are converted to JPEG and compressed to
                approximately 100 KB or less.
              </Text>

              {imagePreview && (
                <View style={styles.previewContainer}>
                  <Image
                    source={{ uri: imagePreview }}
                    style={styles.previewImage}
                    resizeMode="contain"
                  />

                  <View style={styles.previewFooter}>
                    <Text style={styles.imageInfo}>
                      {imageInfo || "Image selected"}
                    </Text>

                    <TouchableOpacity onPress={handleRemoveImage}>
                      <Text style={styles.removeImageText}>Remove</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              )}

              {/* Availability */}
              <View style={styles.availabilityRow}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.availabilityTitle}>Available</Text>
                  <Text style={styles.availabilitySubtitle}>
                    Show this item as available for ordering
                  </Text>
                </View>

                <Switch
                  value={formData.available}
                  onValueChange={(value) => updateForm("available", value)}
                  trackColor={{
                    false: "#ddd4c2",
                    true: "#3f6b4f",
                  }}
                  thumbColor="#fffdf8"
                  disabled={saving}
                />
              </View>

              {/* Buttons */}
              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={styles.cancelButton}
                  onPress={closeModal}
                  disabled={saving || compressing}
                >
                  <Text style={styles.cancelButtonText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[
                    styles.saveButton,
                    (saving || compressing) && styles.disabledButton,
                  ]}
                  onPress={handleSubmit}
                  disabled={saving || compressing}
                >
                  {saving ? (
                    <ActivityIndicator color="#fffdf8" />
                  ) : (
                    <Text style={styles.saveButtonText}>
                      {editingItem ? "Update Item" : "Add Item"}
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
    padding: 14,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 18,
    gap: 10,
  },

  pageTitle: {
    fontSize: 29,
    fontWeight: "900",
    color: "#1c1a17",
  },

  pageSubtitle: {
    color: "#6b6459",
    fontSize: 12,
    marginTop: 3,
  },

  addButton: {
    backgroundColor: "#e4572e",
    borderRadius: 8,
    paddingHorizontal: 15,
    paddingVertical: 12,
    elevation: 3,
  },

  addButtonText: {
    color: "#fbf9f4",
    fontSize: 13,
    fontWeight: "800",
  },

  listContent: {
    paddingBottom: 30,
  },

  columnWrapper: {
    gap: 10,
  },

  menuCard: {
    flex: 1,
    backgroundColor: "#fffdf8",
    borderWidth: 1,
    borderColor: "#ddd4c2",
    borderRadius: 12,
    overflow: "hidden",
    marginBottom: 12,
    elevation: 2,
  },

  imageContainer: {
    height: 125,
    backgroundColor: "#f2ede1",
    justifyContent: "center",
    alignItems: "center",
  },

  menuImage: {
    width: "100%",
    height: "100%",
  },

  noImage: {
    width: "100%",
    height: "100%",
    justifyContent: "center",
    alignItems: "center",
    backgroundColor: "#f7f2e8",
  },

  noImageSteam: {
    color: "#ddd4c2",
    fontSize: 17,
    marginBottom: -4,
  },

  noImageIcon: {
    color: "#e4572e",
    fontSize: 38,
  },

  noImagePlate: {
    color: "#a49c8d",
    fontSize: 18,
    marginTop: -5,
  },

  noImageText: {
    color: "#a49c8d",
    fontSize: 8,
    fontWeight: "800",
    letterSpacing: 2,
    marginTop: 5,
  },

  cardContent: {
    padding: 11,
  },

  itemName: {
    color: "#1c1a17",
    fontSize: 15,
    fontWeight: "800",
  },

  itemDescription: {
    color: "#6b6459",
    fontSize: 11,
    marginTop: 5,
    minHeight: 27,
  },

  priceRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 12,
    gap: 5,
  },

  itemPrice: {
    color: "#2d4f39",
    fontSize: 15,
    fontWeight: "900",
    flexShrink: 1,
  },

  statusBadge: {
    paddingHorizontal: 7,
    paddingVertical: 5,
    borderRadius: 5,
  },

  availableBadge: {
    backgroundColor: "#eaf3ee",
  },

  unavailableBadge: {
    backgroundColor: "#fdece6",
  },

  statusText: {
    fontSize: 9,
    fontWeight: "800",
  },

  availableText: {
    color: "#2d4f39",
  },

  unavailableText: {
    color: "#c43f1a",
  },

  categoryText: {
    color: "#a49c8d",
    fontSize: 10,
    marginTop: 8,
  },

  cardActions: {
    flexDirection: "row",
    gap: 7,
    marginTop: 12,
  },

  editButton: {
    flex: 1,
    backgroundColor: "#f2ede1",
    paddingVertical: 9,
    borderRadius: 7,
    alignItems: "center",
  },

  editButtonText: {
    color: "#1c1a17",
    fontSize: 11,
    fontWeight: "800",
  },

  deleteButton: {
    flex: 1,
    backgroundColor: "#fdece6",
    paddingVertical: 9,
    borderRadius: 7,
    alignItems: "center",
  },

  deleteButtonText: {
    color: "#c43f1a",
    fontSize: 11,
    fontWeight: "800",
  },

  centerContent: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
  },

  loadingText: {
    color: "#6b6459",
    marginTop: 10,
  },

  emptyContainer: {
    alignItems: "center",
    paddingVertical: 60,
  },

  emptyIcon: {
    fontSize: 45,
    color: "#e4572e",
  },

  emptyTitle: {
    fontSize: 19,
    color: "#1c1a17",
    fontWeight: "900",
    marginTop: 12,
  },

  emptySubtitle: {
    color: "#6b6459",
    fontSize: 12,
    marginTop: 6,
    marginBottom: 18,
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(28,26,23,0.60)",
    justifyContent: "center",
    padding: 12,
  },

  modalCard: {
    backgroundColor: "#fffdf8",
    borderRadius: 14,
    padding: 18,
    maxHeight: "92%",
    borderWidth: 1,
    borderColor: "#ddd4c2",
  },

  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 15,
  },

  modalTitle: {
    color: "#1c1a17",
    fontSize: 23,
    fontWeight: "900",
  },

  modalSubtitle: {
    color: "#6b6459",
    fontSize: 11,
    marginTop: 3,
  },

  closeButton: {
    width: 34,
    height: 34,
    borderRadius: 8,
    backgroundColor: "#f2ede1",
    justifyContent: "center",
    alignItems: "center",
  },

  closeButtonText: {
    color: "#6b6459",
    fontSize: 25,
    lineHeight: 29,
  },

  inputLabel: {
    color: "#6b6459",
    fontSize: 12,
    fontWeight: "800",
    marginTop: 14,
    marginBottom: 7,
  },

  input: {
    borderWidth: 1,
    borderColor: "#ddd4c2",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 11,
    backgroundColor: "#fbf9f4",
    color: "#1c1a17",
    fontSize: 13,
  },

  descriptionInput: {
    minHeight: 75,
  },

  categoryList: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },

  categoryOption: {
    borderWidth: 1,
    borderColor: "#ddd4c2",
    backgroundColor: "#fbf9f4",
    borderRadius: 7,
    paddingHorizontal: 11,
    paddingVertical: 9,
  },

  categorySelected: {
    backgroundColor: "#e4572e",
    borderColor: "#e4572e",
  },

  categoryOptionText: {
    color: "#6b6459",
    fontSize: 11,
    fontWeight: "700",
  },

  categorySelectedText: {
    color: "#fffdf8",
  },

  imagePickerButton: {
    borderWidth: 1,
    borderColor: "#e4572e",
    borderStyle: "dashed",
    borderRadius: 8,
    padding: 15,
    alignItems: "center",
    backgroundColor: "#fff8f4",
  },

  imagePickerText: {
    color: "#c43f1a",
    fontSize: 12,
    fontWeight: "800",
  },

  imageHint: {
    color: "#a49c8d",
    fontSize: 10,
    marginTop: 7,
    lineHeight: 15,
  },

  previewContainer: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: "#ddd4c2",
    borderRadius: 8,
    overflow: "hidden",
  },

  previewImage: {
    width: "100%",
    height: 130,
    backgroundColor: "#f2ede1",
  },

  previewFooter: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 9,
  },

  imageInfo: {
    color: "#6b6459",
    fontSize: 10,
  },

  removeImageText: {
    color: "#c43f1a",
    fontSize: 11,
    fontWeight: "800",
  },

  availabilityRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 20,
    paddingVertical: 12,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: "#eee7da",
  },

  availabilityTitle: {
    color: "#1c1a17",
    fontSize: 13,
    fontWeight: "800",
  },

  availabilitySubtitle: {
    color: "#6b6459",
    fontSize: 10,
    marginTop: 3,
  },

  modalActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 22,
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
    fontSize: 12,
    fontWeight: "800",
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
    fontSize: 12,
    fontWeight: "900",
  },

  disabledButton: {
    opacity: 0.6,
  },
});

// import { useCallback, useEffect, useState } from "react";
// import {
//   ActivityIndicator,
//   Alert,
//   FlatList,
//   Image,
//   KeyboardAvoidingView,
//   Modal,
//   Platform,
//   ScrollView,
//   StyleSheet,
//   Switch,
//   Text,
//   TextInput,
//   TouchableOpacity,
//   View,
// } from "react-native";

// import * as ImageManipulator from "expo-image-manipulator";
// import * as ImagePicker from "expo-image-picker";

// import {
//   createMenuItem,
//   deleteMenuItem,
//   getCategories,
//   getMenuItems,
//   updateMenuItem
// } from "../apis/api";

// const API_BASE_URL =
//   process.env.EXPO_PUBLIC_API_URL || "http://192.168.0.100:8080";

// const IMAGE_MAX_SIDE = 800;
// const IMAGE_MAX_BYTES = 100 * 1024;
// const [itemImages, setItemImages] = useState<Record<string, string>>({});

// type Category = {
//   id: string | number;
//   name: string;
// };

// type MenuItem = {
//   id: string | number;
//   name: string;
//   description?: string;
//   price: number;
//   costPrice?: number;
//   category?: Category | null;
//   available: boolean;
// };

// type FormData = {
//   name: string;
//   description: string;
//   price: string;
//   costPrice: string;
//   categoryId: string;
//   available: boolean;
// };

// type UploadImage = {
//   uri: string;
//   name: string;
//   type: string;
//   size?: number;
// };

// const EMPTY_FORM: FormData = {
//   name: "",
//   description: "",
//   price: "",
//   costPrice: "",
//   categoryId: "",
//   available: true,
// };

// const formatCurrency = (value: number | string) =>
//   `₹${Number(value || 0).toLocaleString("en-IN", {
//     minimumFractionDigits: 2,
//     maximumFractionDigits: 2,
//   })}`;

// async function compressImage(uri: string): Promise<UploadImage> {
//   let width = 800;
//   let height = 800;
//   let quality = 0.85;
//   let resultUri = uri;
//   let resultSize = 0;

//   for (let attempt = 0; attempt < 12; attempt++) {
//     const result = await ImageManipulator.manipulateAsync(
//       uri,
//       [{ resize: { width, height } }],
//       {
//         compress: quality,
//         format: ImageManipulator.SaveFormat.JPEG,
//       },
//     );

//     resultUri = result.uri;

//     const response = await fetch(resultUri);
//     const blob = await response.blob();
//     resultSize = blob.size;

//     if (resultSize <= IMAGE_MAX_BYTES) {
//       return {
//         uri: resultUri,
//         name: "menu-item.jpg",
//         type: "image/jpeg",
//         size: resultSize,
//       };
//     }

//     if (quality > 0.55) {
//       quality -= 0.1;
//     } else {
//       width = Math.max(200, Math.round(width * 0.85));
//       height = Math.max(200, Math.round(height * 0.85));
//     }
//   }

//   throw new Error(
//     "Image could not be compressed below 100 KB. Please select a smaller image.",
//   );
// }

// const formatKb = (bytes: number) =>
//   `${Math.max(1, Math.round(bytes / 1024))} KB`;

// export default function MenuManagement() {
//   const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
//   const [categories, setCategories] = useState<Category[]>([]);

//   const [loading, setLoading] = useState(false);
//   const [saving, setSaving] = useState(false);

//   const [showModal, setShowModal] = useState(false);
//   const [editingItem, setEditingItem] = useState<MenuItem | null>(null);

//   const [formData, setFormData] = useState<FormData>(EMPTY_FORM);

//   const [imageFile, setImageFile] = useState<UploadImage | null>(null);
//   const [imagePreview, setImagePreview] = useState<string | null>(null);
//   const [compressing, setCompressing] = useState(false);
//   const [imageInfo, setImageInfo] = useState("");

//   const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
//   const [imageVersion, setImageVersion] = useState(Date.now());

//  const response = await getMenuItems();
// const data = Array.isArray(response) ? response : response?.data;
// const items: MenuItem[] = Array.isArray(data) ? data : [];

// setMenuItems(items);

// const imageEntries = await Promise.all(
//   items.map(async (item) => {
//     const key = String(item.id);

//     try {
//       const imageUri = await getMenuItemImage(item.id);
//       return [key, imageUri] as const;
//     } catch (error) {
//       console.warn(`Image unavailable for ${key}:`, error);
//       return [key, null] as const;
//     }
//   })
// );

// const nextImages: Record<string, string> = {};
// const nextFailures: Record<string, boolean> = {};

// imageEntries.forEach(([key, uri]) => {
//   if (uri) {
//     nextImages[key] = uri;
//   } else {
//     nextFailures[key] = true;
//   }
// });

// setItemImages(nextImages);
// setFailedImages(nextFailures);

//   const loadCategories = useCallback(async () => {
//     try {
//       const response = await getCategories();
//       const data = Array.isArray(response) ? response : response?.data;

//       setCategories(Array.isArray(data) ? data : []);
//     } catch (error) {
//       console.error("Error loading categories:", error);
//       Alert.alert("Error", "Unable to load categories.");
//     }
//   }, []);

//   useEffect(() => {
//     loadMenuItems();
//     loadCategories();
//   }, [loadMenuItems, loadCategories]);

//   const updateForm = (field: keyof FormData, value: string | boolean) => {
//     setFormData((previous) => ({
//       ...previous,
//       [field]: value,
//     }));
//   };

//   const getItemImageSrc = (item: MenuItem) =>
//     `${API_BASE_URL}/api/menu-items/${item.id}/image?v=${imageVersion}`;

//   const openAddModal = () => {
//     setEditingItem(null);
//     setFormData(EMPTY_FORM);
//     setImageFile(null);
//     setImagePreview(null);
//     setImageInfo("");
//     setShowModal(true);
//   };

//   const handleEdit = (item: MenuItem) => {
//     setEditingItem(item);

//     setFormData({
//       name: item.name || "",
//       description: item.description || "",
//       price: String(item.price ?? ""),
//       costPrice: String(item.costPrice ?? ""),
//       categoryId: item.category?.id ? String(item.category.id) : "",
//       available: item.available ?? true,
//     });

//     setImageFile(null);
//     setImageInfo("");
//     setImagePreview(getItemImageSrc(item));
//     setShowModal(true);
//   };

//   const closeModal = () => {
//     if (saving || compressing) return;

//     setShowModal(false);
//     setEditingItem(null);
//     setFormData(EMPTY_FORM);
//     setImageFile(null);
//     setImagePreview(null);
//     setImageInfo("");
//   };

//   const handleImagePick = async () => {
//     try {
//       const permission =
//         await ImagePicker.requestMediaLibraryPermissionsAsync();

//       if (!permission.granted) {
//         Alert.alert(
//           "Permission required",
//           "Please allow photo library access to upload menu images.",
//         );
//         return;
//       }

//       const result = await ImagePicker.launchImageLibraryAsync({
//         mediaTypes: ["images"],
//         allowsEditing: true,
//         quality: 1,
//       });

//       if (result.canceled || !result.assets?.length) return;

//       const asset = result.assets[0];

//       setCompressing(true);
//       setImageInfo("");

//       const compressed = await compressImage(asset.uri);

//       setImageFile(compressed);
//       setImagePreview(compressed.uri);

//       const originalSize = asset.fileSize || 0;
//       const compressedSize = compressed.size || 0;

//       setImageInfo(
//         originalSize
//           ? `${formatKb(originalSize)} → ${formatKb(compressedSize)}`
//           : `Compressed to ${formatKb(compressedSize)}`,
//       );
//     } catch (error: any) {
//       console.error("Image selection error:", error);

//       Alert.alert("Image error", error?.message || "Unable to use this image.");

//       setImageFile(null);
//       setImagePreview(null);
//       setImageInfo("");
//     } finally {
//       setCompressing(false);
//     }
//   };

//   const handleRemoveImage = () => {
//     setImageFile(null);
//     setImagePreview(null);
//     setImageInfo("");
//   };

//   const handleDelete = (id: string | number) => {
//     Alert.alert(
//       "Delete Menu Item",
//       "Are you sure you want to delete this menu item?",
//       [
//         { text: "Cancel", style: "cancel" },
//         {
//           text: "Delete",
//           style: "destructive",
//           onPress: async () => {
//             try {
//               const response = await deleteMenuItem(id);

//               Alert.alert(
//                 "Success",
//                 typeof response === "string"
//                   ? response
//                   : "Item deleted successfully.",
//               );

//               await loadMenuItems();
//             } catch (error) {
//               console.error("Error deleting item:", error);
//               Alert.alert(
//                 "Delete failed",
//                 "Failed to delete item. It may be linked to existing orders.",
//               );
//             }
//           },
//         },
//       ],
//     );
//   };

//   const handleSubmit = async () => {
//     const name = formData.name.trim();
//     const price = Number(formData.price);
//     const costPrice = Number(formData.costPrice || 0);

//     if (!name) {
//       Alert.alert("Validation", "Please enter the item name.");
//       return;
//     }

//     if (!formData.price.trim() || !Number.isFinite(price) || price < 0) {
//       Alert.alert("Validation", "Please enter a valid selling price.");
//       return;
//     }

//     if (!Number.isFinite(costPrice) || costPrice < 0) {
//       Alert.alert("Validation", "Please enter a valid cost price.");
//       return;
//     }

//     const itemData = {
//       name,
//       description: formData.description.trim(),
//       price,
//       costPrice,
//       categoryId: formData.categoryId || null,
//       available: formData.available,
//     };

//     setSaving(true);

//     try {
//       if (editingItem) {
//         await updateMenuItem(editingItem.id, itemData, imageFile);
//       } else {
//         await createMenuItem(itemData, imageFile);
//       }

//       setShowModal(false);
//       setEditingItem(null);
//       setFormData(EMPTY_FORM);
//       setImageFile(null);
//       setImagePreview(null);
//       setImageInfo("");

//       setFailedImages({});
//       setImageVersion(Date.now());

//       await loadMenuItems();

//       Alert.alert(
//         "Success",
//         editingItem
//           ? "Menu item updated successfully."
//           : "Menu item added successfully.",
//       );
//     } catch (error) {
//       console.error("Error saving item:", error);
//       Alert.alert("Error", "Unable to save menu item.");
//     } finally {
//       setSaving(false);
//     }
//   };

//   const renderMenuItem = ({ item }: { item: MenuItem }) => {
//     const imageFailed = failedImages[String(item.id)];

//     return (
//       <View style={styles.menuCard}>
//         <View style={styles.imageContainer}>
//           {!imageFailed ? (
//             <Image
//               source={{ uri: getItemImageSrc(item) }}
//               style={styles.menuImage}
//               resizeMode="contain"
//               onError={() =>
//                 setFailedImages((previous) => ({
//                   ...previous,
//                   [String(item.id)]: true,
//                 }))
//               }
//             />
//           ) : (
//             <View style={styles.noImage}>
//               <Text style={styles.noImageSteam}>〰 〰 〰</Text>
//               <Text style={styles.noImageIcon}>♨</Text>
//               <Text style={styles.noImagePlate}>━━━━━━</Text>
//               <Text style={styles.noImageText}>SWIFTORDER</Text>
//             </View>
//           )}
//         </View>

//         <View style={styles.cardContent}>
//           <Text style={styles.itemName}>{item.name}</Text>

//           {!!item.description && (
//             <Text style={styles.itemDescription} numberOfLines={2}>
//               {item.description}
//             </Text>
//           )}

//           <View style={styles.priceRow}>
//             <Text style={styles.itemPrice}>{formatCurrency(item.price)}</Text>

//             <View
//               style={[
//                 styles.statusBadge,
//                 item.available
//                   ? styles.availableBadge
//                   : styles.unavailableBadge,
//               ]}
//             >
//               <Text
//                 style={[
//                   styles.statusText,
//                   item.available
//                     ? styles.availableText
//                     : styles.unavailableText,
//                 ]}
//               >
//                 {item.available ? "Available" : "Unavailable"}
//               </Text>
//             </View>
//           </View>

//           <Text style={styles.categoryText}>
//             {item.category?.name || "No category"}
//           </Text>

//           <View style={styles.cardActions}>
//             <TouchableOpacity
//               style={styles.editButton}
//               onPress={() => handleEdit(item)}
//             >
//               <Text style={styles.editButtonText}>Edit</Text>
//             </TouchableOpacity>

//             <TouchableOpacity
//               style={styles.deleteButton}
//               onPress={() => handleDelete(item.id)}
//             >
//               <Text style={styles.deleteButtonText}>Delete</Text>
//             </TouchableOpacity>
//           </View>
//         </View>
//       </View>
//     );
//   };

//   return (
//     <View style={styles.container}>
//       <View style={styles.header}>
//         <View style={{ flex: 1 }}>
//           <Text style={styles.pageTitle}>Menu Items</Text>
//           <Text style={styles.pageSubtitle}>Manage your restaurant menu</Text>
//         </View>

//         <TouchableOpacity
//           style={styles.addButton}
//           onPress={openAddModal}
//           activeOpacity={0.85}
//         >
//           <Text style={styles.addButtonText}>+ Add Item</Text>
//         </TouchableOpacity>
//       </View>

//       {loading && menuItems.length === 0 ? (
//         <View style={styles.centerContent}>
//           <ActivityIndicator size="large" color="#e4572e" />
//           <Text style={styles.loadingText}>Loading menu items...</Text>
//         </View>
//       ) : (
//         <FlatList
//           data={menuItems}
//           keyExtractor={(item) => String(item.id)}
//           renderItem={renderMenuItem}
//           numColumns={2}
//           columnWrapperStyle={styles.columnWrapper}
//           contentContainerStyle={styles.listContent}
//           refreshing={loading}
//           onRefresh={loadMenuItems}
//           ListEmptyComponent={
//             <View style={styles.emptyContainer}>
//               <Text style={styles.emptyIcon}>♨</Text>
//               <Text style={styles.emptyTitle}>No Menu Items Yet</Text>
//               <Text style={styles.emptySubtitle}>
//                 Add your first menu item to get started.
//               </Text>
//               <TouchableOpacity style={styles.addButton} onPress={openAddModal}>
//                 <Text style={styles.addButtonText}>+ Add Item</Text>
//               </TouchableOpacity>
//             </View>
//           }
//         />
//       )}

//       {/* Add / Edit Modal */}
//       <Modal
//         visible={showModal}
//         transparent
//         animationType="slide"
//         onRequestClose={closeModal}
//       >
//         <KeyboardAvoidingView
//           style={styles.modalOverlay}
//           behavior={Platform.OS === "ios" ? "padding" : undefined}
//         >
//           <View style={styles.modalCard}>
//             <View style={styles.modalHeader}>
//               <View>
//                 <Text style={styles.modalTitle}>
//                   {editingItem ? "Edit Item" : "Add New Item"}
//                 </Text>
//                 <Text style={styles.modalSubtitle}>
//                   Enter your menu item details
//                 </Text>
//               </View>

//               <TouchableOpacity
//                 onPress={closeModal}
//                 disabled={saving || compressing}
//                 style={styles.closeButton}
//               >
//                 <Text style={styles.closeButtonText}>×</Text>
//               </TouchableOpacity>
//             </View>

//             <ScrollView
//               keyboardShouldPersistTaps="handled"
//               showsVerticalScrollIndicator={false}
//             >
//               <Text style={styles.inputLabel}>Item Name *</Text>
//               <TextInput
//                 style={styles.input}
//                 placeholder="Enter item name"
//                 placeholderTextColor="#a49c8d"
//                 value={formData.name}
//                 onChangeText={(value) => updateForm("name", value)}
//                 editable={!saving}
//               />

//               <Text style={styles.inputLabel}>Description</Text>
//               <TextInput
//                 style={[styles.input, styles.descriptionInput]}
//                 placeholder="Enter item description"
//                 placeholderTextColor="#a49c8d"
//                 value={formData.description}
//                 onChangeText={(value) => updateForm("description", value)}
//                 multiline
//                 textAlignVertical="top"
//                 editable={!saving}
//               />

//               <Text style={styles.inputLabel}>Selling Price (₹) *</Text>
//               <TextInput
//                 style={styles.input}
//                 placeholder="Enter selling price"
//                 placeholderTextColor="#a49c8d"
//                 value={formData.price}
//                 onChangeText={(value) => updateForm("price", value)}
//                 keyboardType="decimal-pad"
//                 editable={!saving}
//               />

//               <Text style={styles.inputLabel}>Cost Price (₹) *</Text>
//               <TextInput
//                 style={styles.input}
//                 placeholder="Enter cost price"
//                 placeholderTextColor="#a49c8d"
//                 value={formData.costPrice}
//                 onChangeText={(value) => updateForm("costPrice", value)}
//                 keyboardType="decimal-pad"
//                 editable={!saving}
//               />

//               <Text style={styles.inputLabel}>Category</Text>

//               <View style={styles.categoryList}>
//                 <TouchableOpacity
//                   style={[
//                     styles.categoryOption,
//                     !formData.categoryId && styles.categorySelected,
//                   ]}
//                   onPress={() => updateForm("categoryId", "")}
//                   disabled={saving}
//                 >
//                   <Text
//                     style={[
//                       styles.categoryOptionText,
//                       !formData.categoryId && styles.categorySelectedText,
//                     ]}
//                   >
//                     No Category
//                   </Text>
//                 </TouchableOpacity>

//                 {categories.map((category) => {
//                   const selected = formData.categoryId === String(category.id);

//                   return (
//                     <TouchableOpacity
//                       key={String(category.id)}
//                       style={[
//                         styles.categoryOption,
//                         selected && styles.categorySelected,
//                       ]}
//                       onPress={() =>
//                         updateForm("categoryId", String(category.id))
//                       }
//                       disabled={saving}
//                     >
//                       <Text
//                         style={[
//                           styles.categoryOptionText,
//                           selected && styles.categorySelectedText,
//                         ]}
//                       >
//                         {category.name}
//                       </Text>
//                     </TouchableOpacity>
//                   );
//                 })}
//               </View>

//               {/* Image upload */}
//               <Text style={styles.inputLabel}>Item Image (Optional)</Text>

//               <TouchableOpacity
//                 style={styles.imagePickerButton}
//                 onPress={handleImagePick}
//                 disabled={compressing || saving}
//               >
//                 {compressing ? (
//                   <ActivityIndicator color="#e4572e" />
//                 ) : (
//                   <Text style={styles.imagePickerText}>
//                     Choose Image from Gallery
//                   </Text>
//                 )}
//               </TouchableOpacity>

//               <Text style={styles.imageHint}>
//                 PNG, JPG or WEBP images are converted to JPEG and compressed to
//                 approximately 100 KB or less.
//               </Text>

//               {imagePreview && (
//                 <View style={styles.previewContainer}>
//                   <Image
//                     source={{ uri: imagePreview }}
//                     style={styles.previewImage}
//                     resizeMode="contain"
//                   />

//                   <View style={styles.previewFooter}>
//                     <Text style={styles.imageInfo}>
//                       {imageInfo || "Image selected"}
//                     </Text>

//                     <TouchableOpacity onPress={handleRemoveImage}>
//                       <Text style={styles.removeImageText}>Remove</Text>
//                     </TouchableOpacity>
//                   </View>
//                 </View>
//               )}

//               {/* Availability */}
//               <View style={styles.availabilityRow}>
//                 <View style={{ flex: 1 }}>
//                   <Text style={styles.availabilityTitle}>Available</Text>
//                   <Text style={styles.availabilitySubtitle}>
//                     Show this item as available for ordering
//                   </Text>
//                 </View>

//                 <Switch
//                   value={formData.available}
//                   onValueChange={(value) => updateForm("available", value)}
//                   trackColor={{
//                     false: "#ddd4c2",
//                     true: "#3f6b4f",
//                   }}
//                   thumbColor="#fffdf8"
//                   disabled={saving}
//                 />
//               </View>

//               {/* Buttons */}
//               <View style={styles.modalActions}>
//                 <TouchableOpacity
//                   style={styles.cancelButton}
//                   onPress={closeModal}
//                   disabled={saving || compressing}
//                 >
//                   <Text style={styles.cancelButtonText}>Cancel</Text>
//                 </TouchableOpacity>

//                 <TouchableOpacity
//                   style={[
//                     styles.saveButton,
//                     (saving || compressing) && styles.disabledButton,
//                   ]}
//                   onPress={handleSubmit}
//                   disabled={saving || compressing}
//                 >
//                   {saving ? (
//                     <ActivityIndicator color="#fffdf8" />
//                   ) : (
//                     <Text style={styles.saveButtonText}>
//                       {editingItem ? "Update Item" : "Add Item"}
//                     </Text>
//                   )}
//                 </TouchableOpacity>
//               </View>
//             </ScrollView>
//           </View>
//         </KeyboardAvoidingView>
//       </Modal>
//     </View>
//   );
// }

// const styles = StyleSheet.create({
//   container: {
//     flex: 1,
//     backgroundColor: "#f2ede1",
//     padding: 14,
//   },

//   header: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     marginBottom: 18,
//     gap: 10,
//   },

//   pageTitle: {
//     fontSize: 29,
//     fontWeight: "900",
//     color: "#1c1a17",
//   },

//   pageSubtitle: {
//     color: "#6b6459",
//     fontSize: 12,
//     marginTop: 3,
//   },

//   addButton: {
//     backgroundColor: "#e4572e",
//     borderRadius: 8,
//     paddingHorizontal: 15,
//     paddingVertical: 12,
//     elevation: 3,
//   },

//   addButtonText: {
//     color: "#fbf9f4",
//     fontSize: 13,
//     fontWeight: "800",
//   },

//   listContent: {
//     paddingBottom: 30,
//   },

//   columnWrapper: {
//     gap: 10,
//   },

//   menuCard: {
//     flex: 1,
//     backgroundColor: "#fffdf8",
//     borderWidth: 1,
//     borderColor: "#ddd4c2",
//     borderRadius: 12,
//     overflow: "hidden",
//     marginBottom: 12,
//     elevation: 2,
//   },

//   imageContainer: {
//     height: 125,
//     backgroundColor: "#f2ede1",
//     justifyContent: "center",
//     alignItems: "center",
//   },

//   menuImage: {
//     width: "100%",
//     height: "100%",
//   },

//   noImage: {
//     width: "100%",
//     height: "100%",
//     justifyContent: "center",
//     alignItems: "center",
//     backgroundColor: "#f7f2e8",
//   },

//   noImageSteam: {
//     color: "#ddd4c2",
//     fontSize: 17,
//     marginBottom: -4,
//   },

//   noImageIcon: {
//     color: "#e4572e",
//     fontSize: 38,
//   },

//   noImagePlate: {
//     color: "#a49c8d",
//     fontSize: 18,
//     marginTop: -5,
//   },

//   noImageText: {
//     color: "#a49c8d",
//     fontSize: 8,
//     fontWeight: "800",
//     letterSpacing: 2,
//     marginTop: 5,
//   },

//   cardContent: {
//     padding: 11,
//   },

//   itemName: {
//     color: "#1c1a17",
//     fontSize: 15,
//     fontWeight: "800",
//   },

//   itemDescription: {
//     color: "#6b6459",
//     fontSize: 11,
//     marginTop: 5,
//     minHeight: 27,
//   },

//   priceRow: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     marginTop: 12,
//     gap: 5,
//   },

//   itemPrice: {
//     color: "#2d4f39",
//     fontSize: 15,
//     fontWeight: "900",
//     flexShrink: 1,
//   },

//   statusBadge: {
//     paddingHorizontal: 7,
//     paddingVertical: 5,
//     borderRadius: 5,
//   },

//   availableBadge: {
//     backgroundColor: "#eaf3ee",
//   },

//   unavailableBadge: {
//     backgroundColor: "#fdece6",
//   },

//   statusText: {
//     fontSize: 9,
//     fontWeight: "800",
//   },

//   availableText: {
//     color: "#2d4f39",
//   },

//   unavailableText: {
//     color: "#c43f1a",
//   },

//   categoryText: {
//     color: "#a49c8d",
//     fontSize: 10,
//     marginTop: 8,
//   },

//   cardActions: {
//     flexDirection: "row",
//     gap: 7,
//     marginTop: 12,
//   },

//   editButton: {
//     flex: 1,
//     backgroundColor: "#f2ede1",
//     paddingVertical: 9,
//     borderRadius: 7,
//     alignItems: "center",
//   },

//   editButtonText: {
//     color: "#1c1a17",
//     fontSize: 11,
//     fontWeight: "800",
//   },

//   deleteButton: {
//     flex: 1,
//     backgroundColor: "#fdece6",
//     paddingVertical: 9,
//     borderRadius: 7,
//     alignItems: "center",
//   },

//   deleteButtonText: {
//     color: "#c43f1a",
//     fontSize: 11,
//     fontWeight: "800",
//   },

//   centerContent: {
//     flex: 1,
//     justifyContent: "center",
//     alignItems: "center",
//   },

//   loadingText: {
//     color: "#6b6459",
//     marginTop: 10,
//   },

//   emptyContainer: {
//     alignItems: "center",
//     paddingVertical: 60,
//   },

//   emptyIcon: {
//     fontSize: 45,
//     color: "#e4572e",
//   },

//   emptyTitle: {
//     fontSize: 19,
//     color: "#1c1a17",
//     fontWeight: "900",
//     marginTop: 12,
//   },

//   emptySubtitle: {
//     color: "#6b6459",
//     fontSize: 12,
//     marginTop: 6,
//     marginBottom: 18,
//   },

//   modalOverlay: {
//     flex: 1,
//     backgroundColor: "rgba(28,26,23,0.60)",
//     justifyContent: "center",
//     padding: 12,
//   },

//   modalCard: {
//     backgroundColor: "#fffdf8",
//     borderRadius: 14,
//     padding: 18,
//     maxHeight: "92%",
//     borderWidth: 1,
//     borderColor: "#ddd4c2",
//   },

//   modalHeader: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     alignItems: "center",
//     marginBottom: 15,
//   },

//   modalTitle: {
//     color: "#1c1a17",
//     fontSize: 23,
//     fontWeight: "900",
//   },

//   modalSubtitle: {
//     color: "#6b6459",
//     fontSize: 11,
//     marginTop: 3,
//   },

//   closeButton: {
//     width: 34,
//     height: 34,
//     borderRadius: 8,
//     backgroundColor: "#f2ede1",
//     justifyContent: "center",
//     alignItems: "center",
//   },

//   closeButtonText: {
//     color: "#6b6459",
//     fontSize: 25,
//     lineHeight: 29,
//   },

//   inputLabel: {
//     color: "#6b6459",
//     fontSize: 12,
//     fontWeight: "800",
//     marginTop: 14,
//     marginBottom: 7,
//   },

//   input: {
//     borderWidth: 1,
//     borderColor: "#ddd4c2",
//     borderRadius: 8,
//     paddingHorizontal: 12,
//     paddingVertical: 11,
//     backgroundColor: "#fbf9f4",
//     color: "#1c1a17",
//     fontSize: 13,
//   },

//   descriptionInput: {
//     minHeight: 75,
//   },

//   categoryList: {
//     flexDirection: "row",
//     flexWrap: "wrap",
//     gap: 8,
//   },

//   categoryOption: {
//     borderWidth: 1,
//     borderColor: "#ddd4c2",
//     backgroundColor: "#fbf9f4",
//     borderRadius: 7,
//     paddingHorizontal: 11,
//     paddingVertical: 9,
//   },

//   categorySelected: {
//     backgroundColor: "#e4572e",
//     borderColor: "#e4572e",
//   },

//   categoryOptionText: {
//     color: "#6b6459",
//     fontSize: 11,
//     fontWeight: "700",
//   },

//   categorySelectedText: {
//     color: "#fffdf8",
//   },

//   imagePickerButton: {
//     borderWidth: 1,
//     borderColor: "#e4572e",
//     borderStyle: "dashed",
//     borderRadius: 8,
//     padding: 15,
//     alignItems: "center",
//     backgroundColor: "#fff8f4",
//   },

//   imagePickerText: {
//     color: "#c43f1a",
//     fontSize: 12,
//     fontWeight: "800",
//   },

//   imageHint: {
//     color: "#a49c8d",
//     fontSize: 10,
//     marginTop: 7,
//     lineHeight: 15,
//   },

//   previewContainer: {
//     marginTop: 12,
//     borderWidth: 1,
//     borderColor: "#ddd4c2",
//     borderRadius: 8,
//     overflow: "hidden",
//   },

//   previewImage: {
//     width: "100%",
//     height: 130,
//     backgroundColor: "#f2ede1",
//   },

//   previewFooter: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     alignItems: "center",
//     padding: 9,
//   },

//   imageInfo: {
//     color: "#6b6459",
//     fontSize: 10,
//   },

//   removeImageText: {
//     color: "#c43f1a",
//     fontSize: 11,
//     fontWeight: "800",
//   },

//   availabilityRow: {
//     flexDirection: "row",
//     alignItems: "center",
//     marginTop: 20,
//     paddingVertical: 12,
//     borderTopWidth: 1,
//     borderBottomWidth: 1,
//     borderColor: "#eee7da",
//   },

//   availabilityTitle: {
//     color: "#1c1a17",
//     fontSize: 13,
//     fontWeight: "800",
//   },

//   availabilitySubtitle: {
//     color: "#6b6459",
//     fontSize: 10,
//     marginTop: 3,
//   },

//   modalActions: {
//     flexDirection: "row",
//     gap: 10,
//     marginTop: 22,
//     marginBottom: 5,
//   },

//   cancelButton: {
//     flex: 1,
//     borderWidth: 1,
//     borderColor: "#ddd4c2",
//     borderRadius: 8,
//     paddingVertical: 13,
//     alignItems: "center",
//   },

//   cancelButtonText: {
//     color: "#1c1a17",
//     fontSize: 12,
//     fontWeight: "800",
//   },

//   saveButton: {
//     flex: 1,
//     backgroundColor: "#e4572e",
//     borderRadius: 8,
//     paddingVertical: 13,
//     alignItems: "center",
//     justifyContent: "center",
//   },

//   saveButtonText: {
//     color: "#fffdf8",
//     fontSize: 12,
//     fontWeight: "900",
//   },

//   disabledButton: {
//     opacity: 0.6,
//   },
// });
