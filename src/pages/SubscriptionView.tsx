import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import RazorpayCheckout from "react-native-razorpay";

import {
  createSubscription,
  getSubscription,
  verifySubscription,
} from "../apis/api";

type Subscription = {
  status?: string;
  plan?: string;
  trialDaysRemaining?: number;
  trialEnd?: string;
  currentPeriodEnd?: string;
};

type MessageType = "success" | "error" | "info" | "";

type CheckoutResponse = {
  razorpay_payment_id: string;
  razorpay_subscription_id: string;
  razorpay_signature: string;
};

const sleep = (ms: number) =>
  new Promise<void>((resolve) => setTimeout(resolve, ms));

const FEATURES = [
  "Restaurant POS",
  "Direct POS",
  "Menu Management",
  "Order Management",
  "Kitchen Orders",
  "Restaurant Tables",
  "Order History",
  "Dashboard Analytics",
  "Reports",
  "User Accounts",
  "Chef Accounts",
  "7-Day Free Trial",
];

export default function SubscriptionView() {
  const [subscription, setSubscription] = useState<Subscription | null>(null);

  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState<MessageType>("");

  const showMessage = (text: string, type: MessageType) => {
    setMessage(text);
    setMessageType(type);
  };

  const loadSubscription = useCallback(
    async (silent = false): Promise<Subscription | null> => {
      try {
        if (!silent) setLoading(true);

        const response = await getSubscription();
        const data = response?.data ?? response;

        setSubscription(data ?? null);
        return data ?? null;
      } catch (error: any) {
        console.error("Subscription load error:", error);

        showMessage(
          error?.response?.data?.message || "Unable to load subscription.",
          "error",
        );

        return null;
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    loadSubscription();
  }, [loadSubscription]);

  const waitForActivation = async (): Promise<boolean> => {
    for (let i = 0; i < 8; i++) {
      const latest = await loadSubscription(true);

      if (latest?.status === "ACTIVE") {
        return true;
      }

      await sleep(3000);
    }

    return false;
  };

  const RAZORPAY_KEY_ID = process.env.EXPO_PUBLIC_RAZORPAY_KEY_ID;

  const handleCheckoutSuccess = async (response: CheckoutResponse) => {
    try {
      showMessage("Payment completed. Confirming your subscription...", "info");

      try {
        await verifySubscription({
          razorpay_payment_id: response.razorpay_payment_id,
          razorpay_subscription_id: response.razorpay_subscription_id,
          razorpay_signature: response.razorpay_signature,
        });
      } catch (error) {
        // The webhook may still activate the subscription.
        console.warn("Verification call failed. Waiting for webhook:", error);
      }

      const active = await waitForActivation();

      if (active) {
        showMessage("Your subscription is active. Thank you!", "success");
      } else {
        showMessage(
          "Razorpay has your authorization. Your plan activates as soon as the ₹300 charge is confirmed. Please refresh in a minute. Do not pay again.",
          "info",
        );
      }
    } finally {
      setCreating(false);
    }
  };

  const handleSubscribe = async () => {
    if (creating) return;

    try {
      setCreating(true);
      showMessage("", "");

      const response = await createSubscription();
      const data = response?.data ?? response;

      // Backend says no checkout action is currently required.
      if (!data?.checkoutRequired) {
        showMessage(data?.message || "No payment action is needed.", "info");

        await loadSubscription(true);
        setCreating(false);
        return;
      }

      if (!data?.subscriptionId) {
        throw new Error(
          "Razorpay subscription ID was not returned by the server.",
        );
      }

      const key = RAZORPAY_KEY_ID;

      if (!key) {
        throw new Error(
          "Razorpay Key ID is missing. Please check your Expo .env file.",
        );
      }

      const options = {
        description: "Restaurant POS Basic - ₹300/month",
        image: undefined,
        currency: "INR",
        key,
        subscription_id: data.subscriptionId,
        name: "Restaurant POS",
        theme: {
          color: "#e4572e",
        },
      };

      const checkoutResponse = await RazorpayCheckout.open(options);

      await handleCheckoutSuccess(checkoutResponse as CheckoutResponse);
    } catch (error: any) {
      console.error("Subscription checkout error:", error);

      const description =
        error?.description ||
        error?.error?.description ||
        error?.response?.data?.message ||
        error?.message;

      const errorText = String(description || "").toLowerCase();

      const isCancelled =
        error?.code === 0 ||
        error?.code === "PAYMENT_CANCELLED" ||
        errorText.includes("cancel") ||
        errorText.includes("dismiss");

      if (isCancelled) {
        showMessage(
          "Payment window closed. Press the button again to continue. Your existing subscription authorization will be reused if the backend supports it.",
          "info",
        );
      } else {
        showMessage(description || "Unable to start subscription.", "error");
      }

      setCreating(false);
    }
  };

  const status = subscription?.status || "UNKNOWN";

  const isTrial = status === "TRIALING";
  const isActive = status === "ACTIVE";
  const isPastDue = status === "PAST_DUE";
  const isCancelled = status === "CANCELLED";
  const isExpired = status === "EXPIRED";

  const daysRemaining = Number(subscription?.trialDaysRemaining ?? 0);

  const formatDate = (date?: string) => {
    if (!date) return "";

    const parsed = new Date(date);

    if (Number.isNaN(parsed.getTime())) return "";

    return parsed.toLocaleDateString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  };

  const buttonLabel = isActive
    ? "Subscription Active"
    : creating
      ? "Please wait..."
      : isPastDue
        ? "Retry payment"
        : isExpired || isCancelled
          ? "Subscribe again for ₹300/month"
          : "Subscribe for ₹300/month";

  const renderStatusMessage = () => {
    if (isTrial) {
      return (
        <View style={[styles.statusInfo, styles.trialInfo]}>
          <Text style={styles.trialInfoTitle}>7-Day Free Trial</Text>

          <Text style={styles.trialInfoText}>
            Your free trial is active. You have{" "}
            <Text style={styles.bold}>
              {daysRemaining} day
              {daysRemaining === 1 ? "" : "s"}
            </Text>{" "}
            remaining.
          </Text>

          {!!subscription?.trialEnd && (
            <Text style={styles.trialInfoSub}>
              Trial ends on {formatDate(subscription.trialEnd)}
            </Text>
          )}
        </View>
      );
    }

    if (isActive) {
      return (
        <View style={[styles.statusInfo, styles.activeInfo]}>
          <Text style={styles.activeInfoTitle}>Subscription Active</Text>

          <Text style={styles.activeInfoText}>
            Your Restaurant POS subscription is active and renews automatically
            through UPI AutoPay.
          </Text>

          {!!subscription?.currentPeriodEnd && (
            <Text style={styles.activeInfoSub}>
              Current billing period ends on{" "}
              {formatDate(subscription.currentPeriodEnd)}
            </Text>
          )}
        </View>
      );
    }

    if (isPastDue) {
      return (
        <View style={[styles.statusInfo, styles.expiredInfo]}>
          <Text style={styles.expiredInfoTitle}>Last payment failed</Text>

          <Text style={styles.expiredInfoText}>
            Razorpay may still be retrying your AutoPay. Make sure your UPI
            account has ₹300 available. If retries are exhausted, press Retry
            payment to set up AutoPay again.
            {subscription?.currentPeriodEnd
              ? ` Access continues until ${formatDate(
                  subscription.currentPeriodEnd,
                )}.`
              : ""}
          </Text>
        </View>
      );
    }

    if (isCancelled) {
      return (
        <View style={[styles.statusInfo, styles.expiredInfo]}>
          <Text style={styles.expiredInfoTitle}>Subscription cancelled</Text>

          <Text style={styles.expiredInfoText}>
            AutoPay is cancelled and you will not be charged again.
            {subscription?.currentPeriodEnd
              ? ` You can use the POS until ${formatDate(
                  subscription.currentPeriodEnd,
                )}.`
              : ""}
          </Text>
        </View>
      );
    }

    if (isExpired) {
      return (
        <View style={[styles.statusInfo, styles.expiredInfo]}>
          <Text style={styles.expiredInfoTitle}>Subscription Expired</Text>

          <Text style={styles.expiredInfoText}>
            Your free trial or previous subscription has expired. Subscribe
            below to continue using Restaurant POS.
          </Text>
        </View>
      );
    }

    return null;
  };

  if (loading) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator size="large" color={COLORS.chili} />

        <Text style={styles.loadingText}>Loading subscription...</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.container}
      showsVerticalScrollIndicator={false}
    >
      <View style={styles.header}>
        <View style={styles.crownWrap}>
          <Text style={styles.crown}>♛</Text>
        </View>

        <Text style={styles.heading}>Restaurant POS Subscription</Text>

        <Text style={styles.subtitle}>Simple pricing for your restaurant</Text>
      </View>

      {/* Current subscription */}
      <View style={styles.panel}>
        <View style={styles.summaryRow}>
          <View style={styles.summaryColumn}>
            <Text style={styles.label}>Current Plan</Text>

            <Text style={styles.planName}>{subscription?.plan || "TRIAL"}</Text>
          </View>

          <View style={styles.summaryColumn}>
            <Text style={styles.label}>Status</Text>

            <View
              style={[
                styles.statusBadge,
                isActive
                  ? styles.badgeActive
                  : isTrial
                    ? styles.badgeTrial
                    : styles.badgeExpired,
              ]}
            >
              <Text
                style={[
                  styles.statusBadgeText,
                  isActive
                    ? styles.badgeActiveText
                    : isTrial
                      ? styles.badgeTrialText
                      : styles.badgeExpiredText,
                ]}
              >
                {status}
              </Text>
            </View>
          </View>

          <View style={styles.summaryColumn}>
            <Text style={styles.label}>Remaining</Text>

            <Text
              style={[
                styles.remaining,
                isActive && styles.remainingActive,
                !isActive && !isTrial && styles.remainingExpired,
              ]}
            >
              {isTrial
                ? `${daysRemaining} day${daysRemaining === 1 ? "" : "s"}`
                : isActive
                  ? "Active"
                  : isPastDue
                    ? "Payment failed"
                    : isCancelled
                      ? "Cancelled"
                      : "Expired"}
            </Text>
          </View>
        </View>

        {renderStatusMessage()}
      </View>

      {/* Basic plan */}
      <View style={styles.planCard}>
        <View style={styles.planTop}>
          <View style={styles.planTopRow}>
            <View>
              <Text style={styles.planKicker}>RESTAURANT POS</Text>

              <Text style={styles.planTitle}>Basic Plan</Text>
            </View>

            <Text style={styles.cardIcon}>▣</Text>
          </View>

          <View style={styles.priceRow}>
            <Text style={styles.price}>₹300</Text>
            <Text style={styles.pricePeriod}> / month</Text>
          </View>
        </View>

        <View style={styles.planContent}>
          <Text style={styles.featuresTitle}>Everything included</Text>

          <View style={styles.featuresGrid}>
            {FEATURES.map((feature) => (
              <View key={feature} style={styles.feature}>
                <Text style={styles.check}>✓</Text>
                <Text style={styles.featureText}>{feature}</Text>
              </View>
            ))}
          </View>

          <TouchableOpacity
            activeOpacity={0.85}
            onPress={handleSubscribe}
            disabled={creating || isActive}
            style={[
              styles.subscribeButton,
              isActive && styles.subscribeButtonActive,
              creating && styles.subscribeButtonWaiting,
            ]}
          >
            {creating ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={styles.subscribeButtonText}>{buttonLabel}</Text>
            )}
          </TouchableOpacity>

          {!isActive && (
            <Text style={styles.secureNote}>
              Secure UPI AutoPay through Razorpay. Authorize once, renews
              monthly.
            </Text>
          )}
        </View>
      </View>

      {/* Feedback message */}
      {!!message && (
        <View
          style={[
            styles.messageBox,
            messageType === "success" && styles.messageSuccess,
            messageType === "error" && styles.messageError,
            messageType === "info" && styles.messageInfo,
          ]}
        >
          <Text
            style={[
              styles.messageText,
              messageType === "success" && styles.messageSuccessText,
              messageType === "error" && styles.messageErrorText,
              messageType === "info" && styles.messageInfoText,
            ]}
          >
            {message}
          </Text>
        </View>
      )}

      <TouchableOpacity
        style={styles.refreshButton}
        onPress={() => loadSubscription()}
      >
        <Text style={styles.refreshButtonText}>Refresh Subscription</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const COLORS = {
  ink: "#1c1a17",
  paper: "#fbf9f4",
  paperDim: "#f2ede1",
  chili: "#e4572e",
  chiliDark: "#c43f1a",
  herb: "#3f6b4f",
  herbDark: "#2d4f39",
  stone: "#6b6459",
  stoneLight: "#a49c8d",
  line: "#ddd4c2",
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.paper,
  },
  container: {
    padding: 18,
    paddingBottom: 40,
  },
  loadingScreen: {
    flex: 1,
    backgroundColor: COLORS.paperDim,
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    marginTop: 14,
    color: COLORS.stone,
    fontSize: 15,
  },
  header: {
    alignItems: "center",
    marginTop: 12,
    marginBottom: 28,
  },
  crownWrap: {
    width: 58,
    height: 58,
    borderRadius: 30,
    backgroundColor: "#fdece6",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 14,
  },
  crown: {
    fontSize: 32,
    color: COLORS.chili,
  },
  heading: {
    fontSize: 25,
    fontWeight: "900",
    color: COLORS.ink,
    textAlign: "center",
  },
  subtitle: {
    fontSize: 14,
    color: COLORS.stone,
    marginTop: 7,
  },
  panel: {
    backgroundColor: "#fffdf8",
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 16,
    padding: 18,
    marginBottom: 24,
  },
  summaryRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 12,
  },
  summaryColumn: {
    flexGrow: 1,
    minWidth: 90,
  },
  label: {
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.stone,
    marginBottom: 7,
  },
  planName: {
    fontSize: 22,
    fontWeight: "800",
    color: COLORS.ink,
  },
  statusBadge: {
    alignSelf: "flex-start",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: "800",
  },
  badgeActive: {
    backgroundColor: "#eaf3ee",
  },
  badgeActiveText: {
    color: COLORS.herbDark,
  },
  badgeTrial: {
    backgroundColor: "#e9eef5",
  },
  badgeTrialText: {
    color: "#35537d",
  },
  badgeExpired: {
    backgroundColor: "#fdece6",
  },
  badgeExpiredText: {
    color: COLORS.chiliDark,
  },
  remaining: {
    fontSize: 16,
    fontWeight: "800",
    color: COLORS.ink,
  },
  remainingActive: {
    color: COLORS.herbDark,
  },
  remainingExpired: {
    color: COLORS.chiliDark,
  },
  statusInfo: {
    padding: 14,
    borderRadius: 12,
    borderWidth: 1,
    marginTop: 20,
  },
  trialInfo: {
    backgroundColor: "#eef2f8",
    borderColor: "#c7d4e6",
  },
  trialInfoTitle: {
    color: "#2a415f",
    fontWeight: "800",
    fontSize: 15,
  },
  trialInfoText: {
    color: "#35537d",
    marginTop: 5,
    lineHeight: 21,
  },
  trialInfoSub: {
    color: "#4c6a92",
    marginTop: 8,
    fontSize: 12,
  },
  bold: {
    fontWeight: "800",
  },
  activeInfo: {
    backgroundColor: "#eaf3ee",
    borderColor: "#bfe0cd",
  },
  activeInfoTitle: {
    color: COLORS.herbDark,
    fontWeight: "800",
    fontSize: 15,
  },
  activeInfoText: {
    color: COLORS.herbDark,
    marginTop: 5,
    lineHeight: 21,
  },
  activeInfoSub: {
    color: COLORS.herb,
    marginTop: 8,
    fontSize: 12,
  },
  expiredInfo: {
    backgroundColor: "#fdece6",
    borderColor: "#f3c3b0",
  },
  expiredInfoTitle: {
    color: COLORS.chiliDark,
    fontWeight: "800",
    fontSize: 15,
  },
  expiredInfoText: {
    color: COLORS.chiliDark,
    marginTop: 6,
    lineHeight: 21,
  },
  planCard: {
    backgroundColor: "#fffdf8",
    borderWidth: 2,
    borderColor: COLORS.chili,
    borderRadius: 16,
    overflow: "hidden",
  },
  planTop: {
    backgroundColor: COLORS.chili,
    padding: 22,
  },
  planTopRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  planKicker: {
    color: "#fbd9cb",
    fontSize: 11,
    fontWeight: "700",
    letterSpacing: 1,
  },
  planTitle: {
    color: COLORS.paper,
    fontSize: 28,
    fontWeight: "900",
    marginTop: 5,
  },
  cardIcon: {
    color: "#ffffff",
    fontSize: 30,
  },
  priceRow: {
    flexDirection: "row",
    alignItems: "baseline",
    marginTop: 18,
  },
  price: {
    color: COLORS.paper,
    fontSize: 43,
    fontWeight: "900",
  },
  pricePeriod: {
    color: "#fbd9cb",
    fontSize: 15,
  },
  planContent: {
    padding: 20,
  },
  featuresTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: COLORS.ink,
    marginBottom: 16,
  },
  featuresGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 13,
  },
  feature: {
    width: "47%",
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  check: {
    color: COLORS.herb,
    fontWeight: "900",
    fontSize: 18,
  },
  featureText: {
    flex: 1,
    color: COLORS.ink,
    fontSize: 12,
  },
  subscribeButton: {
    minHeight: 52,
    backgroundColor: COLORS.chili,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 12,
    marginTop: 28,
  },
  subscribeButtonActive: {
    backgroundColor: COLORS.herb,
  },
  subscribeButtonWaiting: {
    backgroundColor: COLORS.stoneLight,
  },
  subscribeButtonText: {
    color: "#ffffff",
    fontSize: 14,
    fontWeight: "800",
    textAlign: "center",
  },
  secureNote: {
    color: COLORS.stoneLight,
    textAlign: "center",
    fontSize: 11,
    marginTop: 12,
    lineHeight: 17,
  },
  messageBox: {
    marginTop: 20,
    padding: 15,
    borderWidth: 1,
    borderRadius: 12,
  },
  messageSuccess: {
    backgroundColor: "#eaf3ee",
    borderColor: "#bfe0cd",
  },
  messageError: {
    backgroundColor: "#fdece6",
    borderColor: "#f3c3b0",
  },
  messageInfo: {
    backgroundColor: "#eef2f8",
    borderColor: "#c7d4e6",
  },
  messageText: {
    fontSize: 13,
    lineHeight: 20,
  },
  messageSuccessText: {
    color: COLORS.herbDark,
  },
  messageErrorText: {
    color: COLORS.chiliDark,
  },
  messageInfoText: {
    color: "#35537d",
  },
  refreshButton: {
    alignSelf: "center",
    padding: 14,
    marginTop: 12,
  },
  refreshButtonText: {
    color: COLORS.chiliDark,
    fontWeight: "700",
  },
});
