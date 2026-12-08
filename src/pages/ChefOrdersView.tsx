import { useAudioPlayer } from "expo-audio";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import { getKitchenOrders, updateOrderStatus } from "../apis/api";

import { setKitchenCount } from "../utils/kitchenBadge";

const notificationSound = require("../assets/new-order.mp3");

type KitchenItem = {
  id: string | number;
  quantity: number;
  menuItem?: {
    name?: string;
  };
};

type KitchenOrder = {
  id: string | number;
  orderNumber: string | number;
  createdAt: string;
  orderType: string;
  status?: string;
  table?: {
    tableName?: string;
  };
  specialInstructions?: string;
  orderItems?: KitchenItem[];
};

const COLORS = {
  ink: "#1c1a17",
  paper: "#fbf9f4",
  paperDim: "#f2ede1",
  white: "#fffdf8",
  chili: "#e4572e",
  chiliDark: "#c43f1a",
  herb: "#3f6b4f",
  herbDark: "#2d4f39",
  amber: "#c9892f",
  amberDark: "#9c6a1f",
  stone: "#6b6459",
  stoneLight: "#a49c8d",
  line: "#ddd4c2",
};

export default function ChefOrdersView() {
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(true);
  const [updatingOrderId, setUpdatingOrderId] = useState<
    string | number | null
  >(null);

  const previousCount = useRef(0);
  const mounted = useRef(true);

  const player = useAudioPlayer(notificationSound);

  // Calculate total quantities across all order items.
  const getTotalItems = (order: KitchenOrder): number => {
    return (order.orderItems || []).reduce(
      (sum, item) => sum + (Number(item.quantity) || 0),
      0,
    );
  };

  // Calculate how long an order has been waiting.
  const getElapsedLabel = (createdAt: string): string => {
    if (!createdAt) return "";

    const minutes = Math.max(
      0,
      Math.floor((Date.now() - new Date(createdAt).getTime()) / 60000),
    );

    if (minutes < 1) return "just now";

    if (minutes < 60) {
      return minutes === 1 ? "1 min ago" : `${minutes} min ago`;
    }

    const hours = Math.floor(minutes / 60);

    return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  };

  // Load pending kitchen orders.
  const loadOrders = useCallback(async () => {
    try {
      const data = await getKitchenOrders();

      const list: KitchenOrder[] = Array.isArray(data) ? [...data] : [];

      // Oldest orders first.
      list.sort(
        (a, b) =>
          new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime(),
      );

      if (!mounted.current) return;

      // Play sound only when new orders arrive after initial loading.
      if (previousCount.current !== 0 && list.length > previousCount.current) {
        try {
          player.seekTo(0);
          player.play();
        } catch (audioError) {
          console.warn("Notification sound failed:", audioError);
        }
      }

      previousCount.current = list.length;

      setOrders(list);
      setMsg(list.length === 0 ? "No kitchen orders." : "");

      // Update the badge used by the sidebar.
      try {
        await setKitchenCount(list.length);
      } catch (storageError) {
        console.warn("Kitchen badge storage failed:", storageError);
      }
    } catch (error) {
      console.error("Kitchen orders loading failed:", error);

      if (mounted.current) {
        setMsg("Failed to load kitchen orders.");
      }
    } finally {
      if (mounted.current) {
        setLoading(false);
      }
    }
  }, [player]);

  // Initial loading and automatic refresh every 5 seconds.
  useEffect(() => {
    mounted.current = true;

    loadOrders();

    const intervalId = setInterval(() => {
      loadOrders();
    }, 5000);

    return () => {
      mounted.current = false;
      clearInterval(intervalId);
    };
  }, [loadOrders]);

  // Mark an order as READY.
  const handleStatus = async (orderId: string | number) => {
    Alert.alert("Confirm Order", "Mark this order as READY?", [
      {
        text: "Cancel",
        style: "cancel",
      },
      {
        text: "Mark Ready",
        onPress: async () => {
          try {
            setUpdatingOrderId(orderId);

            await updateOrderStatus(orderId, "READY");

            await loadOrders();
          } catch (error) {
            console.error("Order status update failed:", error);

            Alert.alert("Error", "Unable to update order. Please try again.");
          } finally {
            if (mounted.current) {
              setUpdatingOrderId(null);
            }
          }
        },
      },
    ]);
  };

  const formatDate = (date: string) => {
    if (!date) return "";

    const parsed = new Date(date);

    if (Number.isNaN(parsed.getTime())) return "";

    return parsed.toLocaleString();
  };

  const renderOrder = (order: KitchenOrder) => {
    const totalItems = getTotalItems(order);
    const isDineIn = order.orderType === "DINE_IN";
    const isUpdating = updatingOrderId === order.id;

    return (
      <View key={String(order.id)} style={styles.orderCard}>
        {/* Order header */}
        <View style={styles.orderHeader}>
          <View style={styles.orderHeaderLeft}>
            <Text style={styles.orderNumber}>#{order.orderNumber}</Text>

            <Text style={styles.timestamp}>{formatDate(order.createdAt)}</Text>

            <Text style={styles.elapsed}>
              {getElapsedLabel(order.createdAt)}
            </Text>

            <View style={styles.badges}>
              <View
                style={[
                  styles.typeBadge,
                  isDineIn ? styles.dineInBadge : styles.takeawayBadge,
                ]}
              >
                <Text
                  style={[
                    styles.typeBadgeText,
                    isDineIn ? styles.dineInText : styles.takeawayText,
                  ]}
                >
                  {isDineIn ? "🍽 DINE IN" : "🥡 TAKEAWAY"}
                </Text>
              </View>

              {totalItems >= 5 && (
                <View style={styles.largeBadge}>
                  <Text style={styles.largeBadgeText}>Large Order</Text>
                </View>
              )}
            </View>
          </View>

          <View style={styles.pendingBadge}>
            <Text style={styles.pendingText}>Pending</Text>
          </View>
        </View>

        {/* Order details */}
        <View style={styles.orderBody}>
          {isDineIn && order.table && (
            <View style={styles.tableLine}>
              <Text style={styles.tableLabel}>Table: </Text>
              <Text style={styles.tableValue}>{order.table.tableName}</Text>
            </View>
          )}

          {/* Kitchen instructions */}
          {order.specialInstructions?.trim() !== "" &&
            order.specialInstructions && (
              <View style={styles.notesBox}>
                <Text style={styles.notesTitle}>📝 Kitchen Notes</Text>

                <Text style={styles.notesBody}>
                  {order.specialInstructions}
                </Text>
              </View>
            )}

          <Text style={styles.totalItems}>Total Items: {totalItems}</Text>

          {/* Individual items */}
          <View style={styles.itemsContainer}>
            {(order.orderItems || []).map((item) => (
              <View key={String(item.id)} style={styles.itemRow}>
                <Text style={styles.itemName}>
                  {item.menuItem?.name || "Unknown Item"}
                </Text>

                <Text style={styles.itemQuantity}>x{item.quantity}</Text>
              </View>
            ))}
          </View>

          {/* Ready button */}
          <TouchableOpacity
            activeOpacity={0.8}
            disabled={isUpdating}
            onPress={() => handleStatus(order.id)}
            style={[styles.readyButton, isUpdating && styles.disabledButton]}
          >
            {isUpdating ? (
              <ActivityIndicator color={COLORS.paper} />
            ) : (
              <Text style={styles.readyButtonText}>Mark as READY</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.container}>
      {/* Screen heading */}
      <View style={styles.screenHeader}>
        <View>
          <Text style={styles.title}>Kitchen Display</Text>
          <Text style={styles.subtitle}>Pending Orders</Text>
        </View>

        <View style={styles.counter}>
          <Text style={styles.counterLabel}>ACTIVE ORDERS</Text>
          <Text style={styles.counterValue}>{orders.length}</Text>
        </View>
      </View>

      {/* Loading */}
      {loading && (
        <View style={styles.centerMessage}>
          <ActivityIndicator size="large" color={COLORS.chili} />

          <Text style={styles.loadingText}>Loading Kitchen Orders...</Text>
        </View>
      )}

      {/* Empty/error message */}
      {!loading && msg !== "" && (
        <View style={styles.centerMessage}>
          <Text style={styles.emptyText}>{msg}</Text>
        </View>
      )}

      {/* Order list */}
      <ScrollView
        style={styles.orderList}
        contentContainerStyle={styles.orderListContent}
        showsVerticalScrollIndicator={false}
      >
        {orders.map(renderOrder)}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.paperDim,
    padding: 16,
  },

  screenHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 20,
  },

  title: {
    fontSize: 27,
    fontWeight: "900",
    color: COLORS.ink,
  },

  subtitle: {
    fontSize: 14,
    color: COLORS.stone,
    marginTop: 3,
  },

  counter: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 9,
    minWidth: 105,
  },

  counterLabel: {
    color: COLORS.stone,
    fontSize: 9,
    fontWeight: "700",
    letterSpacing: 1,
  },

  counterValue: {
    color: COLORS.chili,
    fontSize: 27,
    fontWeight: "900",
    marginTop: 3,
  },

  centerMessage: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 35,
  },

  loadingText: {
    marginTop: 12,
    color: COLORS.stone,
    fontSize: 14,
  },

  emptyText: {
    color: COLORS.stoneLight,
    fontSize: 15,
  },

  orderList: {
    flex: 1,
  },

  orderListContent: {
    paddingBottom: 35,
    gap: 16,
  },

  orderCard: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderLeftWidth: 7,
    borderLeftColor: COLORS.amber,
    borderRadius: 12,
    overflow: "hidden",
    elevation: 2,
  },

  orderHeader: {
    padding: 14,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },

  orderHeaderLeft: {
    flex: 1,
    paddingRight: 8,
  },

  orderNumber: {
    color: COLORS.ink,
    fontSize: 23,
    fontWeight: "900",
  },

  timestamp: {
    color: COLORS.stoneLight,
    fontSize: 11,
    marginTop: 4,
  },

  elapsed: {
    color: COLORS.chiliDark,
    fontSize: 12,
    fontWeight: "800",
    marginTop: 3,
  },

  badges: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: 7,
    marginTop: 10,
  },

  typeBadge: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 20,
  },

  dineInBadge: {
    backgroundColor: "#e9eef5",
  },

  takeawayBadge: {
    backgroundColor: "#eaf3ee",
  },

  typeBadgeText: {
    fontSize: 10,
    fontWeight: "700",
  },

  dineInText: {
    color: "#35537d",
  },

  takeawayText: {
    color: COLORS.herbDark,
  },

  largeBadge: {
    backgroundColor: "#fdece6",
    borderRadius: 20,
    paddingHorizontal: 9,
    paddingVertical: 5,
  },

  largeBadgeText: {
    color: COLORS.chiliDark,
    fontSize: 10,
    fontWeight: "800",
  },

  pendingBadge: {
    backgroundColor: "#fbeedc",
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 20,
  },

  pendingText: {
    color: COLORS.amberDark,
    fontSize: 11,
    fontWeight: "700",
  },

  orderBody: {
    padding: 14,
  },

  tableLine: {
    flexDirection: "row",
    marginBottom: 14,
  },

  tableLabel: {
    color: COLORS.stone,
    fontWeight: "800",
    fontSize: 13,
  },

  tableValue: {
    color: COLORS.ink,
    fontSize: 13,
  },

  notesBox: {
    backgroundColor: "#fbf1da",
    borderWidth: 1,
    borderColor: "#e3c488",
    borderRadius: 10,
    padding: 12,
    marginBottom: 14,
  },

  notesTitle: {
    color: COLORS.amberDark,
    fontWeight: "800",
    fontSize: 13,
  },

  notesBody: {
    color: COLORS.ink,
    fontSize: 13,
    marginTop: 5,
    lineHeight: 20,
  },

  totalItems: {
    color: COLORS.stone,
    fontSize: 13,
    marginBottom: 12,
  },

  itemsContainer: {
    gap: 9,
  },

  itemRow: {
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 10,
    backgroundColor: COLORS.paperDim,
    padding: 12,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },

  itemName: {
    color: COLORS.ink,
    fontSize: 14,
    fontWeight: "600",
    flex: 1,
  },

  itemQuantity: {
    color: COLORS.chili,
    fontSize: 20,
    fontWeight: "900",
    marginLeft: 10,
  },

  readyButton: {
    marginTop: 20,
    backgroundColor: COLORS.herb,
    borderRadius: 9,
    paddingVertical: 15,
    alignItems: "center",
    justifyContent: "center",
  },

  disabledButton: {
    opacity: 0.6,
  },

  readyButtonText: {
    color: COLORS.paper,
    fontSize: 14,
    fontWeight: "800",
  },
});
