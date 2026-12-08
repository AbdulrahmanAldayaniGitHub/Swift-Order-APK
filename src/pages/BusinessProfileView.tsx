import * as ImageManipulator from "expo-image-manipulator";
import * as ImagePicker from "expo-image-picker";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";

import {
  getBusinessLogoBlob,
  getBusinessProfile,
  saveBusinessProfile,
} from "../apis/api";

type BusinessForm = {
  businessName: string;
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  pincode: string;
  phone: string;
  email: string;
  gstEnabled: boolean;
  gstin: string;
  defaultTaxRate: string;
  taxInclusive: boolean;
};

type LogoAsset = {
  uri: string;
  name: string;
  type: string;
};

const INITIAL_FORM: BusinessForm = {
  businessName: "",
  addressLine1: "",
  addressLine2: "",
  city: "",
  state: "",
  pincode: "",
  phone: "",
  email: "",
  gstEnabled: false,
  gstin: "",
  defaultTaxRate: "",
  taxInclusive: false,
};

const MAX_LOGO_BYTES = 300 * 1024;
const MAX_LOGO_SIDE = 600;

const getErrorMessage = (error: any, fallback: string) => {
  const data = error?.response?.data;

  if (typeof data === "string" && data.trim()) {
    return data;
  }

  if (data?.message) {
    return data.message;
  }

  if (error?.response?.status === 413) {
    return "The logo is too large for the server. Please choose a smaller image.";
  }

  return fallback;
};

export default function BusinessProfileView() {
  const [form, setForm] = useState<BusinessForm>(INITIAL_FORM);

  const [logoFile, setLogoFile] = useState<LogoAsset | null>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);

  const [preparingLogo, setPreparingLogo] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const updateField = <K extends keyof BusinessForm>(
    name: K,
    value: BusinessForm[K],
  ) => {
    setForm((current) => ({
      ...current,
      [name]: value,
    }));
  };

  // -----------------------------------------------
  // LOAD BUSINESS PROFILE
  // -----------------------------------------------

  const loadProfile = useCallback(async () => {
    try {
      const data = await getBusinessProfile();

      if (data) {
        setForm({
          businessName: data.businessName || "",
          addressLine1: data.addressLine1 || "",
          addressLine2: data.addressLine2 || "",
          city: data.city || "",
          state: data.state || "",
          pincode: data.pincode || "",
          phone: data.phone || "",
          email: data.email || "",
          gstEnabled: data.gstEnabled === true,
          gstin: data.gstin || "",
          defaultTaxRate:
            data.defaultTaxRate !== null && data.defaultTaxRate !== undefined
              ? String(data.defaultTaxRate)
              : "",
          taxInclusive: data.taxInclusive === true,
        });
      }

      // The existing web API returns a Blob. React Native needs
      // a local image URI or a base64 data URI instead.
      // The API adjustment described below handles this.
      if (data?.hasLogo) {
        try {
          const response = await getBusinessLogoBlob();

          if (typeof response?.data === "string") {
            setLogoUrl(response.data);
          } else if (response?.data?.uri) {
            setLogoUrl(response.data.uri);
          }
        } catch (error) {
          console.warn("Failed to load business logo:", error);
        }
      }
    } catch (error) {
      console.error("Profile load error:", error);
      Alert.alert("Error", "Unable to load business profile.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadProfile();
  }, [loadProfile]);

  // -----------------------------------------------
  // PICK AND COMPRESS LOGO
  // -----------------------------------------------

  const handleLogoChange = async () => {
    try {
      const permission =
        await ImagePicker.requestMediaLibraryPermissionsAsync();

      if (!permission.granted) {
        Alert.alert(
          "Permission required",
          "Please allow photo library access to select your business logo.",
        );
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: true,
        aspect: [1, 1],
        quality: 1,
      });

      if (result.canceled || !result.assets?.length) {
        return;
      }

      const asset = result.assets[0];
      const mimeType = asset.mimeType || "image/jpeg";

      if (!["image/png", "image/jpeg", "image/webp"].includes(mimeType)) {
        Alert.alert("Invalid image", "Please choose a PNG, JPG or WEBP image.");
        return;
      }

      setPreparingLogo(true);

      const width = asset.width || MAX_LOGO_SIDE;
      const height = asset.height || MAX_LOGO_SIDE;
      const scale = Math.min(1, MAX_LOGO_SIDE / Math.max(width, height));

      const actions =
        scale < 1
          ? [
              {
                resize: {
                  width: Math.round(width * scale),
                  height: Math.round(height * scale),
                },
              },
            ]
          : [];

      // Compress to JPEG for a predictable upload size.
      // This does not preserve PNG transparency.
      let quality = 0.85;
      let compressed: ImageManipulator.ImageResult | null = null;

      for (let attempt = 0; attempt < 7; attempt++) {
        compressed = await ImageManipulator.manipulateAsync(
          asset.uri,
          actions,
          {
            compress: quality,
            format: ImageManipulator.SaveFormat.JPEG,
          },
        );

        const fileInfo = await fetch(compressed.uri).then((r) => r.blob());

        if (fileInfo.size <= MAX_LOGO_BYTES) {
          break;
        }

        compressed = null;
        quality = Math.max(0.4, quality - 0.1);
      }

      if (!compressed) {
        throw new Error(
          "This image is too large. Please choose a smaller logo.",
        );
      }

      const prepared: LogoAsset = {
        uri: compressed.uri,
        name: "logo.jpg",
        type: "image/jpeg",
      };

      setLogoFile(prepared);
      setLogoUrl(compressed.uri);
    } catch (error: any) {
      console.error("Logo preparation error:", error);

      Alert.alert("Logo error", error?.message || "Unable to use this image.");
    } finally {
      setPreparingLogo(false);
    }
  };

  // -----------------------------------------------
  // SAVE PROFILE
  // -----------------------------------------------

  const handleSubmit = async () => {
    if (saving || preparingLogo) {
      return;
    }

    if (!form.businessName.trim()) {
      Alert.alert("Required", "Please enter your business name.");
      return;
    }

    if (form.gstEnabled) {
      if (!form.gstin.trim()) {
        Alert.alert("Required", "Please enter GSTIN.");
        return;
      }

      if (form.gstin.trim().length !== 15) {
        Alert.alert("Invalid GSTIN", "GSTIN must contain 15 characters.");
        return;
      }

      if (
        form.defaultTaxRate === "" ||
        !Number.isFinite(Number(form.defaultTaxRate)) ||
        Number(form.defaultTaxRate) < 0
      ) {
        Alert.alert(
          "Invalid tax rate",
          "Please enter a valid default GST rate.",
        );
        return;
      }

      if (Number(form.defaultTaxRate) > 100) {
        Alert.alert(
          "Invalid tax rate",
          "Tax rate cannot be greater than 100%.",
        );
        return;
      }
    }

    try {
      setSaving(true);

      const saved = await saveBusinessProfile(form, logoFile);

      if (saved?.hasLogo && logoFile) {
        setLogoUrl(logoFile.uri);
      }

      setLogoFile(null);

      Alert.alert("Success", "Business profile saved successfully.");
    } catch (error) {
      console.error("Save profile error:", error);

      Alert.alert(
        "Save failed",
        getErrorMessage(error, "Failed to save business profile."),
      );
    } finally {
      setSaving(false);
    }
  };

  // -----------------------------------------------
  // INPUT FIELD COMPONENT
  // -----------------------------------------------

  const renderInput = (
    label: string,
    name: keyof BusinessForm,
    options?: {
      placeholder?: string;
      keyboardType?:
        | "default"
        | "email-address"
        | "phone-pad"
        | "numeric"
        | "decimal-pad";
      maxLength?: number;
      autoCapitalize?: "none" | "sentences" | "words" | "characters";
      multiline?: boolean;
    },
  ) => (
    <View style={styles.field} key={name}>
      <Text style={styles.label}>{label}</Text>

      <TextInput
        style={[styles.input, options?.multiline && styles.multilineInput]}
        value={String(form[name] ?? "")}
        onChangeText={(value) => {
          updateField(name, value as any);
        }}
        placeholder={options?.placeholder || `Enter ${label.toLowerCase()}`}
        placeholderTextColor="#a49c8d"
        keyboardType={options?.keyboardType || "default"}
        maxLength={options?.maxLength}
        autoCapitalize={options?.autoCapitalize || "sentences"}
        multiline={options?.multiline}
        textAlignVertical={options?.multiline ? "top" : "center"}
      />
    </View>
  );

  const renderSwitch = (
    title: string,
    description: string,
    value: boolean,
    onChange: (value: boolean) => void,
  ) => (
    <View style={styles.switchRow}>
      <View style={styles.switchTextContainer}>
        <Text style={styles.switchTitle}>{title}</Text>
        <Text style={styles.hint}>{description}</Text>
      </View>

      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{
          false: "#ddd4c2",
          true: "#e4572e",
        }}
        thumbColor="#ffffff"
      />
    </View>
  );

  // -----------------------------------------------
  // LOADING SCREEN
  // -----------------------------------------------

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color="#e4572e" />
        <Text style={styles.loadingText}>Loading business profile...</Text>
      </View>
    );
  }

  // -----------------------------------------------
  // MAIN SCREEN
  // -----------------------------------------------

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <Text style={styles.eyebrow}>● BUSINESS PROFILE</Text>
          <Text style={styles.pageTitle}>Business Profile</Text>
          <Text style={styles.subtitle}>
            Manage your restaurant information and tax settings.
          </Text>
        </View>

        <View style={styles.formCard}>
          {/* BUSINESS INFORMATION */}

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Business Information</Text>

            {renderInput("Business Name", "businessName")}
            {renderInput("Address", "addressLine1")}
            {renderInput("Address Line 2", "addressLine2")}

            <View style={styles.row}>
              <View style={styles.flexField}>
                {renderInput("City", "city")}
              </View>

              <View style={styles.flexField}>
                {renderInput("State", "state")}
              </View>
            </View>

            {renderInput("Pincode", "pincode", {
              keyboardType: "numeric",
              maxLength: 10,
            })}

            {renderInput("Phone", "phone", {
              keyboardType: "phone-pad",
            })}

            {renderInput("Email", "email", {
              keyboardType: "email-address",
              autoCapitalize: "none",
            })}
          </View>

          {/* GST SETTINGS */}

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>GST / Tax Settings</Text>

            <Text style={styles.sectionDescription}>
              Configure GST settings used by your restaurant POS.
            </Text>

            {renderSwitch(
              "Enable GST / Tax",
              "Enable tax calculation for your restaurant.",
              form.gstEnabled,
              (value) => updateField("gstEnabled", value),
            )}

            {form.gstEnabled && (
              <View style={styles.gstPanel}>
                {renderInput("GSTIN", "gstin", {
                  placeholder: "36ABCDE1234F1Z5",
                  maxLength: 15,
                  autoCapitalize: "characters",
                })}

                <Text style={styles.hint}>
                  Enter your restaurant's 15-character GSTIN.
                </Text>

                {renderInput("Default GST / Tax Rate (%)", "defaultTaxRate", {
                  keyboardType: "decimal-pad",
                  placeholder: "5",
                })}

                <Text style={styles.hint}>Example: 5%, 12% or 18%.</Text>

                <View style={styles.inclusivePanel}>
                  {renderSwitch(
                    "Prices include GST",
                    "Enable this when your menu price already includes GST. Example: ₹105 menu price with 5% GST included.",
                    form.taxInclusive,
                    (value) => updateField("taxInclusive", value),
                  )}
                </View>
              </View>
            )}
          </View>

          {/* BUSINESS LOGO */}

          <View style={styles.section}>
            <Text style={styles.sectionTitle}>Business Logo</Text>

            <TouchableOpacity
              style={styles.logoPicker}
              onPress={handleLogoChange}
              disabled={preparingLogo}
              activeOpacity={0.8}
            >
              <Text style={styles.logoPickerIcon}>＋</Text>
              <Text style={styles.logoPickerTitle}>Choose Business Logo</Text>
              <Text style={styles.hint}>
                PNG, JPG or WEBP. Image is resized automatically.
              </Text>
            </TouchableOpacity>

            {preparingLogo && (
              <View style={styles.preparingRow}>
                <ActivityIndicator color="#e4572e" />
                <Text style={styles.preparingText}>Preparing logo...</Text>
              </View>
            )}

            {logoUrl && (
              <View style={styles.logoPreviewContainer}>
                <Text style={styles.label}>Logo Preview</Text>
                <Image
                  source={{ uri: logoUrl }}
                  style={styles.logoPreview}
                  resizeMode="contain"
                />

                <TouchableOpacity
                  onPress={() => {
                    setLogoFile(null);
                    setLogoUrl(null);
                  }}
                >
                  <Text style={styles.removeLogo}>Remove selected logo</Text>
                </TouchableOpacity>
              </View>
            )}
          </View>

          {/* SAVE */}

          <TouchableOpacity
            style={[
              styles.saveButton,
              (saving || preparingLogo) && styles.disabledButton,
            ]}
            onPress={handleSubmit}
            disabled={saving || preparingLogo}
            activeOpacity={0.85}
          >
            {saving ? (
              <ActivityIndicator color="#fffdf8" />
            ) : (
              <Text style={styles.saveButtonText}>Save Business Profile</Text>
            )}
          </TouchableOpacity>
        </View>

        <Text style={styles.footer}>SwiftOrder · Business Management</Text>
      </ScrollView>
    </KeyboardAvoidingView>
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
  scrollContent: {
    padding: 18,
    paddingBottom: 40,
  },
  header: {
    marginBottom: 20,
  },
  eyebrow: {
    color: "#e4572e",
    fontSize: 11,
    fontWeight: "800",
    letterSpacing: 2,
    marginBottom: 8,
  },
  pageTitle: {
    color: "#1c1a17",
    fontSize: 30,
    fontWeight: "900",
    letterSpacing: 0.3,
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
    elevation: 3,
  },
  section: {
    paddingBottom: 22,
    marginBottom: 22,
    borderBottomWidth: 1,
    borderBottomColor: "#ddd4c2",
  },
  sectionTitle: {
    color: "#1c1a17",
    fontSize: 20,
    fontWeight: "900",
    marginBottom: 15,
  },
  sectionDescription: {
    color: "#6b6459",
    fontSize: 13,
    marginTop: -8,
    marginBottom: 15,
  },
  field: {
    marginBottom: 15,
  },
  label: {
    color: "#6b6459",
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 7,
  },
  input: {
    minHeight: 46,
    backgroundColor: "#fbf9f4",
    borderWidth: 1,
    borderColor: "#ddd4c2",
    borderRadius: 7,
    paddingHorizontal: 12,
    paddingVertical: 10,
    color: "#1c1a17",
    fontSize: 14,
  },
  multilineInput: {
    minHeight: 85,
  },
  row: {
    flexDirection: "row",
    gap: 10,
  },
  flexField: {
    flex: 1,
  },
  hint: {
    color: "#a49c8d",
    fontSize: 11,
    lineHeight: 16,
    marginTop: 5,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    paddingVertical: 10,
  },
  switchTextContainer: {
    flex: 1,
  },
  switchTitle: {
    color: "#1c1a17",
    fontSize: 14,
    fontWeight: "700",
  },
  gstPanel: {
    backgroundColor: "#fbf9f4",
    borderWidth: 1,
    borderColor: "#ddd4c2",
    borderRadius: 9,
    padding: 13,
    marginTop: 10,
  },
  inclusivePanel: {
    backgroundColor: "#f2ede1",
    borderRadius: 8,
    paddingHorizontal: 10,
    marginTop: 8,
  },
  logoPicker: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#c9bda8",
    borderRadius: 9,
    backgroundColor: "#fbf9f4",
    alignItems: "center",
    padding: 22,
  },
  logoPickerIcon: {
    color: "#e4572e",
    fontSize: 30,
    fontWeight: "700",
  },
  logoPickerTitle: {
    color: "#1c1a17",
    fontSize: 14,
    fontWeight: "800",
    marginTop: 5,
  },
  preparingRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    marginTop: 12,
  },
  preparingText: {
    color: "#6b6459",
    fontSize: 12,
  },
  logoPreviewContainer: {
    marginTop: 18,
  },
  logoPreview: {
    width: 150,
    height: 120,
    backgroundColor: "#fbf9f4",
    borderWidth: 1,
    borderColor: "#ddd4c2",
    borderRadius: 8,
    marginTop: 8,
  },
  removeLogo: {
    color: "#c43f1a",
    fontSize: 12,
    fontWeight: "700",
    marginTop: 10,
  },
  saveButton: {
    backgroundColor: "#e4572e",
    borderRadius: 8,
    minHeight: 50,
    alignItems: "center",
    justifyContent: "center",
    padding: 12,
  },
  disabledButton: {
    opacity: 0.55,
  },
  saveButtonText: {
    color: "#fffdf8",
    fontSize: 14,
    fontWeight: "800",
  },
  loadingContainer: {
    flex: 1,
    backgroundColor: "#f2ede1",
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    color: "#6b6459",
    marginTop: 12,
    fontSize: 13,
  },
  footer: {
    color: "#a49c8d",
    fontSize: 11,
    textAlign: "center",
    marginTop: 20,
  },
});
