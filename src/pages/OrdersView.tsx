import * as Print from "expo-print";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  useWindowDimensions,
  View,
} from "react-native";

import { deleteOrder, getBusinessProfile, getOrders } from "../apis/api";
import { getRoleFromToken } from "../auth";

type OrderItem = {
  id: string | number;
  price?: number;
  quantity?: number;
  taxRate?: number;
  taxAmount?: number;
  lineTotal?: number;
  specialInstructions?: string;
  menuItem?: { name?: string };
};

type Order = {
  id: string | number;
  orderNumber?: string;
  orderType?: string;
  orderChannel?: string;
  paymentStatus?: string;
  status?: string;
  createdAt?: string;
  subtotal?: number;
  taxAmount?: number;
  totalAmount?: number;
  discountPercent?: number;
  discountAmount?: number;
  cashAmount?: number;
  onlineAmount?: number;
  specialInstructions?: string;
  table?: { tableName?: string } | null;
  orderItems?: OrderItem[];
};

type BusinessProfile = {
  businessName?: string;
  name?: string;
  address?: string;
  phone?: string;
  gstNumber?: string;
  gstEnabled?: boolean;
};

type Channel = "ALL" | "POS" | "SWIGGY" | "ZOMATO";

const COLORS = {
  ink: "#1c1a17",
  paper: "#fbf9f4",
  background: "#f2ede1",
  chili: "#e4572e",
  chiliDark: "#c43f1a",
  herb: "#3f6b4f",
  herbDark: "#2d4f39",
  mustard: "#f2a93b",
  stone: "#6b6459",
  stoneLight: "#a49c8d",
  line: "#ddd4c2",
  white: "#fffdf8",
  paleGreen: "#eaf3ee",
  paleRed: "#fdece6",
  paleAmber: "#fdf1da",
  brown: "#633806",
};

const MAX_ITEMS_ON_CARD = 3;

const money = (value: number) =>
  `₹${value.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const formatDate = (date?: string) => {
  if (!date) return "";

  const parsed = new Date(date);
  if (Number.isNaN(parsed.getTime())) return "";

  return parsed.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

const escapeHtml = (value: unknown) =>
  String(value ?? "").replace(/[&<>"']/g, (character) => {
    const entities: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };
    return entities[character];
  });

export default function OrdersView() {
  const { width } = useWindowDimensions();
  const isTablet = width >= 768;
  const columns = width >= 1100 ? 3 : isTablet ? 2 : 1;
  const pad = isTablet ? 18 : 12;

  const [orders, setOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);

  const [searchOrderNumber, setSearchOrderNumber] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [channelFilter, setChannelFilter] = useState<Channel>("ALL");

  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
  const [businessProfile, setBusinessProfile] =
    useState<BusinessProfile | null>(null);
  const [printingId, setPrintingId] = useState<string | number | null>(null);

  const [role, setRole] = useState<string>("USER");
  const [roleLoading, setRoleLoading] = useState(true);

  const firstLoadRef = useRef(true);
  const mountedRef = useRef(true);

  useEffect(() => {
    let active = true;

    const loadRole = async () => {
      try {
        const tokenRole = await getRoleFromToken();

        if (active) {
          const normalizedRole = String(tokenRole || "USER")
            .trim()
            .toUpperCase()
            .replace(/^ROLE_/, "");

          setRole(normalizedRole);
        }
      } catch (error) {
        console.error("Failed to load role:", error);
        if (active) setRole("USER");
      } finally {
        if (active) setRoleLoading(false);
      }
    };

    loadRole();

    return () => {
      active = false;
    };
  }, []);

  const isAdmin = role === "ADMIN";

  const loadOrders = useCallback(async (silent = false) => {
    try {
      if (!silent && firstLoadRef.current && mountedRef.current) {
        setLoading(true);
      }

      const response = await getOrders();
      const data = Array.isArray(response) ? response : response?.data;

      const orderList: Order[] = Array.isArray(data) ? data : [];

      if (mountedRef.current) {
        setOrders((previous) =>
          JSON.stringify(previous) !== JSON.stringify(orderList)
            ? orderList
            : previous,
        );

        firstLoadRef.current = false;
      }
    } catch (error) {
      console.error("Error loading orders:", error);
    } finally {
      if (mountedRef.current && !silent) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    mountedRef.current = true;

    loadOrders(false);

    const intervalId = setInterval(() => {
      loadOrders(true);
    }, 5000);

    return () => {
      mountedRef.current = false;
      clearInterval(intervalId);
    };
  }, [loadOrders]);

  useEffect(() => {
    let active = true;

    const loadProfile = async () => {
      try {
        const profile = await getBusinessProfile();

        if (active && profile) {
          setBusinessProfile(profile);
        }
      } catch (error) {
        console.error("Failed to load business profile:", error);
      }
    };

    loadProfile();

    return () => {
      active = false;
    };
  }, []);

  const getCashAmount = (order: Order) => Number(order.cashAmount || 0);

  const getOnlineAmount = (order: Order) => Number(order.onlineAmount || 0);

  const getPaidAmount = (order: Order) =>
    getCashAmount(order) + getOnlineAmount(order);

  const getSubtotal = (order: Order) => {
    if (order.subtotal !== undefined && order.subtotal !== null) {
      return Number(order.subtotal || 0);
    }

    return (order.orderItems || []).reduce(
      (sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0),
      0,
    );
  };

  const getTaxAmount = (order: Order) => {
    if (order.taxAmount !== undefined && order.taxAmount !== null) {
      return Number(order.taxAmount || 0);
    }

    return (order.orderItems || []).reduce(
      (sum, item) => sum + Number(item.taxAmount || 0),
      0,
    );
  };

  const getDiscountAmount = (order: Order) => Number(order.discountAmount || 0);

  const getDiscountPercent = (order: Order) =>
    Number(order.discountPercent || 0);

  const getTotal = (order: Order) => {
    if (order.totalAmount !== undefined && order.totalAmount !== null) {
      return Number(order.totalAmount || 0);
    }

    return getSubtotal(order) - getDiscountAmount(order) + getTaxAmount(order);
  };

  const getBalanceDue = (order: Order) =>
    Math.max(0, getTotal(order) - getPaidAmount(order));

  const getPaymentStatus = (order: Order) => {
    const status = String(order.paymentStatus || "").toUpperCase();

    if (
      status === "PAID" ||
      status === "PARTIALLY_PAID" ||
      status === "UNPAID"
    ) {
      return status.replace("_", " ");
    }

    const paid = getPaidAmount(order);

    if (paid >= getTotal(order)) return "PAID";
    if (paid > 0) return "PARTIALLY PAID";

    return "UNPAID";
  };

  const getPaymentStyle = (label: string) => {
    if (label === "PAID") return styles.payGreen;
    if (label === "PARTIALLY PAID") return styles.payYellow;
    return styles.payRed;
  };

  const getTotalItems = (order: Order) =>
    (order.orderItems || []).reduce(
      (sum, item) => sum + Number(item.quantity || 0),
      0,
    );

  const getOrderType = (order: Order) =>
    order.orderType === "TAKEAWAY"
      ? { label: "Takeaway", icon: "🥡" }
      : { label: "Dine In", icon: "🍽️" };

  const getOrderChannel = (order: Order) => {
    switch (String(order.orderChannel || "POS").toUpperCase()) {
      case "SWIGGY":
        return "Swiggy";
      case "ZOMATO":
        return "Zomato";
      default:
        return "Direct POS";
    }
  };

  const getChannelKey = (order: Order): Exclude<Channel, "ALL"> => {
    const channel = String(order.orderChannel || "POS").toUpperCase();

    if (channel === "SWIGGY" || channel === "ZOMATO") {
      return channel;
    }

    return "POS";
  };

  const getStatusStyle = (status?: string) => {
    switch (status?.toUpperCase()) {
      case "READY":
      case "COMPLETED":
        return styles.statusGreen;
      case "PENDING":
        return styles.statusYellow;
      default:
        return styles.statusGrey;
    }
  };

  const clearFilters = () => {
    setSearchOrderNumber("");
    setFromDate("");
    setToDate("");
    setChannelFilter("ALL");
  };

  const searchDateOrders = useMemo(() => {
    return orders.filter((order) => {
      const search = searchOrderNumber.trim().toLowerCase();

      const matchesNumber =
        !search ||
        String(order.orderNumber || "")
          .toLowerCase()
          .includes(search);

      if (!matchesNumber) return false;

      if (fromDate || toDate) {
        if (!order.createdAt) return false;

        const orderDate = new Date(order.createdAt);

        if (Number.isNaN(orderDate.getTime())) return false;

        const dateString = [
          orderDate.getFullYear(),
          String(orderDate.getMonth() + 1).padStart(2, "0"),
          String(orderDate.getDate()).padStart(2, "0"),
        ].join("-");

        if (fromDate && dateString < fromDate) return false;
        if (toDate && dateString > toDate) return false;
      }

      return true;
    });
  }, [orders, searchOrderNumber, fromDate, toDate]);

  const channelCounts = useMemo(() => {
    return searchDateOrders.reduce(
      (counts, order) => {
        counts[getChannelKey(order)] += 1;
        return counts;
      },
      { POS: 0, SWIGGY: 0, ZOMATO: 0 },
    );
  }, [searchDateOrders]);

  const filteredOrders = useMemo(
    () =>
      channelFilter === "ALL"
        ? searchDateOrders
        : searchDateOrders.filter(
            (order) => getChannelKey(order) === channelFilter,
          ),
    [searchDateOrders, channelFilter],
  );

  const filteredTotal = useMemo(
    () =>
      filteredOrders.reduce((sum, order) => {
        if (order.totalAmount !== undefined && order.totalAmount !== null) {
          return sum + Number(order.totalAmount || 0);
        }
        const sub = (order.orderItems || []).reduce(
          (s, i) => s + Number(i.price || 0) * Number(i.quantity || 0),
          0,
        );
        return sum + sub;
      }, 0),
    [filteredOrders],
  );

  const channelButtons: {
    key: Channel;
    label: string;
    count: number;
  }[] = [
    { key: "ALL", label: "All", count: searchDateOrders.length },
    { key: "POS", label: "🍽️ POS", count: channelCounts.POS },
    { key: "SWIGGY", label: "🛵 Swiggy", count: channelCounts.SWIGGY },
    { key: "ZOMATO", label: "🍴 Zomato", count: channelCounts.ZOMATO },
  ];

  const hasFilters =
    !!searchOrderNumber || !!fromDate || !!toDate || channelFilter !== "ALL";

  const handleDelete = (order: Order) => {
    if (!isAdmin) {
      Alert.alert("Permission denied", "Only admin can delete orders.");
      return;
    }

    Alert.alert(
      "Delete Order",
      `Are you sure you want to delete ${
        order.orderNumber || "this order"
      }? This action cannot be undone.`,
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
              await deleteOrder(order.id);

              setOrders((previous) =>
                previous.filter((item) => item.id !== order.id),
              );

              if (selectedOrder?.id === order.id) {
                setSelectedOrder(null);
              }

              Alert.alert("Deleted", "Order deleted successfully.");

              await loadOrders(true);
            } catch (error: any) {
              console.error("Delete failed:", error?.response?.data || error);

              Alert.alert(
                "Delete failed",
                error?.response?.data?.message ||
                  "Unable to delete this order. Please try again.",
              );
            }
          },
        },
      ],
    );
  };

  const buildReceiptHtml = (order: Order) => {
    const items = (order.orderItems || [])
      .map((item) => {
        const price = Number(item.price || 0);
        const quantity = Number(item.quantity || 0);
        const lineTotal = Number(item.lineTotal || 0) || price * quantity;

        return `
          <tr>
            <td>
              ${escapeHtml(item.menuItem?.name || "Item")}
              <br/>
              <small>${quantity} × ${money(price)}</small>
              ${
                item.specialInstructions
                  ? `<br/><small>${escapeHtml(item.specialInstructions)}</small>`
                  : ""
              }
            </td>
            <td class="right">${money(lineTotal)}</td>
          </tr>
          ${
            Number(item.taxAmount || 0) > 0
              ? `<tr><td><small>GST ${Number(item.taxRate || 0).toFixed(2)}%</small></td><td class="right"><small>${money(Number(item.taxAmount))}</small></td></tr>`
              : ""
          }
        `;
      })
      .join("");

    const businessName =
      businessProfile?.businessName || businessProfile?.name || "Restaurant";

    const subtotal = getSubtotal(order);
    const discount = getDiscountAmount(order);
    const tax = getTaxAmount(order);
    const total = getTotal(order);

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1"/>
        <style>
          body {
            font-family: Arial, sans-serif;
            color: #111;
            padding: 12px;
            font-size: 12px;
          }
          .center { text-align: center; }
          .right { text-align: right; }
          h2 { margin: 4px 0; font-size: 19px; }
          p { margin: 4px 0; }
          hr { border: 0; border-top: 1px dashed #555; margin: 10px 0; }
          table { width: 100%; border-collapse: collapse; }
          td { padding: 6px 0; vertical-align: top; }
          .total { font-size: 17px; font-weight: bold; }
          .small { font-size: 10px; }
        </style>
      </head>
      <body>
        <div class="center">
          <h2>${escapeHtml(businessName)}</h2>
          <p>${escapeHtml(businessProfile?.address || "")}</p>
          <p>${escapeHtml(businessProfile?.phone || "")}</p>
          ${
            businessProfile?.gstNumber
              ? `<p>GSTIN: ${escapeHtml(businessProfile.gstNumber)}</p>`
              : ""
          }
          <hr/>
          <strong>ORDER RECEIPT</strong>
          <p>Order: ${escapeHtml(order.orderNumber)}</p>
          <p>${escapeHtml(formatDate(order.createdAt))}</p>
          <p>${escapeHtml(getOrderType(order).label)} | ${escapeHtml(getOrderChannel(order))}</p>
          ${
            order.table?.tableName
              ? `<p>Table: ${escapeHtml(order.table.tableName)}</p>`
              : ""
          }
        </div>

        <hr/>
        <table>${items}</table>
        <hr/>

        <table>
          <tr><td>Subtotal</td><td class="right">${money(subtotal)}</td></tr>
          ${
            discount > 0
              ? `<tr><td>Discount (${getDiscountPercent(order).toFixed(2)}%)</td><td class="right">-${money(discount)}</td></tr>`
              : ""
          }
          <tr><td>GST / Tax</td><td class="right">${money(tax)}</td></tr>
          <tr class="total"><td>Total</td><td class="right">${money(total)}</td></tr>
          <tr><td>Cash Received</td><td class="right">${money(getCashAmount(order))}</td></tr>
          <tr><td>Online Received</td><td class="right">${money(getOnlineAmount(order))}</td></tr>
          <tr><td>Total Paid</td><td class="right">${money(getPaidAmount(order))}</td></tr>
          <tr><td>Balance Due</td><td class="right">${money(getBalanceDue(order))}</td></tr>
        </table>

        ${
          order.specialInstructions
            ? `<hr/><p><strong>Order Note:</strong> ${escapeHtml(order.specialInstructions)}</p>`
            : ""
        }

        <hr/>
        <p class="center">Thank you! Visit again.</p>
      </body>
      </html>
    `;
  };

  const handlePrintOrder = async (order: Order) => {
    if (!order || printingId !== null) return;

    setPrintingId(order.id);

    try {
      await Print.printAsync({
        html: buildReceiptHtml(order),
      });
    } catch (error) {
      console.error("Print failed:", error);
      Alert.alert("Print error", "Unable to print this order.");
    } finally {
      setPrintingId(null);
    }
  };

  const renderOrder = ({ item: order }: { item: Order }) => {
    const orderType = getOrderType(order);
    const subtotal = getSubtotal(order);
    const tax = getTaxAmount(order);
    const discount = getDiscountAmount(order);
    const total = getTotal(order);
    const payment = getPaymentStatus(order);
    const items = order.orderItems || [];
    const shown = items.slice(0, MAX_ITEMS_ON_CARD);
    const hidden = items.length - shown.length;

    return (
      <View
        style={[
          styles.orderCard,
          columns > 1 && { flex: 1, marginHorizontal: 6 },
        ]}
      >
        <View style={styles.orderHeader}>
          <View style={styles.orderHeaderLeft}>
            <Text style={styles.orderNumber} numberOfLines={1}>
              {order.orderNumber || "Order"}
            </Text>
            <Text style={styles.dateText}>{formatDate(order.createdAt)}</Text>
          </View>

          <View style={styles.totalBlock}>
            <Text style={styles.totalAmount}>{money(total)}</Text>
            <Text style={[styles.statusBadge, getStatusStyle(order.status)]}>
              {order.status || "UNKNOWN"}
            </Text>
          </View>
        </View>

        <View style={styles.badgeRow}>
          <Text style={styles.typeBadge}>
            {orderType.icon} {orderType.label}
          </Text>
          <Text style={styles.channelBadge}>{getOrderChannel(order)}</Text>
          <Text style={[styles.paymentBadge, getPaymentStyle(payment)]}>
            {payment}
          </Text>
          {order.orderType === "DINE_IN" && !!order.table?.tableName && (
            <Text style={styles.tableBadge}>🪑 {order.table.tableName}</Text>
          )}
        </View>

        {!!order.specialInstructions?.trim() && (
          <View style={styles.noteBox}>
            <Text style={styles.noteText} numberOfLines={2}>
              📝 {order.specialInstructions}
            </Text>
          </View>
        )}

        <View style={styles.sectionDivider} />

        <View style={styles.itemsHeader}>
          <Text style={styles.sectionTitle}>Items</Text>
          <Text style={styles.mutedText}>{getTotalItems(order)} item(s)</Text>
        </View>

        {shown.map((item) => {
          const quantity = Number(item.quantity || 0);
          const price = Number(item.price || 0);
          const lineTotal = Number(item.lineTotal || 0) || price * quantity;

          return (
            <View key={String(item.id)} style={styles.itemRow}>
              <View style={{ flex: 1 }}>
                <Text style={styles.itemName} numberOfLines={2}>
                  {quantity} × {item.menuItem?.name || "Unknown Item"}
                </Text>

                {!!item.specialInstructions?.trim() && (
                  <Text style={styles.itemSubtext} numberOfLines={1}>
                    📝 {item.specialInstructions}
                  </Text>
                )}
              </View>

              <Text style={styles.itemLineTotal}>{money(lineTotal)}</Text>
            </View>
          );
        })}

        {hidden > 0 && (
          <TouchableOpacity onPress={() => setSelectedOrder(order)}>
            <Text style={styles.moreText}>
              + {hidden} more item{hidden > 1 ? "s" : ""} · View details
            </Text>
          </TouchableOpacity>
        )}

        <View style={styles.sectionDivider} />

        <SummaryRow label="Subtotal" value={money(subtotal)} />
        {discount > 0 && (
          <SummaryRow
            label={`Discount (${getDiscountPercent(order).toFixed(2)}%)`}
            value={`- ${money(discount)}`}
            valueColor={COLORS.chiliDark}
          />
        )}
        <SummaryRow label="GST / Tax" value={money(tax)} />

        <View style={styles.grandTotalRow}>
          <Text style={styles.grandTotalLabel}>Total</Text>
          <Text style={styles.grandTotalValue}>{money(total)}</Text>
        </View>

        <View style={styles.actionRow}>
          <TouchableOpacity
            style={styles.detailsButton}
            onPress={() => setSelectedOrder(order)}
          >
            <Text style={styles.detailsButtonText}>View Details</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.printButton}
            onPress={() => handlePrintOrder(order)}
            disabled={printingId === order.id}
          >
            {printingId === order.id ? (
              <ActivityIndicator color={COLORS.white} size="small" />
            ) : (
              <Text style={styles.printButtonText}>🖨 Print</Text>
            )}
          </TouchableOpacity>

          {isAdmin && (
            <TouchableOpacity
              style={styles.deleteButton}
              onPress={() => handleDelete(order)}
            >
              <Text style={styles.deleteButtonText}>🗑</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  };

  if (roleLoading) {
    return (
      <View style={styles.container}>
        <View style={styles.centerContent}>
          <ActivityIndicator size="large" color={COLORS.chili} />
          <Text style={styles.loadingText}>Checking permissions...</Text>
        </View>
      </View>
    );
  }

  // Header + filters scroll together with the list so mobile screens
  // are not eaten up by a fixed filter block.
  const listHeader = (
    <View>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.pageTitle}>Order History</Text>
          <Text style={styles.pageSubtitle}>
            Search and manage your restaurant orders
          </Text>
        </View>
      </View>

      <View style={styles.statsRow}>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Orders</Text>
          <Text style={styles.statValue}>{filteredOrders.length}</Text>
        </View>
        <View style={styles.statCard}>
          <Text style={styles.statLabel}>Total Sales</Text>
          <Text style={[styles.statValue, { color: COLORS.herb }]}>
            {money(filteredTotal)}
          </Text>
        </View>
      </View>

      <View style={styles.filterCard}>
        <View style={isTablet ? styles.filterRowTablet : undefined}>
          <View style={isTablet ? { flex: 2 } : undefined}>
            <Text style={styles.inputLabel}>Search Order Number</Text>
            <TextInput
              style={styles.input}
              value={searchOrderNumber}
              onChangeText={setSearchOrderNumber}
              placeholder="Search by order number..."
              placeholderTextColor={COLORS.stoneLight}
              autoCapitalize="none"
            />
          </View>

          <View style={[styles.dateRow, isTablet && { flex: 2 }]}>
            <View style={{ flex: 1 }}>
              <Text style={styles.inputLabel}>From</Text>
              <TextInput
                style={styles.input}
                value={fromDate}
                onChangeText={setFromDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={COLORS.stoneLight}
                keyboardType="numbers-and-punctuation"
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.inputLabel}>To</Text>
              <TextInput
                style={styles.input}
                value={toDate}
                onChangeText={setToDate}
                placeholder="YYYY-MM-DD"
                placeholderTextColor={COLORS.stoneLight}
                keyboardType="numbers-and-punctuation"
              />
            </View>
          </View>
        </View>

        <View style={styles.sourceRow}>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.channelScroll}
            style={{ flex: 1 }}
          >
            {channelButtons.map((button) => {
              const active = channelFilter === button.key;

              return (
                <TouchableOpacity
                  key={button.key}
                  style={[
                    styles.channelButton,
                    active && styles.channelButtonActive,
                  ]}
                  onPress={() => setChannelFilter(button.key)}
                >
                  <Text
                    style={[
                      styles.channelButtonText,
                      active && styles.channelButtonTextActive,
                    ]}
                  >
                    {button.label} ({button.count})
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {hasFilters && (
            <TouchableOpacity style={styles.clearButton} onPress={clearFilters}>
              <Text style={styles.clearButtonText}>✕ Clear</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );

  return (
    <View style={[styles.container, { paddingHorizontal: pad }]}>
      {loading ? (
        <View style={styles.centerContent}>
          <ActivityIndicator size="large" color={COLORS.chili} />
          <Text style={styles.loadingText}>Loading orders...</Text>
        </View>
      ) : (
        <FlatList
          key={`cols-${columns}`}
          numColumns={columns}
          data={filteredOrders}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderOrder}
          ListHeaderComponent={listHeader}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
          columnWrapperStyle={
            columns > 1 ? { marginHorizontal: -6 } : undefined
          }
          contentContainerStyle={styles.listContent}
          refreshing={loading}
          onRefresh={() => loadOrders(false)}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Text style={styles.emptyIcon}>▤</Text>
              <Text style={styles.emptyTitle}>
                {orders.length === 0 ? "No orders yet" : "No orders found"}
              </Text>
              <Text style={styles.emptyText}>
                {orders.length === 0
                  ? "Your orders will appear here."
                  : "Try changing your search or date filters."}
              </Text>
            </View>
          }
        />
      )}

      {/* Order Details Modal: bottom sheet on phones, centered card on tablets */}
      <Modal
        visible={!!selectedOrder}
        transparent
        animationType="slide"
        onRequestClose={() => setSelectedOrder(null)}
      >
        {selectedOrder && (
          <View
            style={[
              styles.modalOverlay,
              isTablet
                ? {
                    justifyContent: "center",
                    alignItems: "center",
                    padding: 24,
                  }
                : { justifyContent: "flex-end" },
            ]}
          >
            <View
              style={[
                styles.detailsModal,
                isTablet
                  ? {
                      width: "100%",
                      maxWidth: 760,
                      maxHeight: "90%",
                      borderRadius: 16,
                    }
                  : {
                      width: "100%",
                      maxHeight: "92%",
                      borderTopLeftRadius: 20,
                      borderTopRightRadius: 20,
                    },
              ]}
            >
              {!isTablet && <View style={styles.sheetHandle} />}

              <View style={styles.modalHeader}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.modalTitle}>Order Details</Text>
                  <Text style={styles.modalSubtitle}>
                    {selectedOrder.orderNumber}
                  </Text>
                </View>

                <TouchableOpacity
                  style={styles.closeButton}
                  onPress={() => setSelectedOrder(null)}
                >
                  <Text style={styles.closeButtonText}>×</Text>
                </TouchableOpacity>
              </View>

              <ScrollView
                style={styles.detailsScroll}
                contentContainerStyle={styles.detailsContent}
              >
                <Text style={styles.sectionTitle}>Basic Information</Text>

                <View style={styles.infoGrid}>
                  <InfoBox
                    label="Order Number"
                    value={selectedOrder.orderNumber || "—"}
                    wide={isTablet}
                  />
                  <InfoBox
                    label="Date & Time"
                    value={formatDate(selectedOrder.createdAt) || "—"}
                    wide={isTablet}
                  />
                  <InfoBox
                    label="Order Type"
                    value={getOrderType(selectedOrder).label}
                    wide={isTablet}
                  />
                  <InfoBox
                    label="Order Channel"
                    value={getOrderChannel(selectedOrder)}
                    wide={isTablet}
                  />
                  <InfoBox
                    label="Table"
                    value={
                      selectedOrder.orderType === "DINE_IN"
                        ? selectedOrder.table?.tableName || "—"
                        : "—"
                    }
                    wide={isTablet}
                  />
                  <InfoBox
                    label="Status"
                    value={selectedOrder.status || "—"}
                    wide={isTablet}
                  />
                  <InfoBox
                    label="Payment Status"
                    value={getPaymentStatus(selectedOrder)}
                    wide={isTablet}
                  />
                  <InfoBox
                    label="Total Amount"
                    value={money(getTotal(selectedOrder))}
                    wide={isTablet}
                  />
                </View>

                <Text style={styles.sectionTitle}>Billing Summary</Text>
                <View style={styles.summaryCard}>
                  <SummaryRow
                    label="Subtotal"
                    value={money(getSubtotal(selectedOrder))}
                  />

                  {getDiscountAmount(selectedOrder) > 0 && (
                    <SummaryRow
                      label={`Discount (${getDiscountPercent(selectedOrder).toFixed(2)}%)`}
                      value={`- ${money(getDiscountAmount(selectedOrder))}`}
                      valueColor={COLORS.chiliDark}
                    />
                  )}

                  <SummaryRow
                    label="GST / Tax"
                    value={money(getTaxAmount(selectedOrder))}
                  />

                  <SummaryRow
                    label="Total"
                    value={money(getTotal(selectedOrder))}
                    bold
                  />

                  <View style={styles.sectionDivider} />

                  <SummaryRow
                    label="Cash Received"
                    value={money(getCashAmount(selectedOrder))}
                  />
                  <SummaryRow
                    label="Online Received"
                    value={money(getOnlineAmount(selectedOrder))}
                  />
                  <SummaryRow
                    label="Total Paid"
                    value={money(getPaidAmount(selectedOrder))}
                    bold
                  />
                  <SummaryRow
                    label="Balance Due"
                    value={money(getBalanceDue(selectedOrder))}
                    valueColor={
                      getBalanceDue(selectedOrder) > 0
                        ? COLORS.chiliDark
                        : COLORS.herbDark
                    }
                    bold
                  />
                </View>

                <Text style={styles.sectionTitle}>Order Note</Text>
                <View
                  style={[styles.noteBox, { marginTop: 0, marginBottom: 20 }]}
                >
                  <Text style={styles.noteText}>
                    {selectedOrder.specialInstructions?.trim() ||
                      "No notes added for this order."}
                  </Text>
                </View>

                <View style={styles.itemsHeader}>
                  <Text style={styles.sectionTitle}>Items</Text>
                  <Text style={styles.mutedText}>
                    {getTotalItems(selectedOrder)} total
                  </Text>
                </View>

                {(selectedOrder.orderItems || []).map((item) => {
                  const price = Number(item.price || 0);
                  const quantity = Number(item.quantity || 0);
                  const lineTotal =
                    Number(item.lineTotal || 0) || price * quantity;

                  return (
                    <View key={String(item.id)} style={styles.detailItemRow}>
                      <View style={{ flex: 1 }}>
                        <Text style={styles.itemName}>
                          {item.menuItem?.name || "Unknown Item"}
                        </Text>

                        <Text style={styles.itemSubtext}>
                          {money(price)} × {quantity}
                        </Text>

                        {Number(item.taxRate || 0) > 0 && (
                          <Text style={styles.itemSubtext}>
                            GST {Number(item.taxRate).toFixed(2)}% ·{" "}
                            {money(Number(item.taxAmount || 0))}
                          </Text>
                        )}

                        {!!item.specialInstructions?.trim() && (
                          <Text style={styles.itemSubtext}>
                            📝 {item.specialInstructions}
                          </Text>
                        )}
                      </View>

                      <Text style={styles.itemLineTotal}>
                        {money(lineTotal)}
                      </Text>
                    </View>
                  );
                })}

                <View style={styles.grandTotalRow}>
                  <Text style={styles.grandTotalLabel}>Final Total</Text>
                  <Text style={styles.grandTotalValue}>
                    {money(getTotal(selectedOrder))}
                  </Text>
                </View>
              </ScrollView>

              <View style={styles.modalActions}>
                <TouchableOpacity
                  style={[styles.printButton, styles.modalBtn]}
                  onPress={() => handlePrintOrder(selectedOrder)}
                  disabled={printingId === selectedOrder.id}
                >
                  <Text style={styles.printButtonText}>
                    {printingId === selectedOrder.id
                      ? "Printing..."
                      : "🖨 Print"}
                  </Text>
                </TouchableOpacity>

                {isAdmin && (
                  <TouchableOpacity
                    style={[styles.deleteButton, styles.modalBtn]}
                    onPress={() => handleDelete(selectedOrder)}
                  >
                    <Text style={styles.deleteButtonText}>🗑 Delete</Text>
                  </TouchableOpacity>
                )}

                <TouchableOpacity
                  style={[styles.closeModalButton, styles.modalBtn]}
                  onPress={() => setSelectedOrder(null)}
                >
                  <Text style={styles.closeModalButtonText}>Close</Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        )}
      </Modal>
    </View>
  );
}

function SummaryRow({
  label,
  value,
  valueColor,
  bold,
}: {
  label: string;
  value: string;
  valueColor?: string;
  bold?: boolean;
}) {
  return (
    <View style={styles.summaryRow}>
      <Text style={[styles.summaryLabel, bold && styles.boldText]}>
        {label}
      </Text>
      <Text
        style={[
          styles.summaryValue,
          bold && styles.boldText,
          valueColor ? { color: valueColor } : null,
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

function InfoBox({
  label,
  value,
  wide,
}: {
  label: string;
  value: string;
  wide?: boolean;
}) {
  return (
    <View style={[styles.infoBox, wide && { width: "31%" }]}>
      <Text style={styles.infoLabel}>{label}</Text>
      <Text style={styles.infoValue}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },

  listContent: {
    paddingTop: 14,
    paddingBottom: 40,
    flexGrow: 1,
  },

  header: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    marginBottom: 12,
  },

  pageTitle: {
    fontSize: 28,
    fontWeight: "900",
    color: COLORS.ink,
  },

  pageSubtitle: {
    color: COLORS.stone,
    fontSize: 12,
    marginTop: 3,
  },

  statsRow: {
    flexDirection: "row",
    gap: 10,
    marginBottom: 12,
  },

  statCard: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderWidth: 1,
    borderColor: COLORS.line,
  },

  statLabel: {
    fontSize: 11,
    color: COLORS.stone,
    fontWeight: "600",
  },

  statValue: {
    fontSize: 20,
    color: COLORS.ink,
    fontWeight: "900",
    marginTop: 3,
  },

  filterCard: {
    backgroundColor: COLORS.white,
    borderRadius: 12,
    padding: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: COLORS.line,
  },

  filterRowTablet: {
    flexDirection: "row",
    gap: 12,
    alignItems: "flex-start",
  },

  dateRow: {
    flexDirection: "row",
    gap: 10,
  },

  inputLabel: {
    color: COLORS.stone,
    fontSize: 11,
    fontWeight: "700",
    marginBottom: 5,
    marginTop: 9,
  },

  input: {
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 9,
    paddingHorizontal: 11,
    paddingVertical: Platform.OS === "ios" ? 11 : 8,
    minHeight: 42,
    color: COLORS.ink,
    fontSize: 13,
  },

  sourceRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 12,
    gap: 8,
  },

  channelScroll: {
    gap: 8,
    paddingVertical: 2,
    paddingRight: 6,
  },

  channelButton: {
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.white,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 9,
  },

  channelButtonActive: {
    backgroundColor: COLORS.chili,
    borderColor: COLORS.chili,
  },

  channelButtonText: {
    color: COLORS.stone,
    fontSize: 12,
    fontWeight: "700",
  },

  channelButtonTextActive: {
    color: COLORS.white,
  },

  clearButton: {
    backgroundColor: COLORS.paleRed,
    paddingHorizontal: 12,
    paddingVertical: 9,
    borderRadius: 9,
  },

  clearButtonText: {
    color: COLORS.chiliDark,
    fontSize: 12,
    fontWeight: "800",
  },

  orderCard: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    elevation: 2,
    shadowColor: "#1c1a17",
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
  },

  orderHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
  },

  orderHeaderLeft: {
    flex: 1,
  },

  orderNumber: {
    color: COLORS.ink,
    fontSize: 17,
    fontWeight: "900",
  },

  dateText: {
    color: COLORS.stone,
    fontSize: 11,
    marginTop: 4,
  },

  badgeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 10,
  },

  typeBadge: {
    backgroundColor: COLORS.paleGreen,
    color: COLORS.herbDark,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    fontSize: 10,
    fontWeight: "800",
    overflow: "hidden",
  },

  channelBadge: {
    backgroundColor: COLORS.paleAmber,
    color: COLORS.brown,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    fontSize: 10,
    fontWeight: "800",
    overflow: "hidden",
  },

  tableBadge: {
    backgroundColor: COLORS.background,
    color: COLORS.stone,
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    fontSize: 10,
    fontWeight: "800",
    overflow: "hidden",
  },

  paymentBadge: {
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 6,
    fontSize: 10,
    fontWeight: "800",
    overflow: "hidden",
  },

  payGreen: { backgroundColor: COLORS.paleGreen, color: COLORS.herbDark },
  payYellow: { backgroundColor: COLORS.paleAmber, color: COLORS.brown },
  payRed: { backgroundColor: COLORS.paleRed, color: COLORS.chiliDark },

  totalBlock: {
    alignItems: "flex-end",
  },

  totalAmount: {
    color: COLORS.herb,
    fontSize: 17,
    fontWeight: "900",
  },

  statusBadge: {
    overflow: "hidden",
    borderRadius: 12,
    paddingHorizontal: 9,
    paddingVertical: 4,
    fontSize: 10,
    fontWeight: "800",
    marginTop: 6,
  },

  statusGreen: {
    backgroundColor: COLORS.paleGreen,
    color: COLORS.herbDark,
  },

  statusYellow: {
    backgroundColor: COLORS.paleAmber,
    color: COLORS.brown,
  },

  statusGrey: {
    backgroundColor: COLORS.background,
    color: COLORS.stone,
  },

  noteBox: {
    backgroundColor: COLORS.paleAmber,
    borderWidth: 1,
    borderColor: COLORS.mustard,
    borderRadius: 8,
    padding: 10,
    marginTop: 12,
  },

  noteText: {
    color: COLORS.stone,
    fontSize: 12,
    lineHeight: 18,
  },

  sectionDivider: {
    height: 1,
    backgroundColor: COLORS.line,
    marginVertical: 12,
  },

  itemsHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
  },

  sectionTitle: {
    color: COLORS.ink,
    fontSize: 14,
    fontWeight: "800",
    marginBottom: 8,
  },

  mutedText: {
    color: COLORS.stone,
    fontSize: 11,
  },

  moreText: {
    color: COLORS.chili,
    fontSize: 12,
    fontWeight: "700",
    paddingTop: 8,
  },

  itemRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 10,
    paddingVertical: 8,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.background,
  },

  itemName: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: "600",
  },

  itemSubtext: {
    color: COLORS.stone,
    fontSize: 11,
    marginTop: 3,
  },

  itemLineTotal: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: "800",
  },

  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 5,
    gap: 10,
  },

  summaryLabel: {
    color: COLORS.stone,
    fontSize: 13,
  },

  summaryValue: {
    color: COLORS.ink,
    fontSize: 13,
    textAlign: "right",
  },

  boldText: {
    fontWeight: "900",
    color: COLORS.ink,
  },

  grandTotalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
    paddingTop: 12,
    marginTop: 8,
  },

  grandTotalLabel: {
    color: COLORS.ink,
    fontSize: 15,
    fontWeight: "800",
  },

  grandTotalValue: {
    color: COLORS.herb,
    fontSize: 20,
    fontWeight: "900",
  },

  actionRow: {
    flexDirection: "row",
    gap: 8,
    marginTop: 14,
  },

  detailsButton: {
    flex: 2,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.paleGreen,
    borderWidth: 1,
    borderColor: "#bfe0cd",
    minHeight: 44,
    borderRadius: 10,
  },

  detailsButtonText: {
    color: COLORS.herbDark,
    fontSize: 13,
    fontWeight: "800",
  },

  printButton: {
    flex: 1.5,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.herb,
    minHeight: 44,
    borderRadius: 10,
  },

  printButtonText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: "800",
  },

  deleteButton: {
    flex: 0.8,
    minWidth: 48,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.paleRed,
    minHeight: 44,
    borderRadius: 10,
  },

  deleteButtonText: {
    color: COLORS.chiliDark,
    fontSize: 13,
    fontWeight: "800",
  },

  centerContent: {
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
    backgroundColor: COLORS.white,
    padding: 30,
    borderRadius: 14,
    marginTop: 4,
  },

  emptyIcon: {
    fontSize: 45,
    color: COLORS.line,
  },

  emptyTitle: {
    color: COLORS.ink,
    fontSize: 17,
    fontWeight: "800",
    marginTop: 10,
  },

  emptyText: {
    color: COLORS.stoneLight,
    fontSize: 12,
    marginTop: 7,
    textAlign: "center",
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(28,26,23,0.55)",
  },

  detailsModal: {
    backgroundColor: COLORS.white,
    overflow: "hidden",
  },

  sheetHandle: {
    alignSelf: "center",
    width: 42,
    height: 5,
    borderRadius: 3,
    backgroundColor: COLORS.line,
    marginTop: 8,
  },

  modalHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    padding: 16,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
  },

  modalTitle: {
    color: COLORS.ink,
    fontSize: 19,
    fontWeight: "900",
  },

  modalSubtitle: {
    color: COLORS.stone,
    fontSize: 12,
    marginTop: 3,
  },

  closeButton: {
    width: 40,
    height: 40,
    backgroundColor: COLORS.background,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },

  closeButtonText: {
    color: COLORS.stone,
    fontSize: 26,
    lineHeight: 30,
  },

  detailsScroll: {
    flexGrow: 0,
  },

  detailsContent: {
    padding: 16,
    paddingBottom: 24,
  },

  infoGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 9,
    marginBottom: 20,
  },

  infoBox: {
    width: "48%",
    flexGrow: 1,
    backgroundColor: COLORS.paper,
    borderRadius: 9,
    padding: 11,
  },

  infoLabel: {
    color: COLORS.stone,
    fontSize: 11,
  },

  infoValue: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: "800",
    marginTop: 5,
  },

  summaryCard: {
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 10,
    padding: 13,
    marginBottom: 20,
  },

  detailItemRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 11,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
    gap: 10,
  },

  modalActions: {
    flexDirection: "row",
    gap: 10,
    padding: 12,
    paddingBottom: Platform.OS === "ios" ? 26 : 14,
    borderTopWidth: 1,
    borderTopColor: COLORS.line,
    backgroundColor: COLORS.white,
  },

  modalBtn: {
    flex: 1,
  },

  closeModalButton: {
    backgroundColor: COLORS.ink,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: 10,
    minHeight: 46,
  },

  closeModalButtonText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: "800",
  },
});

// import * as Print from "expo-print";
// import { useCallback, useEffect, useMemo, useRef, useState } from "react";
// import {
//   ActivityIndicator,
//   Alert,
//   FlatList,
//   Modal,
//   Platform,
//   ScrollView,
//   StyleSheet,
//   Text,
//   TextInput,
//   TouchableOpacity,
//   View,
// } from "react-native";

// import { deleteOrder, getBusinessProfile, getOrders } from "../apis/api";
// import { getRoleFromToken } from "../auth";

// type OrderItem = {
//   id: string | number;
//   price?: number;
//   quantity?: number;
//   taxRate?: number;
//   taxAmount?: number;
//   lineTotal?: number;
//   specialInstructions?: string;
//   menuItem?: { name?: string };
// };

// type Order = {
//   id: string | number;
//   orderNumber?: string;
//   orderType?: string;
//   orderChannel?: string;
//   paymentStatus?: string;
//   status?: string;
//   createdAt?: string;
//   subtotal?: number;
//   taxAmount?: number;
//   totalAmount?: number;
//   discountPercent?: number;
//   discountAmount?: number;
//   cashAmount?: number;
//   onlineAmount?: number;
//   specialInstructions?: string;
//   table?: { tableName?: string } | null;
//   orderItems?: OrderItem[];
// };

// type BusinessProfile = {
//   businessName?: string;
//   name?: string;
//   address?: string;
//   phone?: string;
//   gstNumber?: string;
//   gstEnabled?: boolean;
// };

// type Channel = "ALL" | "POS" | "SWIGGY" | "ZOMATO";

// const money = (value: number) =>
//   `₹${value.toLocaleString("en-IN", {
//     minimumFractionDigits: 2,
//     maximumFractionDigits: 2,
//   })}`;

// const formatDate = (date?: string) => {
//   if (!date) return "";

//   const parsed = new Date(date);
//   if (Number.isNaN(parsed.getTime())) return "";

//   return parsed.toLocaleString("en-IN", {
//     day: "2-digit",
//     month: "short",
//     year: "numeric",
//     hour: "2-digit",
//     minute: "2-digit",
//   });
// };

// const escapeHtml = (value: unknown) =>
//   String(value ?? "").replace(/[&<>"']/g, (character) => {
//     const entities: Record<string, string> = {
//       "&": "&amp;",
//       "<": "&lt;",
//       ">": "&gt;",
//       '"': "&quot;",
//       "'": "&#39;",
//     };
//     return entities[character];
//   });

// export default function OrdersView() {
//   const [orders, setOrders] = useState<Order[]>([]);
//   const [loading, setLoading] = useState(true);

//   const [searchOrderNumber, setSearchOrderNumber] = useState("");
//   const [fromDate, setFromDate] = useState("");
//   const [toDate, setToDate] = useState("");
//   const [channelFilter, setChannelFilter] = useState<Channel>("ALL");

//   const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);
//   const [businessProfile, setBusinessProfile] =
//     useState<BusinessProfile | null>(null);
//   const [printingId, setPrintingId] = useState<string | number | null>(null);

//   const [role, setRole] = useState<string>("USER");
//   const [roleLoading, setRoleLoading] = useState(true);

//   const firstLoadRef = useRef(true);
//   const mountedRef = useRef(true);

//   useEffect(() => {
//     let active = true;

//     const loadRole = async () => {
//       try {
//         const tokenRole = await getRoleFromToken();

//         if (active) {
//           const normalizedRole = String(tokenRole || "USER")
//             .trim()
//             .toUpperCase()
//             .replace(/^ROLE_/, "");

//           setRole(normalizedRole);
//         }
//       } catch (error) {
//         console.error("Failed to load role:", error);
//         if (active) setRole("USER");
//       } finally {
//         if (active) setRoleLoading(false);
//       }
//     };

//     loadRole();

//     return () => {
//       active = false;
//     };
//   }, []);

//   const isAdmin = role === "ADMIN";

//   const loadOrders = useCallback(async (silent = false) => {
//     try {
//       if (!silent && firstLoadRef.current && mountedRef.current) {
//         setLoading(true);
//       }

//       const response = await getOrders();
//       const data = Array.isArray(response) ? response : response?.data;

//       const orderList: Order[] = Array.isArray(data) ? data : [];

//       if (mountedRef.current) {
//         setOrders((previous) =>
//           JSON.stringify(previous) !== JSON.stringify(orderList)
//             ? orderList
//             : previous,
//         );

//         firstLoadRef.current = false;
//       }
//     } catch (error) {
//       console.error("Error loading orders:", error);
//     } finally {
//       if (mountedRef.current && !silent) {
//         setLoading(false);
//       }
//     }
//   }, []);

//   useEffect(() => {
//     mountedRef.current = true;

//     loadOrders(false);

//     const intervalId = setInterval(() => {
//       loadOrders(true);
//     }, 5000);

//     return () => {
//       mountedRef.current = false;
//       clearInterval(intervalId);
//     };
//   }, [loadOrders]);

//   useEffect(() => {
//     let active = true;

//     const loadProfile = async () => {
//       try {
//         const profile = await getBusinessProfile();

//         if (active && profile) {
//           setBusinessProfile(profile);
//         }
//       } catch (error) {
//         console.error("Failed to load business profile:", error);
//       }
//     };

//     loadProfile();

//     return () => {
//       active = false;
//     };
//   }, []);

//   const getCashAmount = (order: Order) => Number(order.cashAmount || 0);

//   const getOnlineAmount = (order: Order) => Number(order.onlineAmount || 0);

//   const getPaidAmount = (order: Order) =>
//     getCashAmount(order) + getOnlineAmount(order);

//   const getSubtotal = (order: Order) => {
//     if (order.subtotal !== undefined && order.subtotal !== null) {
//       return Number(order.subtotal || 0);
//     }

//     return (order.orderItems || []).reduce(
//       (sum, item) => sum + Number(item.price || 0) * Number(item.quantity || 0),
//       0,
//     );
//   };

//   const getTaxAmount = (order: Order) => {
//     if (order.taxAmount !== undefined && order.taxAmount !== null) {
//       return Number(order.taxAmount || 0);
//     }

//     return (order.orderItems || []).reduce(
//       (sum, item) => sum + Number(item.taxAmount || 0),
//       0,
//     );
//   };

//   const getDiscountAmount = (order: Order) => Number(order.discountAmount || 0);

//   const getDiscountPercent = (order: Order) =>
//     Number(order.discountPercent || 0);

//   const getTotal = (order: Order) => {
//     if (order.totalAmount !== undefined && order.totalAmount !== null) {
//       return Number(order.totalAmount || 0);
//     }

//     return getSubtotal(order) - getDiscountAmount(order) + getTaxAmount(order);
//   };

//   const getBalanceDue = (order: Order) =>
//     Math.max(0, getTotal(order) - getPaidAmount(order));

//   const getPaymentStatus = (order: Order) => {
//     const status = String(order.paymentStatus || "").toUpperCase();

//     if (
//       status === "PAID" ||
//       status === "PARTIALLY_PAID" ||
//       status === "UNPAID"
//     ) {
//       return status.replace("_", " ");
//     }

//     const paid = getPaidAmount(order);

//     if (paid >= getTotal(order)) return "PAID";
//     if (paid > 0) return "PARTIALLY PAID";

//     return "UNPAID";
//   };

//   const getTotalItems = (order: Order) =>
//     (order.orderItems || []).reduce(
//       (sum, item) => sum + Number(item.quantity || 0),
//       0,
//     );

//   const getOrderType = (order: Order) =>
//     order.orderType === "TAKEAWAY"
//       ? { label: "Takeaway", icon: "🥡" }
//       : { label: "Dine In", icon: "🍽️" };

//   const getOrderChannel = (order: Order) => {
//     switch (String(order.orderChannel || "POS").toUpperCase()) {
//       case "SWIGGY":
//         return "Swiggy";
//       case "ZOMATO":
//         return "Zomato";
//       default:
//         return "Direct POS";
//     }
//   };

//   const getChannelKey = (order: Order): Exclude<Channel, "ALL"> => {
//     const channel = String(order.orderChannel || "POS").toUpperCase();

//     if (channel === "SWIGGY" || channel === "ZOMATO") {
//       return channel;
//     }

//     return "POS";
//   };

//   const getStatusStyle = (status?: string) => {
//     switch (status?.toUpperCase()) {
//       case "READY":
//       case "COMPLETED":
//         return styles.statusGreen;
//       case "PENDING":
//         return styles.statusYellow;
//       default:
//         return styles.statusGrey;
//     }
//   };

//   const clearFilters = () => {
//     setSearchOrderNumber("");
//     setFromDate("");
//     setToDate("");
//     setChannelFilter("ALL");
//   };

//   const searchDateOrders = useMemo(() => {
//     return orders.filter((order) => {
//       const search = searchOrderNumber.trim().toLowerCase();

//       const matchesNumber =
//         !search ||
//         String(order.orderNumber || "")
//           .toLowerCase()
//           .includes(search);

//       if (!matchesNumber) return false;

//       if (fromDate || toDate) {
//         if (!order.createdAt) return false;

//         const orderDate = new Date(order.createdAt);

//         if (Number.isNaN(orderDate.getTime())) return false;

//         const dateString = [
//           orderDate.getFullYear(),
//           String(orderDate.getMonth() + 1).padStart(2, "0"),
//           String(orderDate.getDate()).padStart(2, "0"),
//         ].join("-");

//         if (fromDate && dateString < fromDate) return false;
//         if (toDate && dateString > toDate) return false;
//       }

//       return true;
//     });
//   }, [orders, searchOrderNumber, fromDate, toDate]);

//   const channelCounts = useMemo(() => {
//     return searchDateOrders.reduce(
//       (counts, order) => {
//         counts[getChannelKey(order)] += 1;
//         return counts;
//       },
//       { POS: 0, SWIGGY: 0, ZOMATO: 0 },
//     );
//   }, [searchDateOrders]);

//   const filteredOrders = useMemo(
//     () =>
//       channelFilter === "ALL"
//         ? searchDateOrders
//         : searchDateOrders.filter(
//             (order) => getChannelKey(order) === channelFilter,
//           ),
//     [searchDateOrders, channelFilter],
//   );

//   const channelButtons: {
//     key: Channel;
//     label: string;
//     count: number;
//   }[] = [
//     { key: "ALL", label: "All Orders", count: searchDateOrders.length },
//     { key: "POS", label: "🍽️ POS / Direct POS", count: channelCounts.POS },
//     { key: "SWIGGY", label: "🛵 Swiggy", count: channelCounts.SWIGGY },
//     { key: "ZOMATO", label: "🍴 Zomato", count: channelCounts.ZOMATO },
//   ];

//   const handleDelete = (order: Order) => {
//     if (!isAdmin) {
//       Alert.alert("Permission denied", "Only admin can delete orders.");
//       return;
//     }

//     Alert.alert(
//       "Delete Order",
//       `Are you sure you want to delete ${
//         order.orderNumber || "this order"
//       }? This action cannot be undone.`,
//       [
//         {
//           text: "Cancel",
//           style: "cancel",
//         },
//         {
//           text: "Delete",
//           style: "destructive",
//           onPress: async () => {
//             try {
//               await deleteOrder(order.id);

//               setOrders((previous) =>
//                 previous.filter((item) => item.id !== order.id),
//               );

//               if (selectedOrder?.id === order.id) {
//                 setSelectedOrder(null);
//               }

//               Alert.alert("Deleted", "Order deleted successfully.");

//               await loadOrders(true);
//             } catch (error: any) {
//               console.error("Delete failed:", error?.response?.data || error);

//               Alert.alert(
//                 "Delete failed",
//                 error?.response?.data?.message ||
//                   "Unable to delete this order. Please try again.",
//               );
//             }
//           },
//         },
//       ],
//     );
//   };

//   const buildReceiptHtml = (order: Order) => {
//     const items = (order.orderItems || [])
//       .map((item) => {
//         const price = Number(item.price || 0);
//         const quantity = Number(item.quantity || 0);
//         const lineTotal = Number(item.lineTotal || 0) || price * quantity;

//         return `
//           <tr>
//             <td>
//               ${escapeHtml(item.menuItem?.name || "Item")}
//               <br/>
//               <small>${quantity} × ${money(price)}</small>
//               ${
//                 item.specialInstructions
//                   ? `<br/><small>${escapeHtml(item.specialInstructions)}</small>`
//                   : ""
//               }
//             </td>
//             <td class="right">${money(lineTotal)}</td>
//           </tr>
//           ${
//             Number(item.taxAmount || 0) > 0
//               ? `<tr><td><small>GST ${Number(item.taxRate || 0).toFixed(2)}%</small></td><td class="right"><small>${money(Number(item.taxAmount))}</small></td></tr>`
//               : ""
//           }
//         `;
//       })
//       .join("");

//     const businessName =
//       businessProfile?.businessName || businessProfile?.name || "Restaurant";

//     const subtotal = getSubtotal(order);
//     const discount = getDiscountAmount(order);
//     const tax = getTaxAmount(order);
//     const total = getTotal(order);

//     return `
//       <!DOCTYPE html>
//       <html>
//       <head>
//         <meta name="viewport" content="width=device-width, initial-scale=1"/>
//         <style>
//           body {
//             font-family: Arial, sans-serif;
//             color: #111;
//             padding: 12px;
//             font-size: 12px;
//           }
//           .center { text-align: center; }
//           .right { text-align: right; }
//           h2 { margin: 4px 0; font-size: 19px; }
//           p { margin: 4px 0; }
//           hr { border: 0; border-top: 1px dashed #555; margin: 10px 0; }
//           table { width: 100%; border-collapse: collapse; }
//           td { padding: 6px 0; vertical-align: top; }
//           .total { font-size: 17px; font-weight: bold; }
//           .small { font-size: 10px; }
//         </style>
//       </head>
//       <body>
//         <div class="center">
//           <h2>${escapeHtml(businessName)}</h2>
//           <p>${escapeHtml(businessProfile?.address || "")}</p>
//           <p>${escapeHtml(businessProfile?.phone || "")}</p>
//           ${
//             businessProfile?.gstNumber
//               ? `<p>GSTIN: ${escapeHtml(businessProfile.gstNumber)}</p>`
//               : ""
//           }
//           <hr/>
//           <strong>ORDER RECEIPT</strong>
//           <p>Order: ${escapeHtml(order.orderNumber)}</p>
//           <p>${escapeHtml(formatDate(order.createdAt))}</p>
//           <p>${escapeHtml(getOrderType(order).label)} | ${escapeHtml(getOrderChannel(order))}</p>
//           ${
//             order.table?.tableName
//               ? `<p>Table: ${escapeHtml(order.table.tableName)}</p>`
//               : ""
//           }
//         </div>

//         <hr/>
//         <table>${items}</table>
//         <hr/>

//         <table>
//           <tr><td>Subtotal</td><td class="right">${money(subtotal)}</td></tr>
//           ${
//             discount > 0
//               ? `<tr><td>Discount (${getDiscountPercent(order).toFixed(2)}%)</td><td class="right">-${money(discount)}</td></tr>`
//               : ""
//           }
//           <tr><td>GST / Tax</td><td class="right">${money(tax)}</td></tr>
//           <tr class="total"><td>Total</td><td class="right">${money(total)}</td></tr>
//           <tr><td>Cash Received</td><td class="right">${money(getCashAmount(order))}</td></tr>
//           <tr><td>Online Received</td><td class="right">${money(getOnlineAmount(order))}</td></tr>
//           <tr><td>Total Paid</td><td class="right">${money(getPaidAmount(order))}</td></tr>
//           <tr><td>Balance Due</td><td class="right">${money(getBalanceDue(order))}</td></tr>
//         </table>

//         ${
//           order.specialInstructions
//             ? `<hr/><p><strong>Order Note:</strong> ${escapeHtml(order.specialInstructions)}</p>`
//             : ""
//         }

//         <hr/>
//         <p class="center">Thank you! Visit again.</p>
//       </body>
//       </html>
//     `;
//   };

//   const handlePrintOrder = async (order: Order) => {
//     if (!order || printingId !== null) return;

//     setPrintingId(order.id);

//     try {
//       await Print.printAsync({
//         html: buildReceiptHtml(order),
//       });
//     } catch (error) {
//       console.error("Print failed:", error);
//       Alert.alert("Print error", "Unable to print this order.");
//     } finally {
//       setPrintingId(null);
//     }
//   };

//   const renderOrder = ({ item: order }: { item: Order }) => {
//     const orderType = getOrderType(order);
//     const subtotal = getSubtotal(order);
//     const tax = getTaxAmount(order);
//     const discount = getDiscountAmount(order);
//     const total = getTotal(order);

//     return (
//       <View style={styles.orderCard}>
//         <View style={styles.orderHeader}>
//           <View style={styles.orderHeaderLeft}>
//             <Text style={styles.orderNumber}>
//               {order.orderNumber || "Order"}
//             </Text>

//             <View style={styles.badgeRow}>
//               <Text style={styles.typeBadge}>
//                 {orderType.icon} {orderType.label}
//               </Text>
//               <Text style={styles.channelBadge}>{getOrderChannel(order)}</Text>
//               <Text style={styles.paymentBadge}>{getPaymentStatus(order)}</Text>
//             </View>

//             {order.orderType === "DINE_IN" && order.table && (
//               <Text style={styles.tableText}>
//                 Table: {order.table.tableName}
//               </Text>
//             )}

//             <Text style={styles.dateText}>{formatDate(order.createdAt)}</Text>
//           </View>

//           <View style={styles.totalBlock}>
//             <Text style={styles.totalAmount}>{money(total)}</Text>
//             <Text style={[styles.statusBadge, getStatusStyle(order.status)]}>
//               {order.status || "UNKNOWN"}
//             </Text>
//           </View>
//         </View>

//         {!!order.specialInstructions?.trim() && (
//           <View style={styles.noteBox}>
//             <Text style={styles.noteTitle}>📝 Order Note</Text>
//             <Text style={styles.noteText}>{order.specialInstructions}</Text>
//           </View>
//         )}

//         <View style={styles.sectionDivider} />

//         <View style={styles.itemsHeader}>
//           <Text style={styles.sectionTitle}>Items</Text>
//           <Text style={styles.mutedText}>{getTotalItems(order)} item(s)</Text>
//         </View>

//         {(order.orderItems || []).map((item) => {
//           const quantity = Number(item.quantity || 0);
//           const price = Number(item.price || 0);
//           const lineTotal = Number(item.lineTotal || 0) || price * quantity;

//           return (
//             <View key={String(item.id)} style={styles.itemRow}>
//               <View style={{ flex: 1 }}>
//                 <Text style={styles.itemName}>
//                   {quantity} × {item.menuItem?.name || "Unknown Item"}
//                 </Text>

//                 {Number(item.taxAmount || 0) > 0 && (
//                   <Text style={styles.itemSubtext}>
//                     GST {Number(item.taxRate || 0).toFixed(2)}% ·{" "}
//                     {money(Number(item.taxAmount))}
//                   </Text>
//                 )}

//                 {!!item.specialInstructions?.trim() && (
//                   <Text style={styles.itemSubtext}>
//                     📝 {item.specialInstructions}
//                   </Text>
//                 )}
//               </View>

//               <Text style={styles.itemLineTotal}>{money(lineTotal)}</Text>
//             </View>
//           );
//         })}

//         <View style={styles.sectionDivider} />

//         <SummaryRow label="Subtotal" value={money(subtotal)} />
//         {discount > 0 && (
//           <SummaryRow
//             label={`Discount (${getDiscountPercent(order).toFixed(2)}%)`}
//             value={`- ${money(discount)}`}
//             valueColor="#c43f1a"
//           />
//         )}
//         <SummaryRow label="GST / Tax" value={money(tax)} />

//         <View style={styles.grandTotalRow}>
//           <Text style={styles.grandTotalLabel}>Total</Text>
//           <Text style={styles.grandTotalValue}>{money(total)}</Text>
//         </View>

//         <View style={styles.actionRow}>
//           <TouchableOpacity
//             style={styles.detailsButton}
//             onPress={() => setSelectedOrder(order)}
//           >
//             <Text style={styles.detailsButtonText}>View Details</Text>
//           </TouchableOpacity>

//           <TouchableOpacity
//             style={styles.printButton}
//             onPress={() => handlePrintOrder(order)}
//             disabled={printingId === order.id}
//           >
//             {printingId === order.id ? (
//               <ActivityIndicator color="#fff" size="small" />
//             ) : (
//               <Text style={styles.printButtonText}>Print</Text>
//             )}
//           </TouchableOpacity>

//           {isAdmin && (
//             <TouchableOpacity
//               style={styles.deleteButton}
//               onPress={() => handleDelete(order)}
//             >
//               <Text style={styles.deleteButtonText}>🗑 Delete</Text>
//             </TouchableOpacity>
//           )}
//         </View>
//       </View>
//     );
//   };

//   if (roleLoading) {
//     return (
//       <View style={styles.container}>
//         <View style={styles.centerContent}>
//           <ActivityIndicator size="large" color="#2563eb" />
//           <Text style={styles.loadingText}>Checking permissions...</Text>
//         </View>
//       </View>
//     );
//   }

//   return (
//     <View style={styles.container}>
//       <View style={styles.header}>
//         <View style={{ flex: 1 }}>
//           <Text style={styles.pageTitle}>Order History</Text>
//           <Text style={styles.pageSubtitle}>
//             Search and manage your restaurant orders
//           </Text>
//         </View>

//         <View style={styles.countCard}>
//           <Text style={styles.countLabel}>Showing Orders</Text>
//           <Text style={styles.countValue}>{filteredOrders.length}</Text>
//         </View>
//       </View>

//       {/* Search and date filters */}
//       <View style={styles.filterCard}>
//         <Text style={styles.inputLabel}>Search Order Number</Text>
//         <TextInput
//           style={styles.input}
//           value={searchOrderNumber}
//           onChangeText={setSearchOrderNumber}
//           placeholder="Search by order number..."
//           placeholderTextColor="#94a3b8"
//           autoCapitalize="none"
//         />

//         <Text style={styles.inputLabel}>From Date (YYYY-MM-DD)</Text>
//         <TextInput
//           style={styles.input}
//           value={fromDate}
//           onChangeText={setFromDate}
//           placeholder="2026-11-01"
//           placeholderTextColor="#94a3b8"
//         />

//         <Text style={styles.inputLabel}>To Date (YYYY-MM-DD)</Text>
//         <TextInput
//           style={styles.input}
//           value={toDate}
//           onChangeText={setToDate}
//           placeholder="2026-11-30"
//           placeholderTextColor="#94a3b8"
//         />

//         <Text style={styles.inputLabel}>Order Source</Text>
//         <ScrollView
//           horizontal
//           showsHorizontalScrollIndicator={false}
//           contentContainerStyle={styles.channelScroll}
//         >
//           {channelButtons.map((button) => {
//             const active = channelFilter === button.key;

//             return (
//               <TouchableOpacity
//                 key={button.key}
//                 style={[
//                   styles.channelButton,
//                   active && styles.channelButtonActive,
//                 ]}
//                 onPress={() => setChannelFilter(button.key)}
//               >
//                 <Text
//                   style={[
//                     styles.channelButtonText,
//                     active && styles.channelButtonTextActive,
//                   ]}
//                 >
//                   {button.label} ({button.count})
//                 </Text>
//               </TouchableOpacity>
//             );
//           })}
//         </ScrollView>

//         {(searchOrderNumber ||
//           fromDate ||
//           toDate ||
//           channelFilter !== "ALL") && (
//           <TouchableOpacity style={styles.clearButton} onPress={clearFilters}>
//             <Text style={styles.clearButtonText}>✕ Clear Filters</Text>
//           </TouchableOpacity>
//         )}
//       </View>

//       {/* Orders */}
//       {loading ? (
//         <View style={styles.centerContent}>
//           <ActivityIndicator size="large" color="#2563eb" />
//           <Text style={styles.loadingText}>Loading orders...</Text>
//         </View>
//       ) : (
//         <FlatList
//           data={filteredOrders}
//           keyExtractor={(item) => String(item.id)}
//           renderItem={renderOrder}
//           contentContainerStyle={
//             filteredOrders.length === 0 ? styles.emptyList : styles.listContent
//           }
//           refreshing={loading}
//           onRefresh={() => loadOrders(false)}
//           ListEmptyComponent={
//             <View style={styles.emptyContainer}>
//               <Text style={styles.emptyIcon}>▤</Text>
//               <Text style={styles.emptyTitle}>
//                 {orders.length === 0 ? "No orders yet" : "No orders found"}
//               </Text>
//               <Text style={styles.emptyText}>
//                 {orders.length === 0
//                   ? "Your orders will appear here."
//                   : "Try changing your search or date filters."}
//               </Text>
//             </View>
//           }
//         />
//       )}

//       {/* Order Details Modal */}
//       <Modal
//         visible={!!selectedOrder}
//         transparent
//         animationType="slide"
//         onRequestClose={() => setSelectedOrder(null)}
//       >
//         {selectedOrder && (
//           <View style={styles.modalOverlay}>
//             <View style={styles.detailsModal}>
//               <View style={styles.modalHeader}>
//                 <View style={{ flex: 1 }}>
//                   <Text style={styles.modalTitle}>Order Details</Text>
//                   <Text style={styles.modalSubtitle}>
//                     {selectedOrder.orderNumber}
//                   </Text>
//                 </View>

//                 <TouchableOpacity
//                   style={styles.closeButton}
//                   onPress={() => setSelectedOrder(null)}
//                 >
//                   <Text style={styles.closeButtonText}>×</Text>
//                 </TouchableOpacity>
//               </View>

//               <ScrollView
//                 style={styles.detailsScroll}
//                 contentContainerStyle={styles.detailsContent}
//               >
//                 <Text style={styles.sectionTitle}>Basic Information</Text>

//                 <View style={styles.infoGrid}>
//                   <InfoBox
//                     label="Order Number"
//                     value={selectedOrder.orderNumber || "—"}
//                   />
//                   <InfoBox
//                     label="Date & Time"
//                     value={formatDate(selectedOrder.createdAt) || "—"}
//                   />
//                   <InfoBox
//                     label="Order Type"
//                     value={getOrderType(selectedOrder).label}
//                   />
//                   <InfoBox
//                     label="Order Channel"
//                     value={getOrderChannel(selectedOrder)}
//                   />
//                   <InfoBox
//                     label="Table"
//                     value={
//                       selectedOrder.orderType === "DINE_IN"
//                         ? selectedOrder.table?.tableName || "—"
//                         : "—"
//                     }
//                   />
//                   <InfoBox label="Status" value={selectedOrder.status || "—"} />
//                   <InfoBox
//                     label="Payment Status"
//                     value={getPaymentStatus(selectedOrder)}
//                   />
//                   <InfoBox
//                     label="Total Amount"
//                     value={money(getTotal(selectedOrder))}
//                   />
//                 </View>

//                 <Text style={styles.sectionTitle}>Billing Summary</Text>
//                 <View style={styles.summaryCard}>
//                   <SummaryRow
//                     label="Subtotal"
//                     value={money(getSubtotal(selectedOrder))}
//                   />

//                   {getDiscountAmount(selectedOrder) > 0 && (
//                     <SummaryRow
//                       label={`Discount (${getDiscountPercent(selectedOrder).toFixed(2)}%)`}
//                       value={`- ${money(getDiscountAmount(selectedOrder))}`}
//                       valueColor="#c43f1a"
//                     />
//                   )}

//                   <SummaryRow
//                     label="GST / Tax"
//                     value={money(getTaxAmount(selectedOrder))}
//                   />

//                   <SummaryRow
//                     label="Total"
//                     value={money(getTotal(selectedOrder))}
//                     bold
//                   />

//                   <View style={styles.sectionDivider} />

//                   <SummaryRow
//                     label="Cash Received"
//                     value={money(getCashAmount(selectedOrder))}
//                   />
//                   <SummaryRow
//                     label="Online Received"
//                     value={money(getOnlineAmount(selectedOrder))}
//                   />
//                   <SummaryRow
//                     label="Total Paid"
//                     value={money(getPaidAmount(selectedOrder))}
//                     bold
//                   />
//                   <SummaryRow
//                     label="Balance Due"
//                     value={money(getBalanceDue(selectedOrder))}
//                     valueColor={
//                       getBalanceDue(selectedOrder) > 0 ? "#c43f1a" : "#2d4f39"
//                     }
//                     bold
//                   />
//                 </View>

//                 <Text style={styles.sectionTitle}>Order Note</Text>
//                 <View style={styles.noteBox}>
//                   <Text style={styles.noteText}>
//                     {selectedOrder.specialInstructions?.trim() ||
//                       "No notes added for this order."}
//                   </Text>
//                 </View>

//                 <View style={styles.itemsHeader}>
//                   <Text style={styles.sectionTitle}>Items</Text>
//                   <Text style={styles.mutedText}>
//                     {getTotalItems(selectedOrder)} total
//                   </Text>
//                 </View>

//                 {(selectedOrder.orderItems || []).map((item) => {
//                   const price = Number(item.price || 0);
//                   const quantity = Number(item.quantity || 0);
//                   const lineTotal =
//                     Number(item.lineTotal || 0) || price * quantity;

//                   return (
//                     <View key={String(item.id)} style={styles.detailItemRow}>
//                       <View style={{ flex: 1 }}>
//                         <Text style={styles.itemName}>
//                           {item.menuItem?.name || "Unknown Item"}
//                         </Text>

//                         <Text style={styles.itemSubtext}>
//                           {money(price)} × {quantity}
//                         </Text>

//                         {Number(item.taxRate || 0) > 0 && (
//                           <Text style={styles.itemSubtext}>
//                             GST {Number(item.taxRate).toFixed(2)}% ·{" "}
//                             {money(Number(item.taxAmount || 0))}
//                           </Text>
//                         )}

//                         {!!item.specialInstructions?.trim() && (
//                           <Text style={styles.itemSubtext}>
//                             📝 {item.specialInstructions}
//                           </Text>
//                         )}
//                       </View>

//                       <Text style={styles.itemLineTotal}>
//                         {money(lineTotal)}
//                       </Text>
//                     </View>
//                   );
//                 })}

//                 <View style={styles.grandTotalRow}>
//                   <Text style={styles.grandTotalLabel}>Final Total</Text>
//                   <Text style={styles.grandTotalValue}>
//                     {money(getTotal(selectedOrder))}
//                   </Text>
//                 </View>
//               </ScrollView>

//               <View style={styles.modalActions}>
//                 <TouchableOpacity
//                   style={styles.printButton}
//                   onPress={() => handlePrintOrder(selectedOrder)}
//                   disabled={printingId === selectedOrder.id}
//                 >
//                   <Text style={styles.printButtonText}>
//                     {printingId === selectedOrder.id ? "Printing..." : "Print"}
//                   </Text>
//                 </TouchableOpacity>

//                 {isAdmin && (
//                   <TouchableOpacity
//                     style={styles.deleteButton}
//                     onPress={() => handleDelete(selectedOrder)}
//                   >
//                     <Text style={styles.deleteButtonText}>🗑 Delete</Text>
//                   </TouchableOpacity>
//                 )}

//                 <TouchableOpacity
//                   style={styles.closeModalButton}
//                   onPress={() => setSelectedOrder(null)}
//                 >
//                   <Text style={styles.closeModalButtonText}>Close</Text>
//                 </TouchableOpacity>
//               </View>
//             </View>
//           </View>
//         )}
//       </Modal>
//     </View>
//   );
// }

// function SummaryRow({
//   label,
//   value,
//   valueColor,
//   bold,
// }: {
//   label: string;
//   value: string;
//   valueColor?: string;
//   bold?: boolean;
// }) {
//   return (
//     <View style={styles.summaryRow}>
//       <Text style={[styles.summaryLabel, bold && styles.boldText]}>
//         {label}
//       </Text>
//       <Text
//         style={[
//           styles.summaryValue,
//           bold && styles.boldText,
//           valueColor ? { color: valueColor } : null,
//         ]}
//       >
//         {value}
//       </Text>
//     </View>
//   );
// }

// function InfoBox({ label, value }: { label: string; value: string }) {
//   return (
//     <View style={styles.infoBox}>
//       <Text style={styles.infoLabel}>{label}</Text>
//       <Text style={styles.infoValue}>{value}</Text>
//     </View>
//   );
// }

// const styles = StyleSheet.create({
//   container: {
//     flex: 1,
//     backgroundColor: "#f1f5f9",
//     padding: 14,
//   },

//   header: {
//     flexDirection: "row",
//     alignItems: "center",
//     gap: 10,
//     marginBottom: 16,
//   },

//   pageTitle: {
//     fontSize: 25,
//     fontWeight: "900",
//     color: "#1e293b",
//   },

//   pageSubtitle: {
//     color: "#64748b",
//     fontSize: 11,
//     marginTop: 4,
//   },

//   countCard: {
//     backgroundColor: "#fff",
//     paddingHorizontal: 12,
//     paddingVertical: 9,
//     borderRadius: 9,
//     elevation: 2,
//   },

//   countLabel: {
//     fontSize: 9,
//     color: "#64748b",
//   },

//   countValue: {
//     fontSize: 20,
//     color: "#1e293b",
//     fontWeight: "900",
//     marginTop: 2,
//   },

//   filterCard: {
//     backgroundColor: "#fff",
//     borderRadius: 12,
//     padding: 14,
//     marginBottom: 14,
//     elevation: 1,
//   },

//   inputLabel: {
//     color: "#475569",
//     fontSize: 11,
//     fontWeight: "700",
//     marginBottom: 6,
//     marginTop: 9,
//   },

//   input: {
//     backgroundColor: "#fff",
//     borderWidth: 1,
//     borderColor: "#cbd5e1",
//     borderRadius: 8,
//     paddingHorizontal: 11,
//     paddingVertical: Platform.OS === "ios" ? 11 : 8,
//     color: "#1e293b",
//     fontSize: 13,
//   },

//   channelScroll: {
//     gap: 8,
//     paddingVertical: 3,
//   },

//   channelButton: {
//     borderWidth: 1,
//     borderColor: "#cbd5e1",
//     backgroundColor: "#fff",
//     borderRadius: 20,
//     paddingHorizontal: 12,
//     paddingVertical: 9,
//   },

//   channelButtonActive: {
//     backgroundColor: "#1e293b",
//     borderColor: "#1e293b",
//   },

//   channelButtonText: {
//     color: "#475569",
//     fontSize: 10,
//     fontWeight: "700",
//   },

//   channelButtonTextActive: {
//     color: "#fff",
//   },

//   clearButton: {
//     alignSelf: "flex-end",
//     backgroundColor: "#f1f5f9",
//     paddingHorizontal: 13,
//     paddingVertical: 9,
//     borderRadius: 8,
//     marginTop: 12,
//   },

//   clearButtonText: {
//     color: "#475569",
//     fontSize: 11,
//     fontWeight: "700",
//   },

//   listContent: {
//     paddingBottom: 30,
//   },

//   orderCard: {
//     backgroundColor: "#fff",
//     borderWidth: 1,
//     borderColor: "#e2e8f0",
//     borderRadius: 12,
//     padding: 15,
//     marginBottom: 13,
//     elevation: 2,
//   },

//   orderHeader: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     gap: 8,
//   },

//   orderHeaderLeft: {
//     flex: 1,
//   },

//   orderNumber: {
//     color: "#1e293b",
//     fontSize: 17,
//     fontWeight: "900",
//   },

//   badgeRow: {
//     flexDirection: "row",
//     flexWrap: "wrap",
//     gap: 5,
//     marginTop: 8,
//   },

//   typeBadge: {
//     backgroundColor: "#dbeafe",
//     color: "#1d4ed8",
//     paddingHorizontal: 7,
//     paddingVertical: 5,
//     borderRadius: 5,
//     fontSize: 9,
//     fontWeight: "800",
//     overflow: "hidden",
//   },

//   channelBadge: {
//     backgroundColor: "#ffedd5",
//     color: "#c2410c",
//     paddingHorizontal: 7,
//     paddingVertical: 5,
//     borderRadius: 5,
//     fontSize: 9,
//     fontWeight: "800",
//     overflow: "hidden",
//   },

//   paymentBadge: {
//     backgroundColor: "#f1f5f9",
//     color: "#475569",
//     paddingHorizontal: 7,
//     paddingVertical: 5,
//     borderRadius: 5,
//     fontSize: 9,
//     fontWeight: "800",
//     overflow: "hidden",
//   },

//   tableText: {
//     color: "#7e22ce",
//     fontSize: 11,
//     marginTop: 7,
//     fontWeight: "700",
//   },

//   dateText: {
//     color: "#64748b",
//     fontSize: 10,
//     marginTop: 8,
//   },

//   totalBlock: {
//     alignItems: "flex-end",
//   },

//   totalAmount: {
//     color: "#16a34a",
//     fontSize: 16,
//     fontWeight: "900",
//   },

//   statusBadge: {
//     overflow: "hidden",
//     borderRadius: 12,
//     paddingHorizontal: 9,
//     paddingVertical: 5,
//     fontSize: 9,
//     fontWeight: "800",
//     marginTop: 7,
//   },

//   statusGreen: {
//     backgroundColor: "#dcfce7",
//     color: "#15803d",
//   },

//   statusYellow: {
//     backgroundColor: "#fef9c3",
//     color: "#a16207",
//   },

//   statusGrey: {
//     backgroundColor: "#f1f5f9",
//     color: "#475569",
//   },

//   noteBox: {
//     backgroundColor: "#fffbeb",
//     borderWidth: 1,
//     borderColor: "#fde68a",
//     borderRadius: 8,
//     padding: 11,
//     marginTop: 13,
//   },

//   noteTitle: {
//     color: "#92400e",
//     fontSize: 11,
//     fontWeight: "800",
//     marginBottom: 5,
//   },

//   noteText: {
//     color: "#475569",
//     fontSize: 12,
//     lineHeight: 18,
//   },

//   sectionDivider: {
//     height: 1,
//     backgroundColor: "#e2e8f0",
//     marginVertical: 13,
//   },

//   itemsHeader: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     marginBottom: 9,
//   },

//   sectionTitle: {
//     color: "#1e293b",
//     fontSize: 14,
//     fontWeight: "800",
//     marginBottom: 9,
//   },

//   mutedText: {
//     color: "#64748b",
//     fontSize: 10,
//   },

//   itemRow: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     gap: 10,
//     paddingVertical: 9,
//     borderBottomWidth: 1,
//     borderBottomColor: "#f1f5f9",
//   },

//   itemName: {
//     color: "#334155",
//     fontSize: 12,
//     fontWeight: "600",
//   },

//   itemSubtext: {
//     color: "#64748b",
//     fontSize: 10,
//     marginTop: 4,
//   },

//   itemLineTotal: {
//     color: "#334155",
//     fontSize: 12,
//     fontWeight: "800",
//   },

//   summaryRow: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     paddingVertical: 6,
//     gap: 10,
//   },

//   summaryLabel: {
//     color: "#64748b",
//     fontSize: 12,
//   },

//   summaryValue: {
//     color: "#334155",
//     fontSize: 12,
//     textAlign: "right",
//   },

//   boldText: {
//     fontWeight: "900",
//     color: "#1e293b",
//   },

//   grandTotalRow: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     alignItems: "center",
//     borderTopWidth: 1,
//     borderTopColor: "#e2e8f0",
//     paddingTop: 12,
//     marginTop: 10,
//   },

//   grandTotalLabel: {
//     color: "#334155",
//     fontSize: 15,
//     fontWeight: "800",
//   },

//   grandTotalValue: {
//     color: "#16a34a",
//     fontSize: 19,
//     fontWeight: "900",
//   },

//   actionRow: {
//     flexDirection: "row",
//     flexWrap: "wrap",
//     gap: 8,
//     marginTop: 15,
//     borderTopWidth: 1,
//     borderTopColor: "#e2e8f0",
//     paddingTop: 13,
//   },

//   detailsButton: {
//     flex: 1,
//     minWidth: 85,
//     alignItems: "center",
//     backgroundColor: "#dbeafe",
//     paddingVertical: 11,
//     borderRadius: 8,
//   },

//   detailsButtonText: {
//     color: "#1d4ed8",
//     fontSize: 11,
//     fontWeight: "800",
//   },

//   printButton: {
//     flex: 1,
//     minWidth: 75,
//     alignItems: "center",
//     justifyContent: "center",
//     backgroundColor: "#059669",
//     paddingVertical: 11,
//     borderRadius: 8,
//   },

//   printButtonText: {
//     color: "#fff",
//     fontSize: 11,
//     fontWeight: "800",
//   },

//   deleteButton: {
//     flex: 1,
//     minWidth: 75,
//     alignItems: "center",
//     justifyContent: "center",
//     backgroundColor: "#fee2e2",
//     paddingVertical: 11,
//     borderRadius: 8,
//   },

//   deleteButtonText: {
//     color: "#b91c1c",
//     fontSize: 11,
//     fontWeight: "800",
//   },

//   centerContent: {
//     flex: 1,
//     justifyContent: "center",
//     alignItems: "center",
//   },

//   loadingText: {
//     color: "#64748b",
//     marginTop: 10,
//   },

//   emptyList: {
//     flexGrow: 1,
//     justifyContent: "center",
//   },

//   emptyContainer: {
//     alignItems: "center",
//     backgroundColor: "#fff",
//     padding: 30,
//     borderRadius: 12,
//   },

//   emptyIcon: {
//     fontSize: 45,
//     color: "#cbd5e1",
//   },

//   emptyTitle: {
//     color: "#334155",
//     fontSize: 17,
//     fontWeight: "800",
//     marginTop: 10,
//   },

//   emptyText: {
//     color: "#94a3b8",
//     fontSize: 12,
//     marginTop: 7,
//     textAlign: "center",
//   },

//   modalOverlay: {
//     flex: 1,
//     backgroundColor: "rgba(0,0,0,0.55)",
//     justifyContent: "center",
//     padding: 12,
//   },

//   detailsModal: {
//     backgroundColor: "#fff",
//     borderRadius: 15,
//     maxHeight: "92%",
//     overflow: "hidden",
//   },

//   modalHeader: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     alignItems: "center",
//     padding: 17,
//     borderBottomWidth: 1,
//     borderBottomColor: "#e2e8f0",
//   },

//   modalTitle: {
//     color: "#1e293b",
//     fontSize: 19,
//     fontWeight: "900",
//   },

//   modalSubtitle: {
//     color: "#64748b",
//     fontSize: 11,
//     marginTop: 4,
//   },

//   closeButton: {
//     width: 34,
//     height: 34,
//     backgroundColor: "#f1f5f9",
//     borderRadius: 8,
//     alignItems: "center",
//     justifyContent: "center",
//   },

//   closeButtonText: {
//     color: "#475569",
//     fontSize: 25,
//     lineHeight: 28,
//   },

//   detailsScroll: {
//     flexGrow: 0,
//   },

//   detailsContent: {
//     padding: 16,
//     paddingBottom: 25,
//   },

//   infoGrid: {
//     flexDirection: "row",
//     flexWrap: "wrap",
//     gap: 9,
//     marginBottom: 20,
//   },

//   infoBox: {
//     width: "48%",
//     flexGrow: 1,
//     backgroundColor: "#f8fafc",
//     borderRadius: 8,
//     padding: 11,
//   },

//   infoLabel: {
//     color: "#64748b",
//     fontSize: 10,
//   },

//   infoValue: {
//     color: "#1e293b",
//     fontSize: 11,
//     fontWeight: "800",
//     marginTop: 6,
//   },

//   summaryCard: {
//     backgroundColor: "#f8fafc",
//     borderWidth: 1,
//     borderColor: "#e2e8f0",
//     borderRadius: 9,
//     padding: 13,
//     marginBottom: 20,
//   },

//   detailItemRow: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     paddingVertical: 12,
//     borderBottomWidth: 1,
//     borderBottomColor: "#e2e8f0",
//     gap: 10,
//   },

//   modalActions: {
//     flexDirection: "row",
//     gap: 10,
//     padding: 13,
//     borderTopWidth: 1,
//     borderTopColor: "#e2e8f0",
//   },

//   closeModalButton: {
//     flex: 1,
//     backgroundColor: "#1e293b",
//     alignItems: "center",
//     justifyContent: "center",
//     borderRadius: 8,
//     paddingVertical: 12,
//   },

//   closeModalButtonText: {
//     color: "#fff",
//     fontSize: 12,
//     fontWeight: "800",
//   },
// });
