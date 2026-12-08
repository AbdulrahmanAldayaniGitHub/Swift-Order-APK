import { useState } from "react";

import {
    ActivityIndicator,
    Alert,
    Linking,
    Pressable,
    ScrollView,
    StyleSheet,
    Text,
    TextInput,
    View,
} from "react-native";

import {
    Check,
    ChevronDown,
    Copy,
    Mail,
    Phone,
    Send,
} from "lucide-react-native";

import * as Clipboard from "expo-clipboard";

// ======================================================
// CONTACT DETAILS
// ======================================================

const CONTACT_EMAIL = "swiftorders.in@gmail.com";
const CONTACT_PHONE_DISPLAY = "+91 83285 68271";
const CONTACT_PHONE_LINK = "+918328568271";

// ======================================================
// EMAILJS CONFIGURATION
// Set these in your Expo .env file.
// ======================================================

const EMAILJS_SERVICE_ID = process.env.EXPO_PUBLIC_EMAILJS_SERVICE_ID || "";

const EMAILJS_TEMPLATE_ID = process.env.EXPO_PUBLIC_EMAILJS_TEMPLATE_ID || "";

const EMAILJS_PUBLIC_KEY = process.env.EXPO_PUBLIC_EMAILJS_PUBLIC_KEY || "";

// ======================================================
// TOPICS
// ======================================================

const TOPICS = [
  "Support",
  "Pricing question",
  "Feature question",
  "Start the free trial",
  "Something else",
];

// ======================================================
// TYPES
// ======================================================

type ContactForm = {
  name: string;
  restaurant: string;
  email: string;
  topic: string;
  message: string;
};

type FormStatus = {
  type: "ok" | "error";
  text: string;
} | null;

const EMPTY_FORM: ContactForm = {
  name: "",
  restaurant: "",
  email: "",
  topic: TOPICS[0],
  message: "",
};

// ======================================================
// CONTACT VIEW
// ======================================================

export default function ContactView() {
  const [form, setForm] = useState<ContactForm>(EMPTY_FORM);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState<FormStatus>(null);
  const [copied, setCopied] = useState(false);
  const [topicPickerOpen, setTopicPickerOpen] = useState(false);

  // ====================================================
  // UPDATE FORM
  // ====================================================

  const setField = (field: keyof ContactForm, value: string) => {
    setForm((previous) => ({
      ...previous,
      [field]: value,
    }));

    if (status) {
      setStatus(null);
    }
  };

  // ====================================================
  // COPY EMAIL
  // ====================================================

  const copyEmail = async () => {
    try {
      await Clipboard.setStringAsync(CONTACT_EMAIL);
      setCopied(true);

      setTimeout(() => {
        setCopied(false);
      }, 1800);
    } catch (error) {
      console.error("Copy email failed:", error);
      Alert.alert("Unable to copy", "Please copy the email address manually.");
    }
  };

  // ====================================================
  // CALL SUPPORT
  // ====================================================

  const callSupport = async () => {
    try {
      await Linking.openURL(`tel:${CONTACT_PHONE_LINK}`);
    } catch (error) {
      console.error("Unable to open phone app:", error);
      Alert.alert("Unable to call", "Please dial " + CONTACT_PHONE_DISPLAY);
    }
  };

  // ====================================================
  // OPEN EMAIL APP
  // ====================================================

  const openEmail = async () => {
    try {
      await Linking.openURL(`mailto:${CONTACT_EMAIL}`);
    } catch (error) {
      console.error("Unable to open email app:", error);
      Alert.alert("Email", CONTACT_EMAIL);
    }
  };

  // ====================================================
  // VALIDATION
  // ====================================================

  const validateForm = () => {
    const name = form.name.trim();
    const email = form.email.trim();
    const message = form.message.trim();

    if (!name || !email || !message) {
      setStatus({
        type: "error",
        text: "Please fill in your name, email and message.",
      });
      return false;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      setStatus({
        type: "error",
        text: "Please enter a valid email address.",
      });
      return false;
    }

    if (name.length > 100) {
      setStatus({
        type: "error",
        text: "Your name must be 100 characters or fewer.",
      });
      return false;
    }

    if (form.restaurant.trim().length > 150) {
      setStatus({
        type: "error",
        text: "Restaurant name must be 150 characters or fewer.",
      });
      return false;
    }

    if (email.length > 254) {
      setStatus({
        type: "error",
        text: "Your email address is too long.",
      });
      return false;
    }

    if (message.length > 2000) {
      setStatus({
        type: "error",
        text: "Your message must be 2000 characters or fewer.",
      });
      return false;
    }

    return true;
  };

  // ====================================================
  // SEND CONTACT MESSAGE THROUGH EMAILJS REST API
  // ====================================================

  const handleSubmit = async () => {
    if (sending) return;

    if (!validateForm()) return;

    if (!EMAILJS_SERVICE_ID || !EMAILJS_TEMPLATE_ID || !EMAILJS_PUBLIC_KEY) {
      setStatus({
        type: "error",
        text: "Email service is not configured. Please contact support.",
      });
      return;
    }

    try {
      setSending(true);
      setStatus(null);

      const replyEmail = form.email.trim();

      const templateParams = {
        name: form.name.trim(),
        restaurant: form.restaurant.trim() || "Not provided",
        reply_to: replyEmail,
        topic: form.topic,
        message: form.message.trim(),
      };

      const response = await fetch(
        "https://api.emailjs.com/api/v1.0/email/send",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            service_id: EMAILJS_SERVICE_ID,
            template_id: EMAILJS_TEMPLATE_ID,
            user_id: EMAILJS_PUBLIC_KEY,
            template_params: templateParams,
          }),
        },
      );

      if (!response.ok) {
        const responseText = await response.text();
        throw new Error(
          responseText || `EmailJS request failed (${response.status})`,
        );
      }

      setForm(EMPTY_FORM);

      setStatus({
        type: "ok",
        text: `Thank you! Your message has been sent. We will reply to ${replyEmail}.`,
      });
    } catch (error: any) {
      console.error("EmailJS contact error:", error);

      setStatus({
        type: "error",
        text: `We could not send your message. Please try again or call ${CONTACT_PHONE_DISPLAY}.`,
      });
    } finally {
      setSending(false);
    }
  };

  // ====================================================
  // REUSABLE INPUT FIELD
  // ====================================================

  const renderInput = (
    label: string,
    field: keyof ContactForm,
    placeholder: string,
    options?: {
      keyboardType?: "default" | "email-address";
      maxLength?: number;
      multiline?: boolean;
      autoCapitalize?: "none" | "sentences" | "words";
    },
  ) => (
    <View style={styles.field}>
      <Text style={styles.fieldLabel}>{label}</Text>

      <TextInput
        value={form[field]}
        onChangeText={(value) => setField(field, value)}
        placeholder={placeholder}
        placeholderTextColor={COLORS.stoneLight}
        style={[styles.input, options?.multiline && styles.messageInput]}
        keyboardType={options?.keyboardType || "default"}
        maxLength={options?.maxLength}
        multiline={options?.multiline}
        textAlignVertical={options?.multiline ? "top" : "center"}
        autoCapitalize={options?.autoCapitalize || "sentences"}
        editable={!sending}
      />
    </View>
  );

  // ====================================================
  // UI
  // ====================================================

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      showsVerticalScrollIndicator={false}
    >
      {/* HEADER */}

      <View style={styles.header}>
        <Text style={styles.heading}>Contact Us</Text>

        <Text style={styles.subheading}>
          Questions, feedback or need help? Send us a message or call us.
        </Text>
      </View>

      {/* FORM CARD */}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Write to SwiftOrder</Text>

        {renderInput("YOUR NAME *", "name", "Enter your name", {
          maxLength: 100,
        })}

        {renderInput("RESTAURANT", "restaurant", "Enter restaurant name", {
          maxLength: 150,
        })}

        {renderInput("YOUR EMAIL *", "email", "Enter your email address", {
          keyboardType: "email-address",
          maxLength: 254,
          autoCapitalize: "none",
        })}

        {/* TOPIC SELECTOR */}

        <View style={styles.field}>
          <Text style={styles.fieldLabel}>WHAT IS THIS ABOUT?</Text>

          <Pressable
            style={styles.topicButton}
            onPress={() => setTopicPickerOpen((value) => !value)}
            disabled={sending}
          >
            <Text style={styles.topicText}>{form.topic}</Text>

            <ChevronDown size={19} color={COLORS.stone} />
          </Pressable>

          {topicPickerOpen && (
            <View style={styles.topicOptions}>
              {TOPICS.map((topic) => (
                <Pressable
                  key={topic}
                  style={[
                    styles.topicOption,
                    form.topic === topic && styles.topicOptionSelected,
                  ]}
                  onPress={() => {
                    setField("topic", topic);
                    setTopicPickerOpen(false);
                  }}
                >
                  <Text
                    style={[
                      styles.topicOptionText,
                      form.topic === topic && styles.topicOptionTextSelected,
                    ]}
                  >
                    {topic}
                  </Text>

                  {form.topic === topic && (
                    <Check size={17} color={COLORS.orange} />
                  )}
                </Pressable>
              ))}
            </View>
          )}
        </View>

        {renderInput("MESSAGE *", "message", "How can we help you?", {
          multiline: true,
          maxLength: 2000,
        })}

        <Text style={styles.characterCount}>
          {form.message.length}/2000 characters
        </Text>

        {/* SEND BUTTON */}

        <Pressable
          style={[styles.sendButton, sending && styles.sendButtonDisabled]}
          onPress={handleSubmit}
          disabled={sending}
        >
          {sending ? (
            <ActivityIndicator color="#FFFFFF" />
          ) : (
            <>
              <Send size={17} color="#FFFFFF" />

              <Text style={styles.sendButtonText}>Send message</Text>
            </>
          )}
        </Pressable>

        {/* STATUS */}

        {status && (
          <View
            style={[
              styles.statusBox,
              status.type === "ok" ? styles.statusSuccess : styles.statusError,
            ]}
          >
            <Text
              style={[
                styles.statusText,
                status.type === "ok"
                  ? styles.statusSuccessText
                  : styles.statusErrorText,
              ]}
            >
              {status.text}
            </Text>
          </View>
        )}
      </View>

      {/* CONTACT DETAILS */}

      <View style={styles.sideSection}>
        {/* PHONE */}

        <View style={styles.card}>
          <Text style={styles.tag}>CALL US</Text>

          <View style={styles.contactRow}>
            <View style={styles.contactIcon}>
              <Phone size={19} color={COLORS.green} />
            </View>

            <Text style={styles.contactValue}>{CONTACT_PHONE_DISPLAY}</Text>
          </View>

          <Pressable style={styles.callButton} onPress={callSupport}>
            <Phone size={16} color="#FFFFFF" />

            <Text style={styles.callButtonText}>Call now</Text>
          </Pressable>
        </View>

        {/* EMAIL */}

        <View style={styles.card}>
          <Text style={styles.tag}>EMAIL</Text>

          <View style={styles.contactRow}>
            <View style={styles.contactIcon}>
              <Mail size={19} color={COLORS.orange} />
            </View>

            <Text style={styles.contactValue}>{CONTACT_EMAIL}</Text>
          </View>

          <View style={styles.emailActions}>
            <Pressable style={styles.secondaryButton} onPress={openEmail}>
              <Mail size={15} color={COLORS.ink} />

              <Text style={styles.secondaryButtonText}>Email us</Text>
            </Pressable>

            <Pressable style={styles.secondaryButton} onPress={copyEmail}>
              {copied ? (
                <Check size={15} color={COLORS.green} />
              ) : (
                <Copy size={15} color={COLORS.ink} />
              )}

              <Text style={styles.secondaryButtonText}>
                {copied ? "Copied" : "Copy"}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* HELPFUL INFORMATION */}

        <View style={styles.card}>
          <Text style={styles.tag}>HELPFUL TO INCLUDE</Text>

          <View style={styles.helpList}>
            {[
              "What you were doing when the problem happened",
              "Your restaurant name and login email",
              "A screenshot, if you can",
            ].map((item, index) => (
              <View style={styles.helpItem} key={index}>
                <Text style={styles.helpSlash}>/</Text>

                <Text style={styles.helpText}>{item}</Text>
              </View>
            ))}
          </View>
        </View>
      </View>

      {/* FOOTER */}

      <Text style={styles.footer}>SwiftOrder Support</Text>
    </ScrollView>
  );
}

// ======================================================
// THEME
// ======================================================

const COLORS = {
  ink: "#1C1A17",
  paper: "#FBF9F4",
  paperDim: "#F2EDE1",
  card: "#FFFDF8",
  orange: "#E4572E",
  orangeDark: "#C43F1A",
  orangeTint: "#FDECE6",
  green: "#3F6B4F",
  greenDark: "#2D4F39",
  greenTint: "#EAF3EE",
  stone: "#6B6459",
  stoneLight: "#A49C8D",
  line: "#DDD4C2",
};

// ======================================================
// STYLES
// ======================================================

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.paperDim,
  },

  content: {
    padding: 15,
    paddingBottom: 35,
  },

  header: {
    marginBottom: 18,
  },

  heading: {
    fontSize: 29,
    fontWeight: "900",
    color: COLORS.ink,
  },

  subheading: {
    fontSize: 13,
    lineHeight: 20,
    color: COLORS.stone,
    marginTop: 5,
  },

  card: {
    backgroundColor: COLORS.card,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 13,
    padding: 17,
    marginBottom: 15,
  },

  cardTitle: {
    fontSize: 18,
    fontWeight: "800",
    color: COLORS.ink,
    marginBottom: 17,
  },

  field: {
    marginBottom: 15,
  },

  fieldLabel: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
    color: COLORS.stone,
    marginBottom: 7,
  },

  input: {
    minHeight: 47,
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 9,
    paddingHorizontal: 12,
    paddingVertical: 11,
    color: COLORS.ink,
    fontSize: 14,
  },

  messageInput: {
    minHeight: 125,
    paddingTop: 12,
  },

  topicButton: {
    minHeight: 47,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 9,
    backgroundColor: COLORS.paper,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },

  topicText: {
    fontSize: 14,
    color: COLORS.ink,
  },

  topicOptions: {
    marginTop: 6,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 9,
    backgroundColor: COLORS.card,
    overflow: "hidden",
  },

  topicOption: {
    minHeight: 43,
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },

  topicOptionSelected: {
    backgroundColor: COLORS.orangeTint,
  },

  topicOptionText: {
    color: COLORS.ink,
    fontSize: 13,
  },

  topicOptionTextSelected: {
    color: COLORS.orangeDark,
    fontWeight: "700",
  },

  characterCount: {
    fontSize: 10,
    color: COLORS.stoneLight,
    textAlign: "right",
    marginTop: -9,
    marginBottom: 13,
  },

  sendButton: {
    minHeight: 49,
    borderRadius: 9,
    backgroundColor: COLORS.orange,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 9,
  },

  sendButtonDisabled: {
    opacity: 0.65,
  },

  sendButtonText: {
    color: "#FFFFFF",
    fontSize: 14,
    fontWeight: "800",
  },

  statusBox: {
    marginTop: 13,
    padding: 12,
    borderWidth: 1,
    borderRadius: 9,
  },

  statusSuccess: {
    backgroundColor: COLORS.greenTint,
    borderColor: "#BFE0CD",
  },

  statusError: {
    backgroundColor: COLORS.orangeTint,
    borderColor: "#F3C3B0",
  },

  statusText: {
    fontSize: 12,
    lineHeight: 18,
  },

  statusSuccessText: {
    color: COLORS.greenDark,
  },

  statusErrorText: {
    color: COLORS.orangeDark,
  },

  sideSection: {
    marginTop: 2,
  },

  tag: {
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 1.5,
    color: COLORS.orange,
    marginBottom: 13,
  },

  contactRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 13,
  },

  contactIcon: {
    width: 37,
    height: 37,
    borderRadius: 10,
    backgroundColor: COLORS.greenTint,
    alignItems: "center",
    justifyContent: "center",
  },

  contactValue: {
    flex: 1,
    flexWrap: "wrap",
    fontSize: 13,
    fontWeight: "700",
    color: COLORS.ink,
  },

  callButton: {
    minHeight: 43,
    borderRadius: 9,
    backgroundColor: COLORS.green,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
  },

  callButtonText: {
    fontSize: 13,
    fontWeight: "800",
    color: "#FFFFFF",
  },

  emailActions: {
    flexDirection: "row",
    gap: 9,
  },

  secondaryButton: {
    flex: 1,
    minHeight: 41,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 8,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 7,
    backgroundColor: COLORS.paper,
  },

  secondaryButtonText: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.ink,
  },

  helpList: {
    gap: 11,
  },

  helpItem: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 9,
  },

  helpSlash: {
    fontSize: 15,
    fontWeight: "900",
    color: COLORS.orange,
  },

  helpText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 18,
    color: COLORS.stone,
  },

  footer: {
    textAlign: "center",
    fontSize: 10,
    color: COLORS.stoneLight,
    marginTop: 4,
  },
});
