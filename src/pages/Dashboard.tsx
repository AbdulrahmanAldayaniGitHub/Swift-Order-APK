import { useCallback, useEffect, useState } from "react";

import {
  ActivityIndicator,
  AppState,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";

import { useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getBusinessProfile, getSubscription } from "../apis/api";
import { getRoleFromToken, logout } from "../auth";

import Sidebar from "../components/layout/Sidebar";
import BluetoothPrinterModal from "../utils/BluetoothPrinterModal";
import {
  ensureConnected,
  initPrinter,
  PrinterStatus,
  subscribePrinter,
} from "../utils/printerService";
import AnalyticsDashboard from "./AnalyticsDashboard";
import BusinessProfileView from "./BusinessProfileView";
import Categories from "./Categories";
import ChefOrdersView from "./ChefOrdersView";
import ContactView from "./ContactView";
import DirectPOSView from "./DirectPOSView";
import ExpensesView from "./ExpensesView";
import MenuManagement from "./MenuManagement";
import OrdersView from "./OrdersView";
import PartyView from "./PartyView";
import POSView from "./POSView";
import RegisterUser from "./RegisterUser";
import ReportsView from "./ReportsView";
import SubscriptionView from "./SubscriptionView";
import TablesView from "./TablesView";

type UserRole = "ADMIN" | "USER" | "CHEF";

type ViewName =
  | "pos"
  | "directPos"
  | "analytics"
  | "menu"
  | "tables"
  | "categories"
  | "users"
  | "chefOrders"
  | "parties"
  | "expenses"
  | "reports"
  | "profile"
  | "orders"
  | "orderHistory"
  | "subscription"
  | "contact";

type SelectedRecord = Record<string, any> | null;

type BusinessProfile = {
  businessName?: string;
  logoUrl?: string;
};

const TABLET_BREAKPOINT = 768;

const ROLE_PERMISSIONS: Record<UserRole, ViewName[]> = {
  ADMIN: [
    "pos",
    "directPos",
    "analytics",
    "menu",
    "tables",
    "categories",
    "users",
    "chefOrders",
    "parties",
    "expenses",
    "reports",
    "profile",
    "orders",
    "orderHistory",
    "subscription",
    "contact",
  ],
  USER: ["pos", "directPos", "tables", "orders", "orderHistory", "contact"],
  CHEF: ["chefOrders", "contact"],
};

const VIEW_TITLES: Record<ViewName, string> = {
  pos: "POS",
  directPos: "Direct POS",
  analytics: "Dashboard / Analytics",
  menu: "Menu Management",
  tables: "Restaurant Tables",
  categories: "Categories",
  users: "Register User",
  chefOrders: "Kitchen Orders",
  parties: "Party Management",
  expenses: "Expense Management",
  reports: "Reports / Profit",
  profile: "Business Profile",
  orders: "Orders",
  orderHistory: "Order History",
  subscription: "Subscription",
  contact: "Contact Us",
};

function isSubscriptionExpired(subscription: any): boolean {
  if (!subscription) return false;

  const status = String(subscription.status || "")
    .trim()
    .toUpperCase();
  const now = Date.now();

  const parseDate = (value: any): number | null => {
    if (!value) return null;
    const parsed = new Date(value).getTime();
    return Number.isNaN(parsed) ? null : parsed;
  };

  const trialEnd = parseDate(subscription.trialEnd);
  const periodEnd = parseDate(subscription.currentPeriodEnd);

  if (status === "EXPIRED" || status === "CANCELLED" || status === "PAST_DUE") {
    return true;
  }
  if (status === "TRIALING") return trialEnd !== null && trialEnd <= now;
  if (status === "ACTIVE") return periodEnd !== null && periodEnd <= now;

  return false;
}

export default function Dashboard() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();

  const isTablet = width >= TABLET_BREAKPOINT;
  const sidebarWidth = width >= 1000 ? 280 : 240;

  const [role, setRole] = useState<UserRole>("USER");
  const [roleLoading, setRoleLoading] = useState(true);
  const [currentView, setCurrentView] = useState<ViewName>("directPos");
  const [menuOpen, setMenuOpen] = useState(false);
  const [selectedTable, setSelectedTable] = useState<SelectedRecord>(null);
  const [selectedOrder, setSelectedOrder] = useState<SelectedRecord>(null);
  const [profile, setProfile] = useState<BusinessProfile | null>(null);
  const [showExpiredModal, setShowExpiredModal] = useState(false);

  // Bluetooth printer
  const [btOpen, setBtOpen] = useState(false);
  const [printerStatus, setPrinterStatus] =
    useState<PrinterStatus>("disconnected");
  const [printerName, setPrinterName] = useState<string | null>(null);

  // --------------------------------------------------
  // BLUETOOTH PRINTER: load saved device + auto reconnect
  // --------------------------------------------------

  useEffect(() => {
    const unsub = subscribePrinter((s, p) => {
      setPrinterStatus(s);
      setPrinterName(p?.name ?? null);
    });

    void initPrinter();

    // Reconnect whenever the app returns to foreground
    const sub = AppState.addEventListener("change", (state) => {
      if (state === "active") void ensureConnected();
    });

    return () => {
      unsub();
      sub.remove();
    };
  }, []);

  // --------------------------------------------------
  // INITIALIZE USER ROLE
  // --------------------------------------------------

  useEffect(() => {
    let active = true;

    const initializeRole = async () => {
      try {
        const tokenRole = await getRoleFromToken();
        if (!active) return;

        const normalizedRole = String(tokenRole || "USER")
          .trim()
          .toUpperCase();

        const validRole: UserRole =
          normalizedRole === "ADMIN" || normalizedRole === "CHEF"
            ? normalizedRole
            : "USER";

        setRole(validRole);
        setCurrentView(validRole === "CHEF" ? "chefOrders" : "directPos");
      } catch (error) {
        console.error("Role initialization failed:", error);
        if (active) router.replace("/" as any);
      } finally {
        if (active) setRoleLoading(false);
      }
    };

    void initializeRole();

    return () => {
      active = false;
    };
  }, [router]);

  // --------------------------------------------------
  // ROLE PERMISSIONS
  // --------------------------------------------------

  const canAccessView = useCallback(
    (view: ViewName) => ROLE_PERMISSIONS[role]?.includes(view) ?? false,
    [role],
  );

  // --------------------------------------------------
  // CHECK ADMIN SUBSCRIPTION
  // --------------------------------------------------

  useEffect(() => {
    let active = true;

    const checkSubscription = async () => {
      if (role !== "ADMIN") {
        setShowExpiredModal(false);
        return;
      }
      try {
        const subscription = await getSubscription();
        if (!active) return;
        setShowExpiredModal(isSubscriptionExpired(subscription));
      } catch (error) {
        console.error("Subscription expiry check failed:", error);
      }
    };

    if (!roleLoading) void checkSubscription();

    return () => {
      active = false;
    };
  }, [role, roleLoading]);

  // --------------------------------------------------
  // LOAD BUSINESS PROFILE
  // --------------------------------------------------

  useEffect(() => {
    let active = true;

    const loadProfile = async () => {
      if (role !== "ADMIN") {
        setProfile(null);
        return;
      }
      try {
        const data = await getBusinessProfile();
        if (active) setProfile(data || null);
      } catch (error) {
        console.error("Business profile load error:", error);
      }
    };

    if (!roleLoading) void loadProfile();

    return () => {
      active = false;
    };
  }, [role, roleLoading]);

  // --------------------------------------------------
  // PROTECT CURRENT VIEW
  // --------------------------------------------------

  useEffect(() => {
    if (roleLoading) return;
    if (!canAccessView(currentView)) {
      setCurrentView(role === "CHEF" ? "chefOrders" : "directPos");
    }
  }, [currentView, role, roleLoading, canAccessView]);

  useEffect(() => {
    if (isTablet) setMenuOpen(false);
  }, [isTablet]);

  // --------------------------------------------------
  // HANDLERS
  // --------------------------------------------------

  const handleViewChange = useCallback(
    (view: string) => {
      const target = view as ViewName;
      if (!canAccessView(target)) {
        console.warn(`Role "${role}" cannot access "${view}".`);
        return;
      }
      setCurrentView(target);
      setMenuOpen(false);
    },
    [canAccessView, role],
  );

  const handleOpenPOS = useCallback(
    (table: SelectedRecord, order: SelectedRecord) => {
      if (!canAccessView("pos")) return;
      setSelectedTable(table || null);
      setSelectedOrder(order || null);
      setCurrentView("pos");
      setMenuOpen(false);
    },
    [canAccessView],
  );

  const handlePayNow = () => {
    setShowExpiredModal(false);
    setCurrentView("subscription");
    setMenuOpen(false);
  };

  const handleLogout = async () => {
    try {
      await logout();
      router.replace("/auth/login" as any);
    } catch (error) {
      console.error("Logout failed:", error);
    }
  };

  const pageTitle = VIEW_TITLES[currentView] || "POS";

  // --------------------------------------------------
  // RENDER SELECTED SCREEN
  // --------------------------------------------------

  const renderView = () => {
    if (!canAccessView(currentView)) {
      return (
        <View style={styles.placeholder}>
          <Text style={styles.placeholderTitle}>Access restricted</Text>
          <Text style={styles.placeholderText}>
            Your account does not have permission to access this section.
          </Text>
        </View>
      );
    }

    switch (currentView) {
      case "pos":
        return (
          <POSView
            key={`${selectedTable?.id ?? "no-table"}-${selectedOrder?.id ?? "no-order"}`}
            table={selectedTable}
            order={selectedOrder}
            onTableSelected={(nextTable, nextOrder) => {
              setSelectedTable(nextTable || null);
              setSelectedOrder(nextOrder || null);
            }}
            onOrderCompleted={() => {
              // Keep the table selected in POS, but discard the completed order ID.
              setSelectedOrder(null);
            }}
          />
        );
      case "contact":
        return <ContactView />;
      case "directPos":
        return <DirectPOSView />;
      case "analytics":
        return <AnalyticsDashboard />;
      case "categories":
        return <Categories />;
      case "menu":
        return <MenuManagement />;
      case "orders":
      case "orderHistory":
        return <OrdersView />;
      case "chefOrders":
        return <ChefOrdersView />;
      case "tables":
        return <TablesView onOpenPOS={handleOpenPOS} />;
      case "expenses":
        return <ExpensesView />;
      case "reports":
        return <ReportsView />;
      case "parties":
        return <PartyView />;
      case "users":
        return <RegisterUser />;
      case "profile":
        return <BusinessProfileView />;
      case "subscription":
        return <SubscriptionView />;
      default:
        return role === "CHEF" ? <ChefOrdersView /> : <DirectPOSView />;
    }
  };

  // --------------------------------------------------
  // LOADING SCREEN
  // --------------------------------------------------

  if (roleLoading) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator size="large" color={COLORS.chili} />
        <Text style={styles.loadingText}>Loading SwiftOrder...</Text>
      </View>
    );
  }

  const dotColor =
    printerStatus === "connected"
      ? COLORS.herb
      : printerStatus === "connecting"
        ? "#d9a21b"
        : COLORS.chili;

  const showPrinterButton = role !== "CHEF";

  // --------------------------------------------------
  // MAIN DASHBOARD
  // --------------------------------------------------

  return (
    <View style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.white} />

      {isTablet && (
        <Sidebar
          permanent
          width={sidebarWidth}
          currentView={currentView}
          onViewChange={handleViewChange}
          role={role}
          mobileOpen={false}
          setMobileOpen={setMenuOpen}
          onLogout={handleLogout}
        />
      )}

      <View style={styles.column}>
        {/* HEADER */}
        <View
          style={[
            styles.header,
            {
              paddingTop: insets.top,
              height: 62 + insets.top,
              paddingLeft: isTablet ? 16 : Math.max(insets.left, 12),
              paddingRight: Math.max(insets.right, 12),
            },
          ]}
        >
          <View style={styles.headerLeft}>
            {!isTablet && (
              <Pressable
                style={styles.menuButton}
                onPress={() => setMenuOpen(true)}
                hitSlop={6}
              >
                <Text style={styles.menuIcon}>☰</Text>
              </Pressable>
            )}

            {role === "ADMIN" && profile?.logoUrl ? (
              <Image
                source={{ uri: profile.logoUrl }}
                style={styles.businessLogo}
                resizeMode="contain"
              />
            ) : null}

            <View style={styles.headerTitles}>
              <Text
                style={[
                  styles.businessName,
                  isTablet && styles.businessNameTablet,
                ]}
                numberOfLines={1}
              >
                {profile?.businessName || "SwiftOrder"}
              </Text>
              <Text style={styles.pageTitle} numberOfLines={1}>
                {pageTitle}
              </Text>
            </View>
          </View>

          <View style={styles.headerRight}>
            {showPrinterButton && (
              <Pressable
                style={styles.printerButton}
                onPress={() => setBtOpen(true)}
                hitSlop={6}
              >
                <View
                  style={[styles.statusDot, { backgroundColor: dotColor }]}
                />
                <Text style={styles.printerIcon}>🖨</Text>
                {isTablet && (
                  <Text style={styles.printerLabel} numberOfLines={1}>
                    {printerName || "Connect Printer"}
                  </Text>
                )}
              </Pressable>
            )}

            {!isTablet && (
              <Pressable style={styles.logoutButton} onPress={handleLogout}>
                <Text style={styles.logoutText}>Logout</Text>
              </Pressable>
            )}
          </View>
        </View>

        {/* SCREEN CONTENT */}
        <View
          style={[
            styles.mainContent,
            {
              paddingLeft: isTablet ? 16 : Math.max(insets.left, 12),
              paddingRight: Math.max(insets.right, 12),
              paddingBottom: Math.max(insets.bottom, 12),
              paddingTop: isTablet ? 16 : 12,
            },
          ]}
        >
          {renderView()}
        </View>
      </View>

      {!isTablet && (
        <Sidebar
          width={Math.min(320, Math.round(width * 0.82))}
          currentView={currentView}
          onViewChange={handleViewChange}
          role={role}
          mobileOpen={menuOpen}
          setMobileOpen={setMenuOpen}
          onLogout={handleLogout}
        />
      )}

      {/* BLUETOOTH PRINTER */}
      <BluetoothPrinterModal
        visible={btOpen}
        onClose={() => setBtOpen(false)}
      />

      {/* SUBSCRIPTION EXPIRED MODAL */}
      <Modal
        visible={showExpiredModal && role === "ADMIN"}
        transparent
        animationType="fade"
        statusBarTranslucent
        supportedOrientations={["portrait", "landscape"]}
        onRequestClose={() => setShowExpiredModal(false)}
      >
        <View style={styles.modalOverlay}>
          <ScrollView
            contentContainerStyle={[
              styles.modalScroll,
              {
                paddingTop: Math.max(insets.top, 20),
                paddingBottom: Math.max(insets.bottom, 20),
                paddingLeft: Math.max(insets.left, 20),
                paddingRight: Math.max(insets.right, 20),
              },
            ]}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.expiredCard}>
              <View style={styles.expiredIcon}>
                <Text style={styles.expiredIconText}>!</Text>
              </View>

              <Text style={styles.expiredTitle}>Subscription Expired</Text>

              <Text style={styles.expiredDescription}>
                Your free trial or paid subscription has expired. Please renew
                your subscription to continue using SwiftOrder.
              </Text>

              <Pressable style={styles.payNowButton} onPress={handlePayNow}>
                <Text style={styles.payNowText}>
                  Pay Now — Renew Subscription
                </Text>
              </Pressable>

              <Pressable
                style={styles.payLaterButton}
                onPress={() => setShowExpiredModal(false)}
              >
                <Text style={styles.payLaterText}>Pay Later</Text>
              </Pressable>
            </View>
          </ScrollView>
        </View>
      </Modal>
    </View>
  );
}

const COLORS = {
  ink: "#1c1a17",
  paper: "#fbf9f4",
  paperDim: "#f2ede1",
  white: "#fffdf8",
  chili: "#e4572e",
  chiliDark: "#c43f1a",
  herb: "#3f6b4f",
  stone: "#6b6459",
  stoneLight: "#a49c8d",
  line: "#ddd4c2",
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: "row",
    backgroundColor: COLORS.paperDim,
  },
  column: { flex: 1, minWidth: 0 },

  loadingScreen: {
    flex: 1,
    backgroundColor: COLORS.paper,
    justifyContent: "center",
    alignItems: "center",
  },
  loadingText: {
    marginTop: 14,
    color: COLORS.stone,
    fontSize: 14,
    fontWeight: "600",
  },

  header: {
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    elevation: 3,
  },
  headerLeft: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    minWidth: 0,
  },
  headerRight: { flexDirection: "row", alignItems: "center", gap: 8 },

  menuButton: {
    width: 44,
    height: 44,
    justifyContent: "center",
    alignItems: "center",
    borderRadius: 8,
    backgroundColor: COLORS.paperDim,
  },
  menuIcon: { color: COLORS.ink, fontSize: 23 },

  businessLogo: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  headerTitles: { flex: 1, minWidth: 0 },
  businessName: { color: COLORS.ink, fontSize: 17, fontWeight: "900" },
  businessNameTablet: { fontSize: 20 },
  pageTitle: {
    color: COLORS.chili,
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 1,
    marginTop: 3,
    textTransform: "uppercase",
  },

  printerButton: {
    minHeight: 44,
    minWidth: 44,
    maxWidth: 200,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.paperDim,
  },
  statusDot: { width: 9, height: 9, borderRadius: 5 },
  printerIcon: { fontSize: 18 },
  printerLabel: {
    color: COLORS.ink,
    fontSize: 12,
    fontWeight: "800",
    flexShrink: 1,
  },

  logoutButton: {
    minHeight: 44,
    justifyContent: "center",
    backgroundColor: COLORS.chili,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  logoutText: { color: "#fff", fontSize: 12, fontWeight: "800" },

  mainContent: { flex: 1 },

  placeholder: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderRadius: 10,
    padding: 22,
    justifyContent: "center",
    alignItems: "center",
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  placeholderTitle: {
    color: COLORS.ink,
    fontSize: 23,
    fontWeight: "900",
    textAlign: "center",
  },
  placeholderText: {
    color: COLORS.stone,
    fontSize: 14,
    textAlign: "center",
    marginTop: 10,
    lineHeight: 21,
  },

  modalOverlay: { flex: 1, backgroundColor: "rgba(18,16,14,0.68)" },
  modalScroll: { flexGrow: 1, justifyContent: "center", alignItems: "center" },
  expiredCard: {
    width: "100%",
    maxWidth: 440,
    backgroundColor: COLORS.white,
    borderRadius: 16,
    padding: 25,
    alignItems: "center",
    borderWidth: 1,
    borderColor: "#f3c3b0",
  },
  expiredIcon: {
    width: 58,
    height: 58,
    borderRadius: 30,
    backgroundColor: "#fdece6",
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 16,
  },
  expiredIconText: { color: COLORS.chiliDark, fontSize: 30, fontWeight: "900" },
  expiredTitle: {
    color: COLORS.ink,
    fontSize: 23,
    fontWeight: "900",
    textAlign: "center",
  },
  expiredDescription: {
    color: COLORS.stone,
    fontSize: 14,
    lineHeight: 22,
    textAlign: "center",
    marginTop: 12,
    marginBottom: 22,
  },
  payNowButton: {
    width: "100%",
    backgroundColor: COLORS.chili,
    borderRadius: 8,
    padding: 14,
    alignItems: "center",
  },
  payNowText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "900",
    textAlign: "center",
  },
  payLaterButton: { padding: 13, marginTop: 8 },
  payLaterText: { color: COLORS.stone, fontSize: 14, fontWeight: "700" },
});

// import { useCallback, useEffect, useState } from "react";

// import {
//   ActivityIndicator,
//   AppState,
//   Image,
//   Modal,
//   Pressable,
//   ScrollView,
//   StatusBar,
//   StyleSheet,
//   Text,
//   useWindowDimensions,
//   View,
// } from "react-native";

// import { useRouter } from "expo-router";
// import { useSafeAreaInsets } from "react-native-safe-area-context";

// import { getBusinessProfile, getSubscription } from "../apis/api";
// import { getRoleFromToken, logout } from "../auth";

// import Sidebar from "../components/layout/Sidebar";
// import BluetoothPrinterModal from "../utils/BluetoothPrinterModal";
// import {
//   ensureConnected,
//   initPrinter,
//   PrinterStatus,
//   subscribePrinter,
// } from "../utils/printerService";
// import AnalyticsDashboard from "./AnalyticsDashboard";
// import BusinessProfileView from "./BusinessProfileView";
// import Categories from "./Categories";
// import ChefOrdersView from "./ChefOrdersView";
// import ContactView from "./ContactView";
// import DirectPOSView from "./DirectPOSView";
// import ExpensesView from "./ExpensesView";
// import MenuManagement from "./MenuManagement";
// import OrdersView from "./OrdersView";
// import PartyView from "./PartyView";
// import POSView from "./POSView";
// import RegisterUser from "./RegisterUser";
// import ReportsView from "./ReportsView";
// import SubscriptionView from "./SubscriptionView";
// import TablesView from "./TablesView";

// type UserRole = "ADMIN" | "USER" | "CHEF";

// type ViewName =
//   | "pos"
//   | "directPos"
//   | "analytics"
//   | "menu"
//   | "tables"
//   | "categories"
//   | "users"
//   | "chefOrders"
//   | "parties"
//   | "expenses"
//   | "reports"
//   | "profile"
//   | "orders"
//   | "orderHistory"
//   | "subscription"
//   | "contact";

// type SelectedRecord = Record<string, any> | null;

// type BusinessProfile = {
//   businessName?: string;
//   logoUrl?: string;
// };

// const TABLET_BREAKPOINT = 768;

// const ROLE_PERMISSIONS: Record<UserRole, ViewName[]> = {
//   ADMIN: [
//     "pos",
//     "directPos",
//     "analytics",
//     "menu",
//     "tables",
//     "categories",
//     "users",
//     "chefOrders",
//     "parties",
//     "expenses",
//     "reports",
//     "profile",
//     "orders",
//     "orderHistory",
//     "subscription",
//     "contact",
//   ],
//   USER: ["pos", "directPos", "tables", "orders", "orderHistory", "contact"],
//   CHEF: ["chefOrders", "contact"],
// };

// const VIEW_TITLES: Record<ViewName, string> = {
//   pos: "POS",
//   directPos: "Direct POS",
//   analytics: "Dashboard / Analytics",
//   menu: "Menu Management",
//   tables: "Restaurant Tables",
//   categories: "Categories",
//   users: "Register User",
//   chefOrders: "Kitchen Orders",
//   parties: "Party Management",
//   expenses: "Expense Management",
//   reports: "Reports / Profit",
//   profile: "Business Profile",
//   orders: "Orders",
//   orderHistory: "Order History",
//   subscription: "Subscription",
//   contact: "Contact Us",
// };

// function isSubscriptionExpired(subscription: any): boolean {
//   if (!subscription) return false;

//   const status = String(subscription.status || "")
//     .trim()
//     .toUpperCase();
//   const now = Date.now();

//   const parseDate = (value: any): number | null => {
//     if (!value) return null;
//     const parsed = new Date(value).getTime();
//     return Number.isNaN(parsed) ? null : parsed;
//   };

//   const trialEnd = parseDate(subscription.trialEnd);
//   const periodEnd = parseDate(subscription.currentPeriodEnd);

//   if (status === "EXPIRED" || status === "CANCELLED" || status === "PAST_DUE") {
//     return true;
//   }
//   if (status === "TRIALING") return trialEnd !== null && trialEnd <= now;
//   if (status === "ACTIVE") return periodEnd !== null && periodEnd <= now;

//   return false;
// }

// export default function Dashboard() {
//   const router = useRouter();
//   const insets = useSafeAreaInsets();
//   const { width } = useWindowDimensions();

//   const isTablet = width >= TABLET_BREAKPOINT;
//   const sidebarWidth = width >= 1000 ? 280 : 240;

//   const [role, setRole] = useState<UserRole>("USER");
//   const [roleLoading, setRoleLoading] = useState(true);
//   const [currentView, setCurrentView] = useState<ViewName>("directPos");
//   const [menuOpen, setMenuOpen] = useState(false);
//   const [selectedTable, setSelectedTable] = useState<SelectedRecord>(null);
//   const [selectedOrder, setSelectedOrder] = useState<SelectedRecord>(null);
//   const [profile, setProfile] = useState<BusinessProfile | null>(null);
//   const [showExpiredModal, setShowExpiredModal] = useState(false);

//   // Bluetooth printer
//   const [btOpen, setBtOpen] = useState(false);
//   const [printerStatus, setPrinterStatus] =
//     useState<PrinterStatus>("disconnected");
//   const [printerName, setPrinterName] = useState<string | null>(null);

//   // --------------------------------------------------
//   // BLUETOOTH PRINTER: load saved device + auto reconnect
//   // --------------------------------------------------

//   useEffect(() => {
//     const unsub = subscribePrinter((s, p) => {
//       setPrinterStatus(s);
//       setPrinterName(p?.name ?? null);
//     });

//     void initPrinter();

//     // Reconnect whenever the app returns to foreground
//     const sub = AppState.addEventListener("change", (state) => {
//       if (state === "active") void ensureConnected();
//     });

//     return () => {
//       unsub();
//       sub.remove();
//     };
//   }, []);

//   // --------------------------------------------------
//   // INITIALIZE USER ROLE
//   // --------------------------------------------------

//   useEffect(() => {
//     let active = true;

//     const initializeRole = async () => {
//       try {
//         const tokenRole = await getRoleFromToken();
//         if (!active) return;

//         const normalizedRole = String(tokenRole || "USER")
//           .trim()
//           .toUpperCase();

//         const validRole: UserRole =
//           normalizedRole === "ADMIN" || normalizedRole === "CHEF"
//             ? normalizedRole
//             : "USER";

//         setRole(validRole);
//         setCurrentView(validRole === "CHEF" ? "chefOrders" : "directPos");
//       } catch (error) {
//         console.error("Role initialization failed:", error);
//         if (active) router.replace("/" as any);
//       } finally {
//         if (active) setRoleLoading(false);
//       }
//     };

//     void initializeRole();

//     return () => {
//       active = false;
//     };
//   }, [router]);

//   // --------------------------------------------------
//   // ROLE PERMISSIONS
//   // --------------------------------------------------

//   const canAccessView = useCallback(
//     (view: ViewName) => ROLE_PERMISSIONS[role]?.includes(view) ?? false,
//     [role],
//   );

//   // --------------------------------------------------
//   // CHECK ADMIN SUBSCRIPTION
//   // --------------------------------------------------

//   useEffect(() => {
//     let active = true;

//     const checkSubscription = async () => {
//       if (role !== "ADMIN") {
//         setShowExpiredModal(false);
//         return;
//       }
//       try {
//         const subscription = await getSubscription();
//         if (!active) return;
//         setShowExpiredModal(isSubscriptionExpired(subscription));
//       } catch (error) {
//         console.error("Subscription expiry check failed:", error);
//       }
//     };

//     if (!roleLoading) void checkSubscription();

//     return () => {
//       active = false;
//     };
//   }, [role, roleLoading]);

//   // --------------------------------------------------
//   // LOAD BUSINESS PROFILE
//   // --------------------------------------------------

//   useEffect(() => {
//     let active = true;

//     const loadProfile = async () => {
//       if (role !== "ADMIN") {
//         setProfile(null);
//         return;
//       }
//       try {
//         const data = await getBusinessProfile();
//         if (active) setProfile(data || null);
//       } catch (error) {
//         console.error("Business profile load error:", error);
//       }
//     };

//     if (!roleLoading) void loadProfile();

//     return () => {
//       active = false;
//     };
//   }, [role, roleLoading]);

//   // --------------------------------------------------
//   // PROTECT CURRENT VIEW
//   // --------------------------------------------------

//   useEffect(() => {
//     if (roleLoading) return;
//     if (!canAccessView(currentView)) {
//       setCurrentView(role === "CHEF" ? "chefOrders" : "directPos");
//     }
//   }, [currentView, role, roleLoading, canAccessView]);

//   useEffect(() => {
//     if (isTablet) setMenuOpen(false);
//   }, [isTablet]);

//   // --------------------------------------------------
//   // HANDLERS
//   // --------------------------------------------------

//   const handleViewChange = useCallback(
//     (view: string) => {
//       const target = view as ViewName;
//       if (!canAccessView(target)) {
//         console.warn(`Role "${role}" cannot access "${view}".`);
//         return;
//       }
//       setCurrentView(target);
//       setMenuOpen(false);
//     },
//     [canAccessView, role],
//   );

//   const handleOpenPOS = useCallback(
//     (table: SelectedRecord, order: SelectedRecord) => {
//       if (!canAccessView("pos")) return;
//       setSelectedTable(table || null);
//       setSelectedOrder(order || null);
//       setCurrentView("pos");
//       setMenuOpen(false);
//     },
//     [canAccessView],
//   );

//   const handlePayNow = () => {
//     setShowExpiredModal(false);
//     setCurrentView("subscription");
//     setMenuOpen(false);
//   };

//   const handleLogout = async () => {
//     try {
//       await logout();
//       router.replace("/auth/login" as any);
//     } catch (error) {
//       console.error("Logout failed:", error);
//     }
//   };

//   const pageTitle = VIEW_TITLES[currentView] || "POS";

//   // --------------------------------------------------
//   // RENDER SELECTED SCREEN
//   // --------------------------------------------------

//   const renderView = () => {
//     if (!canAccessView(currentView)) {
//       return (
//         <View style={styles.placeholder}>
//           <Text style={styles.placeholderTitle}>Access restricted</Text>
//           <Text style={styles.placeholderText}>
//             Your account does not have permission to access this section.
//           </Text>
//         </View>
//       );
//     }

//     switch (currentView) {
//       case "pos":
//         return <POSView table={selectedTable} order={selectedOrder} />;
//       case "contact":
//         return <ContactView />;
//       case "directPos":
//         return <DirectPOSView />;
//       case "analytics":
//         return <AnalyticsDashboard />;
//       case "categories":
//         return <Categories />;
//       case "menu":
//         return <MenuManagement />;
//       case "orders":
//       case "orderHistory":
//         return <OrdersView />;
//       case "chefOrders":
//         return <ChefOrdersView />;
//       case "tables":
//         return <TablesView onOpenPOS={handleOpenPOS} />;
//       case "expenses":
//         return <ExpensesView />;
//       case "reports":
//         return <ReportsView />;
//       case "parties":
//         return <PartyView />;
//       case "users":
//         return <RegisterUser />;
//       case "profile":
//         return <BusinessProfileView />;
//       case "subscription":
//         return <SubscriptionView />;
//       default:
//         return role === "CHEF" ? <ChefOrdersView /> : <DirectPOSView />;
//     }
//   };

//   // --------------------------------------------------
//   // LOADING SCREEN
//   // --------------------------------------------------

//   if (roleLoading) {
//     return (
//       <View style={styles.loadingScreen}>
//         <ActivityIndicator size="large" color={COLORS.chili} />
//         <Text style={styles.loadingText}>Loading SwiftOrder...</Text>
//       </View>
//     );
//   }

//   const dotColor =
//     printerStatus === "connected"
//       ? COLORS.herb
//       : printerStatus === "connecting"
//         ? "#d9a21b"
//         : COLORS.chili;

//   const showPrinterButton = role !== "CHEF";

//   // --------------------------------------------------
//   // MAIN DASHBOARD
//   // --------------------------------------------------

//   return (
//     <View style={styles.container}>
//       <StatusBar barStyle="dark-content" backgroundColor={COLORS.white} />

//       {isTablet && (
//         <Sidebar
//           permanent
//           width={sidebarWidth}
//           currentView={currentView}
//           onViewChange={handleViewChange}
//           role={role}
//           mobileOpen={false}
//           setMobileOpen={setMenuOpen}
//           onLogout={handleLogout}
//         />
//       )}

//       <View style={styles.column}>
//         {/* HEADER */}
//         <View
//           style={[
//             styles.header,
//             {
//               paddingTop: insets.top,
//               height: 62 + insets.top,
//               paddingLeft: isTablet ? 16 : Math.max(insets.left, 12),
//               paddingRight: Math.max(insets.right, 12),
//             },
//           ]}
//         >
//           <View style={styles.headerLeft}>
//             {!isTablet && (
//               <Pressable
//                 style={styles.menuButton}
//                 onPress={() => setMenuOpen(true)}
//                 hitSlop={6}
//               >
//                 <Text style={styles.menuIcon}>☰</Text>
//               </Pressable>
//             )}

//             {role === "ADMIN" && profile?.logoUrl ? (
//               <Image
//                 source={{ uri: profile.logoUrl }}
//                 style={styles.businessLogo}
//                 resizeMode="contain"
//               />
//             ) : null}

//             <View style={styles.headerTitles}>
//               <Text
//                 style={[
//                   styles.businessName,
//                   isTablet && styles.businessNameTablet,
//                 ]}
//                 numberOfLines={1}
//               >
//                 {profile?.businessName || "SwiftOrder"}
//               </Text>
//               <Text style={styles.pageTitle} numberOfLines={1}>
//                 {pageTitle}
//               </Text>
//             </View>
//           </View>

//           <View style={styles.headerRight}>
//             {showPrinterButton && (
//               <Pressable
//                 style={styles.printerButton}
//                 onPress={() => setBtOpen(true)}
//                 hitSlop={6}
//               >
//                 <View
//                   style={[styles.statusDot, { backgroundColor: dotColor }]}
//                 />
//                 <Text style={styles.printerIcon}>🖨</Text>
//                 {isTablet && (
//                   <Text style={styles.printerLabel} numberOfLines={1}>
//                     {printerName || "Connect Printer"}
//                   </Text>
//                 )}
//               </Pressable>
//             )}

//             {!isTablet && (
//               <Pressable style={styles.logoutButton} onPress={handleLogout}>
//                 <Text style={styles.logoutText}>Logout</Text>
//               </Pressable>
//             )}
//           </View>
//         </View>

//         {/* SCREEN CONTENT */}
//         <View
//           style={[
//             styles.mainContent,
//             {
//               paddingLeft: isTablet ? 16 : Math.max(insets.left, 12),
//               paddingRight: Math.max(insets.right, 12),
//               paddingBottom: Math.max(insets.bottom, 12),
//               paddingTop: isTablet ? 16 : 12,
//             },
//           ]}
//         >
//           {renderView()}
//         </View>
//       </View>

//       {!isTablet && (
//         <Sidebar
//           width={Math.min(320, Math.round(width * 0.82))}
//           currentView={currentView}
//           onViewChange={handleViewChange}
//           role={role}
//           mobileOpen={menuOpen}
//           setMobileOpen={setMenuOpen}
//           onLogout={handleLogout}
//         />
//       )}

//       {/* BLUETOOTH PRINTER */}
//       <BluetoothPrinterModal
//         visible={btOpen}
//         onClose={() => setBtOpen(false)}
//       />

//       {/* SUBSCRIPTION EXPIRED MODAL */}
//       <Modal
//         visible={showExpiredModal && role === "ADMIN"}
//         transparent
//         animationType="fade"
//         statusBarTranslucent
//         supportedOrientations={["portrait", "landscape"]}
//         onRequestClose={() => setShowExpiredModal(false)}
//       >
//         <View style={styles.modalOverlay}>
//           <ScrollView
//             contentContainerStyle={[
//               styles.modalScroll,
//               {
//                 paddingTop: Math.max(insets.top, 20),
//                 paddingBottom: Math.max(insets.bottom, 20),
//                 paddingLeft: Math.max(insets.left, 20),
//                 paddingRight: Math.max(insets.right, 20),
//               },
//             ]}
//             showsVerticalScrollIndicator={false}
//           >
//             <View style={styles.expiredCard}>
//               <View style={styles.expiredIcon}>
//                 <Text style={styles.expiredIconText}>!</Text>
//               </View>

//               <Text style={styles.expiredTitle}>Subscription Expired</Text>

//               <Text style={styles.expiredDescription}>
//                 Your free trial or paid subscription has expired. Please renew
//                 your subscription to continue using SwiftOrder.
//               </Text>

//               <Pressable style={styles.payNowButton} onPress={handlePayNow}>
//                 <Text style={styles.payNowText}>
//                   Pay Now — Renew Subscription
//                 </Text>
//               </Pressable>

//               <Pressable
//                 style={styles.payLaterButton}
//                 onPress={() => setShowExpiredModal(false)}
//               >
//                 <Text style={styles.payLaterText}>Pay Later</Text>
//               </Pressable>
//             </View>
//           </ScrollView>
//         </View>
//       </Modal>
//     </View>
//   );
// }

// const COLORS = {
//   ink: "#1c1a17",
//   paper: "#fbf9f4",
//   paperDim: "#f2ede1",
//   white: "#fffdf8",
//   chili: "#e4572e",
//   chiliDark: "#c43f1a",
//   herb: "#3f6b4f",
//   stone: "#6b6459",
//   stoneLight: "#a49c8d",
//   line: "#ddd4c2",
// };

// const styles = StyleSheet.create({
//   container: {
//     flex: 1,
//     flexDirection: "row",
//     backgroundColor: COLORS.paperDim,
//   },
//   column: { flex: 1, minWidth: 0 },

//   loadingScreen: {
//     flex: 1,
//     backgroundColor: COLORS.paper,
//     justifyContent: "center",
//     alignItems: "center",
//   },
//   loadingText: {
//     marginTop: 14,
//     color: COLORS.stone,
//     fontSize: 14,
//     fontWeight: "600",
//   },

//   header: {
//     backgroundColor: COLORS.white,
//     borderBottomWidth: 1,
//     borderBottomColor: COLORS.line,
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     elevation: 3,
//   },
//   headerLeft: {
//     flex: 1,
//     flexDirection: "row",
//     alignItems: "center",
//     gap: 10,
//     minWidth: 0,
//   },
//   headerRight: { flexDirection: "row", alignItems: "center", gap: 8 },

//   menuButton: {
//     width: 44,
//     height: 44,
//     justifyContent: "center",
//     alignItems: "center",
//     borderRadius: 8,
//     backgroundColor: COLORS.paperDim,
//   },
//   menuIcon: { color: COLORS.ink, fontSize: 23 },

//   businessLogo: {
//     width: 36,
//     height: 36,
//     borderRadius: 18,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//   },
//   headerTitles: { flex: 1, minWidth: 0 },
//   businessName: { color: COLORS.ink, fontSize: 17, fontWeight: "900" },
//   businessNameTablet: { fontSize: 20 },
//   pageTitle: {
//     color: COLORS.chili,
//     fontSize: 10,
//     fontWeight: "800",
//     letterSpacing: 1,
//     marginTop: 3,
//     textTransform: "uppercase",
//   },

//   printerButton: {
//     minHeight: 44,
//     minWidth: 44,
//     maxWidth: 200,
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "center",
//     gap: 6,
//     paddingHorizontal: 12,
//     borderRadius: 8,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     backgroundColor: COLORS.paperDim,
//   },
//   statusDot: { width: 9, height: 9, borderRadius: 5 },
//   printerIcon: { fontSize: 18 },
//   printerLabel: {
//     color: COLORS.ink,
//     fontSize: 12,
//     fontWeight: "800",
//     flexShrink: 1,
//   },

//   logoutButton: {
//     minHeight: 44,
//     justifyContent: "center",
//     backgroundColor: COLORS.chili,
//     paddingHorizontal: 14,
//     borderRadius: 8,
//   },
//   logoutText: { color: "#fff", fontSize: 12, fontWeight: "800" },

//   mainContent: { flex: 1 },

//   placeholder: {
//     flex: 1,
//     backgroundColor: COLORS.white,
//     borderRadius: 10,
//     padding: 22,
//     justifyContent: "center",
//     alignItems: "center",
//     borderWidth: 1,
//     borderColor: COLORS.line,
//   },
//   placeholderTitle: {
//     color: COLORS.ink,
//     fontSize: 23,
//     fontWeight: "900",
//     textAlign: "center",
//   },
//   placeholderText: {
//     color: COLORS.stone,
//     fontSize: 14,
//     textAlign: "center",
//     marginTop: 10,
//     lineHeight: 21,
//   },

//   modalOverlay: { flex: 1, backgroundColor: "rgba(18,16,14,0.68)" },
//   modalScroll: { flexGrow: 1, justifyContent: "center", alignItems: "center" },
//   expiredCard: {
//     width: "100%",
//     maxWidth: 440,
//     backgroundColor: COLORS.white,
//     borderRadius: 16,
//     padding: 25,
//     alignItems: "center",
//     borderWidth: 1,
//     borderColor: "#f3c3b0",
//   },
//   expiredIcon: {
//     width: 58,
//     height: 58,
//     borderRadius: 30,
//     backgroundColor: "#fdece6",
//     justifyContent: "center",
//     alignItems: "center",
//     marginBottom: 16,
//   },
//   expiredIconText: { color: COLORS.chiliDark, fontSize: 30, fontWeight: "900" },
//   expiredTitle: {
//     color: COLORS.ink,
//     fontSize: 23,
//     fontWeight: "900",
//     textAlign: "center",
//   },
//   expiredDescription: {
//     color: COLORS.stone,
//     fontSize: 14,
//     lineHeight: 22,
//     textAlign: "center",
//     marginTop: 12,
//     marginBottom: 22,
//   },
//   payNowButton: {
//     width: "100%",
//     backgroundColor: COLORS.chili,
//     borderRadius: 8,
//     padding: 14,
//     alignItems: "center",
//   },
//   payNowText: {
//     color: "#fff",
//     fontSize: 14,
//     fontWeight: "900",
//     textAlign: "center",
//   },
//   payLaterButton: { padding: 13, marginTop: 8 },
//   payLaterText: { color: COLORS.stone, fontSize: 14, fontWeight: "700" },
// });

// import { useCallback, useEffect, useState } from "react";

// import {
//   ActivityIndicator,
//   Image,
//   Modal,
//   Pressable,
//   ScrollView,
//   StatusBar,
//   StyleSheet,
//   Text,
//   useWindowDimensions,
//   View,
// } from "react-native";

// import { useRouter } from "expo-router";
// import { useSafeAreaInsets } from "react-native-safe-area-context";

// import { getBusinessProfile, getSubscription } from "../apis/api";
// import { getRoleFromToken, logout } from "../auth";

// import Sidebar from "../components/layout/Sidebar";
// import AnalyticsDashboard from "./AnalyticsDashboard";
// import BusinessProfileView from "./BusinessProfileView";
// import Categories from "./Categories";
// import ChefOrdersView from "./ChefOrdersView";
// import ContactView from "./ContactView";
// import DirectPOSView from "./DirectPOSView";
// import ExpensesView from "./ExpensesView";
// import MenuManagement from "./MenuManagement";
// import OrdersView from "./OrdersView";
// import PartyView from "./PartyView";
// import POSView from "./POSView";
// import RegisterUser from "./RegisterUser";
// import ReportsView from "./ReportsView";
// import SubscriptionView from "./SubscriptionView";
// import TablesView from "./TablesView";

// type UserRole = "ADMIN" | "USER" | "CHEF";

// type ViewName =
//   | "pos"
//   | "directPos"
//   | "analytics"
//   | "menu"
//   | "tables"
//   | "categories"
//   | "users"
//   | "chefOrders"
//   | "parties"
//   | "expenses"
//   | "reports"
//   | "profile"
//   | "orders"
//   | "orderHistory"
//   | "subscription"
//   | "contact";

// type SelectedRecord = Record<string, any> | null;

// type BusinessProfile = {
//   businessName?: string;
//   logoUrl?: string;
// };

// const TABLET_BREAKPOINT = 768;

// const ROLE_PERMISSIONS: Record<UserRole, ViewName[]> = {
//   ADMIN: [
//     "pos",
//     "directPos",
//     "analytics",
//     "menu",
//     "tables",
//     "categories",
//     "users",
//     "chefOrders",
//     "parties",
//     "expenses",
//     "reports",
//     "profile",
//     "orders",
//     "orderHistory",
//     "subscription",
//     "contact",
//   ],

//   USER: ["pos", "directPos", "tables", "orders", "orderHistory", "contact"],

//   CHEF: ["chefOrders", "contact"],
// };

// const VIEW_TITLES: Record<ViewName, string> = {
//   pos: "POS",
//   directPos: "Direct POS",
//   analytics: "Dashboard / Analytics",
//   menu: "Menu Management",
//   tables: "Restaurant Tables",
//   categories: "Categories",
//   users: "Register User",
//   chefOrders: "Kitchen Orders",
//   parties: "Party Management",
//   expenses: "Expense Management",
//   reports: "Reports / Profit",
//   profile: "Business Profile",
//   orders: "Orders",
//   orderHistory: "Order History",
//   subscription: "Subscription",
//   contact: "Contact Us",
// };

// function isSubscriptionExpired(subscription: any): boolean {
//   if (!subscription) return false;

//   const status = String(subscription.status || "")
//     .trim()
//     .toUpperCase();

//   const now = Date.now();

//   const parseDate = (value: any): number | null => {
//     if (!value) return null;

//     const parsed = new Date(value).getTime();

//     return Number.isNaN(parsed) ? null : parsed;
//   };

//   const trialEnd = parseDate(subscription.trialEnd);
//   const periodEnd = parseDate(subscription.currentPeriodEnd);

//   if (status === "EXPIRED" || status === "CANCELLED" || status === "PAST_DUE") {
//     return true;
//   }

//   if (status === "TRIALING") {
//     return trialEnd !== null && trialEnd <= now;
//   }

//   if (status === "ACTIVE") {
//     return periodEnd !== null && periodEnd <= now;
//   }

//   return false;
// }

// export default function Dashboard() {
//   const router = useRouter();
//   const insets = useSafeAreaInsets();
//   const { width } = useWindowDimensions();

//   const isTablet = width >= TABLET_BREAKPOINT;
//   const sidebarWidth = width >= 1000 ? 280 : 240;

//   const [role, setRole] = useState<UserRole>("USER");
//   const [roleLoading, setRoleLoading] = useState(true);

//   const [currentView, setCurrentView] = useState<ViewName>("directPos");

//   const [menuOpen, setMenuOpen] = useState(false);

//   const [selectedTable, setSelectedTable] = useState<SelectedRecord>(null);

//   const [selectedOrder, setSelectedOrder] = useState<SelectedRecord>(null);

//   const [profile, setProfile] = useState<BusinessProfile | null>(null);

//   const [showExpiredModal, setShowExpiredModal] = useState(false);

//   // --------------------------------------------------
//   // INITIALIZE USER ROLE
//   // --------------------------------------------------

//   useEffect(() => {
//     let active = true;

//     const initializeRole = async () => {
//       try {
//         const tokenRole = await getRoleFromToken();

//         if (!active) return;

//         const normalizedRole = String(tokenRole || "USER")
//           .trim()
//           .toUpperCase();

//         const validRole: UserRole =
//           normalizedRole === "ADMIN" || normalizedRole === "CHEF"
//             ? normalizedRole
//             : "USER";

//         setRole(validRole);

//         setCurrentView(validRole === "CHEF" ? "chefOrders" : "directPos");
//       } catch (error) {
//         console.error("Role initialization failed:", error);

//         if (active) {
//           router.replace("/" as any);
//         }
//       } finally {
//         if (active) {
//           setRoleLoading(false);
//         }
//       }
//     };

//     void initializeRole();

//     return () => {
//       active = false;
//     };
//   }, [router]);

//   // --------------------------------------------------
//   // ROLE PERMISSIONS
//   // --------------------------------------------------

//   const canAccessView = useCallback(
//     (view: ViewName) => {
//       return ROLE_PERMISSIONS[role]?.includes(view) ?? false;
//     },
//     [role],
//   );

//   // --------------------------------------------------
//   // CHECK ADMIN SUBSCRIPTION
//   // --------------------------------------------------

//   useEffect(() => {
//     let active = true;

//     const checkSubscription = async () => {
//       if (role !== "ADMIN") {
//         setShowExpiredModal(false);
//         return;
//       }

//       try {
//         const subscription = await getSubscription();

//         if (!active) return;

//         setShowExpiredModal(isSubscriptionExpired(subscription));
//       } catch (error) {
//         console.error("Subscription expiry check failed:", error);
//       }
//     };

//     if (!roleLoading) {
//       void checkSubscription();
//     }

//     return () => {
//       active = false;
//     };
//   }, [role, roleLoading]);

//   // --------------------------------------------------
//   // LOAD BUSINESS PROFILE
//   // --------------------------------------------------

//   useEffect(() => {
//     let active = true;

//     const loadProfile = async () => {
//       if (role !== "ADMIN") {
//         setProfile(null);
//         return;
//       }

//       try {
//         const data = await getBusinessProfile();

//         if (active) {
//           setProfile(data || null);
//         }
//       } catch (error) {
//         console.error("Business profile load error:", error);
//       }
//     };

//     if (!roleLoading) {
//       void loadProfile();
//     }

//     return () => {
//       active = false;
//     };
//   }, [role, roleLoading]);

//   // --------------------------------------------------
//   // PROTECT CURRENT VIEW
//   // --------------------------------------------------

//   useEffect(() => {
//     if (roleLoading) return;

//     if (!canAccessView(currentView)) {
//       setCurrentView(role === "CHEF" ? "chefOrders" : "directPos");
//     }
//   }, [currentView, role, roleLoading, canAccessView]);

//   // --------------------------------------------------
//   // CLOSE DRAWER ON TABLET
//   // --------------------------------------------------

//   useEffect(() => {
//     if (isTablet) {
//       setMenuOpen(false);
//     }
//   }, [isTablet]);

//   // --------------------------------------------------
//   // CHANGE VIEW
//   // --------------------------------------------------

//   const handleViewChange = useCallback(
//     (view: string) => {
//       const target = view as ViewName;

//       if (!canAccessView(target)) {
//         console.warn(`Role "${role}" cannot access "${view}".`);
//         return;
//       }

//       setCurrentView(target);
//       setMenuOpen(false);
//     },
//     [canAccessView, role],
//   );

//   // --------------------------------------------------
//   // OPEN POS FROM TABLES
//   // --------------------------------------------------

//   const handleOpenPOS = useCallback(
//     (table: SelectedRecord, order: SelectedRecord) => {
//       if (!canAccessView("pos")) return;

//       setSelectedTable(table || null);
//       setSelectedOrder(order || null);
//       setCurrentView("pos");
//       setMenuOpen(false);
//     },
//     [canAccessView],
//   );

//   // --------------------------------------------------
//   // SUBSCRIPTION PAYMENT
//   // --------------------------------------------------

//   const handlePayNow = () => {
//     setShowExpiredModal(false);
//     setCurrentView("subscription");
//     setMenuOpen(false);
//   };

//   // --------------------------------------------------
//   // LOGOUT
//   // --------------------------------------------------

//   const handleLogout = async () => {
//     try {
//       await logout();
//       router.replace("/auth/login" as any);
//     } catch (error) {
//       console.error("Logout failed:", error);
//     }
//   };

//   const pageTitle = VIEW_TITLES[currentView] || "POS";

//   // --------------------------------------------------
//   // RENDER SELECTED SCREEN
//   // --------------------------------------------------

//   const renderView = () => {
//     if (!canAccessView(currentView)) {
//       return (
//         <View style={styles.placeholder}>
//           <Text style={styles.placeholderTitle}>Access restricted</Text>

//           <Text style={styles.placeholderText}>
//             Your account does not have permission to access this section.
//           </Text>
//         </View>
//       );
//     }

//     switch (currentView) {
//       case "pos":
//         return <POSView table={selectedTable} order={selectedOrder} />;
//       case "contact":
//         return <ContactView />;

//       case "directPos":
//         return <DirectPOSView />;
//       case "analytics":
//         return <AnalyticsDashboard />;

//       case "categories":
//         return <Categories />;

//       case "menu":
//         return <MenuManagement />;

//       case "orders":
//       case "orderHistory":
//         return <OrdersView />;

//       case "chefOrders":
//         return <ChefOrdersView />;

//       case "tables":
//         return <TablesView onOpenPOS={handleOpenPOS} />;

//       case "expenses":
//         return <ExpensesView />;

//       case "reports":
//         return <ReportsView />;

//       case "parties":
//         return <PartyView />;

//       case "users":
//         return <RegisterUser />;

//       case "profile":
//         return <BusinessProfileView />;

//       case "subscription":
//         return <SubscriptionView />;

//       case "analytics":
//       case "contact":
//         return (
//           <View style={styles.placeholder}>
//             <Text style={styles.placeholderTitle}>{pageTitle}</Text>

//             <Text style={styles.placeholderText}>
//               This native screen has not been connected yet.
//             </Text>
//           </View>
//         );

//       default:
//         return role === "CHEF" ? <ChefOrdersView /> : <DirectPOSView />;
//     }
//   };

//   // --------------------------------------------------
//   // LOADING SCREEN
//   // --------------------------------------------------

//   if (roleLoading) {
//     return (
//       <View style={styles.loadingScreen}>
//         <ActivityIndicator size="large" color={COLORS.chili} />

//         <Text style={styles.loadingText}>Loading SwiftOrder...</Text>
//       </View>
//     );
//   }

//   // --------------------------------------------------
//   // MAIN DASHBOARD
//   // --------------------------------------------------

//   return (
//     <View style={styles.container}>
//       <StatusBar barStyle="dark-content" backgroundColor={COLORS.white} />

//       {/* TABLET SIDEBAR */}

//       {isTablet && (
//         <Sidebar
//           permanent
//           width={sidebarWidth}
//           currentView={currentView}
//           onViewChange={handleViewChange}
//           role={role}
//           mobileOpen={false}
//           setMobileOpen={setMenuOpen}
//           onLogout={handleLogout}
//         />
//       )}

//       {/* MAIN COLUMN */}

//       <View style={styles.column}>
//         {/* HEADER */}

//         <View
//           style={[
//             styles.header,
//             {
//               paddingTop: insets.top,
//               height: 62 + insets.top,
//               paddingLeft: isTablet ? 16 : Math.max(insets.left, 12),
//               paddingRight: Math.max(insets.right, 12),
//             },
//           ]}
//         >
//           <View style={styles.headerLeft}>
//             {!isTablet && (
//               <Pressable
//                 style={styles.menuButton}
//                 onPress={() => setMenuOpen(true)}
//                 hitSlop={6}
//               >
//                 <Text style={styles.menuIcon}>☰</Text>
//               </Pressable>
//             )}

//             {role === "ADMIN" && profile?.logoUrl ? (
//               <Image
//                 source={{ uri: profile.logoUrl }}
//                 style={styles.businessLogo}
//                 resizeMode="contain"
//               />
//             ) : null}

//             <View style={styles.headerTitles}>
//               <Text
//                 style={[
//                   styles.businessName,
//                   isTablet && styles.businessNameTablet,
//                 ]}
//                 numberOfLines={1}
//               >
//                 {profile?.businessName || "SwiftOrder"}
//               </Text>

//               <Text style={styles.pageTitle} numberOfLines={1}>
//                 {pageTitle}
//               </Text>
//             </View>
//           </View>

//           {!isTablet && (
//             <Pressable style={styles.logoutButton} onPress={handleLogout}>
//               <Text style={styles.logoutText}>Logout</Text>
//             </Pressable>
//           )}
//         </View>

//         {/* SCREEN CONTENT */}

//         <View
//           style={[
//             styles.mainContent,
//             {
//               paddingLeft: isTablet ? 16 : Math.max(insets.left, 12),
//               paddingRight: Math.max(insets.right, 12),
//               paddingBottom: Math.max(insets.bottom, 12),
//               paddingTop: isTablet ? 16 : 12,
//             },
//           ]}
//         >
//           {renderView()}
//         </View>
//       </View>

//       {/* PHONE SIDEBAR */}

//       {!isTablet && (
//         <Sidebar
//           width={Math.min(320, Math.round(width * 0.82))}
//           currentView={currentView}
//           onViewChange={handleViewChange}
//           role={role}
//           mobileOpen={menuOpen}
//           setMobileOpen={setMenuOpen}
//           onLogout={handleLogout}
//         />
//       )}

//       {/* SUBSCRIPTION EXPIRED MODAL */}

//       <Modal
//         visible={showExpiredModal && role === "ADMIN"}
//         transparent
//         animationType="fade"
//         statusBarTranslucent
//         supportedOrientations={["portrait", "landscape"]}
//         onRequestClose={() => setShowExpiredModal(false)}
//       >
//         <View style={styles.modalOverlay}>
//           <ScrollView
//             contentContainerStyle={[
//               styles.modalScroll,
//               {
//                 paddingTop: Math.max(insets.top, 20),
//                 paddingBottom: Math.max(insets.bottom, 20),
//                 paddingLeft: Math.max(insets.left, 20),
//                 paddingRight: Math.max(insets.right, 20),
//               },
//             ]}
//             showsVerticalScrollIndicator={false}
//           >
//             <View style={styles.expiredCard}>
//               <View style={styles.expiredIcon}>
//                 <Text style={styles.expiredIconText}>!</Text>
//               </View>

//               <Text style={styles.expiredTitle}>Subscription Expired</Text>

//               <Text style={styles.expiredDescription}>
//                 Your free trial or paid subscription has expired. Please renew
//                 your subscription to continue using SwiftOrder.
//               </Text>

//               <Pressable style={styles.payNowButton} onPress={handlePayNow}>
//                 <Text style={styles.payNowText}>
//                   Pay Now — Renew Subscription
//                 </Text>
//               </Pressable>

//               <Pressable
//                 style={styles.payLaterButton}
//                 onPress={() => setShowExpiredModal(false)}
//               >
//                 <Text style={styles.payLaterText}>Pay Later</Text>
//               </Pressable>
//             </View>
//           </ScrollView>
//         </View>
//       </Modal>
//     </View>
//   );
// }

// // --------------------------------------------------
// // COLORS
// // --------------------------------------------------

// const COLORS = {
//   ink: "#1c1a17",
//   paper: "#fbf9f4",
//   paperDim: "#f2ede1",
//   white: "#fffdf8",
//   chili: "#e4572e",
//   chiliDark: "#c43f1a",
//   herb: "#3f6b4f",
//   stone: "#6b6459",
//   stoneLight: "#a49c8d",
//   line: "#ddd4c2",
// };

// // --------------------------------------------------
// // STYLES
// // --------------------------------------------------

// const styles = StyleSheet.create({
//   container: {
//     flex: 1,
//     flexDirection: "row",
//     backgroundColor: COLORS.paperDim,
//   },

//   column: {
//     flex: 1,
//     minWidth: 0,
//   },

//   loadingScreen: {
//     flex: 1,
//     backgroundColor: COLORS.paper,
//     justifyContent: "center",
//     alignItems: "center",
//   },

//   loadingText: {
//     marginTop: 14,
//     color: COLORS.stone,
//     fontSize: 14,
//     fontWeight: "600",
//   },

//   header: {
//     backgroundColor: COLORS.white,
//     borderBottomWidth: 1,
//     borderBottomColor: COLORS.line,
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     elevation: 3,
//   },

//   headerLeft: {
//     flex: 1,
//     flexDirection: "row",
//     alignItems: "center",
//     gap: 10,
//     minWidth: 0,
//   },

//   menuButton: {
//     width: 44,
//     height: 44,
//     justifyContent: "center",
//     alignItems: "center",
//     borderRadius: 8,
//     backgroundColor: COLORS.paperDim,
//   },

//   menuIcon: {
//     color: COLORS.ink,
//     fontSize: 23,
//   },

//   businessLogo: {
//     width: 36,
//     height: 36,
//     borderRadius: 18,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//   },

//   headerTitles: {
//     flex: 1,
//     minWidth: 0,
//   },

//   businessName: {
//     color: COLORS.ink,
//     fontSize: 17,
//     fontWeight: "900",
//   },

//   businessNameTablet: {
//     fontSize: 20,
//   },

//   pageTitle: {
//     color: COLORS.chili,
//     fontSize: 10,
//     fontWeight: "800",
//     letterSpacing: 1,
//     marginTop: 3,
//     textTransform: "uppercase",
//   },

//   logoutButton: {
//     minHeight: 44,
//     justifyContent: "center",
//     backgroundColor: COLORS.chili,
//     paddingHorizontal: 14,
//     borderRadius: 8,
//     marginLeft: 8,
//   },

//   logoutText: {
//     color: "#fff",
//     fontSize: 12,
//     fontWeight: "800",
//   },

//   mainContent: {
//     flex: 1,
//   },

//   placeholder: {
//     flex: 1,
//     backgroundColor: COLORS.white,
//     borderRadius: 10,
//     padding: 22,
//     justifyContent: "center",
//     alignItems: "center",
//     borderWidth: 1,
//     borderColor: COLORS.line,
//   },

//   placeholderTitle: {
//     color: COLORS.ink,
//     fontSize: 23,
//     fontWeight: "900",
//     textAlign: "center",
//   },

//   placeholderText: {
//     color: COLORS.stone,
//     fontSize: 14,
//     textAlign: "center",
//     marginTop: 10,
//     lineHeight: 21,
//   },

//   modalOverlay: {
//     flex: 1,
//     backgroundColor: "rgba(18,16,14,0.68)",
//   },

//   modalScroll: {
//     flexGrow: 1,
//     justifyContent: "center",
//     alignItems: "center",
//   },

//   expiredCard: {
//     width: "100%",
//     maxWidth: 440,
//     backgroundColor: COLORS.white,
//     borderRadius: 16,
//     padding: 25,
//     alignItems: "center",
//     borderWidth: 1,
//     borderColor: "#f3c3b0",
//   },

//   expiredIcon: {
//     width: 58,
//     height: 58,
//     borderRadius: 30,
//     backgroundColor: "#fdece6",
//     justifyContent: "center",
//     alignItems: "center",
//     marginBottom: 16,
//   },

//   expiredIconText: {
//     color: COLORS.chiliDark,
//     fontSize: 30,
//     fontWeight: "900",
//   },

//   expiredTitle: {
//     color: COLORS.ink,
//     fontSize: 23,
//     fontWeight: "900",
//     textAlign: "center",
//   },

//   expiredDescription: {
//     color: COLORS.stone,
//     fontSize: 14,
//     lineHeight: 22,
//     textAlign: "center",
//     marginTop: 12,
//     marginBottom: 22,
//   },

//   payNowButton: {
//     width: "100%",
//     backgroundColor: COLORS.chili,
//     borderRadius: 8,
//     padding: 14,
//     alignItems: "center",
//   },

//   payNowText: {
//     color: "#fff",
//     fontSize: 14,
//     fontWeight: "900",
//     textAlign: "center",
//   },

//   payLaterButton: {
//     padding: 13,
//     marginTop: 8,
//   },

//   payLaterText: {
//     color: COLORS.stone,
//     fontSize: 14,
//     fontWeight: "700",
//   },
// });

// import POSView from "./POSView";
// import DirectPOSView from "./DirectPOSView";
// import Categories from "./Categories";
// import MenuManagement from "./MenuManagement";
// import OrdersView from "./OrdersView";
// import ChefOrdersView from "./ChefOrdersView";
// import TablesView from "./TablesView";
// import ExpensesView from "./ExpensesView";
// import ReportsView from "./ReportsView";
// import PartyView from "./PartyView";
// import RegisterUser from "./RegisterUser";
// import BusinessProfileView from "./BusinessProfileView";
// import SubscriptionView from "./SubscriptionView";

// import { useCallback, useEffect, useState } from "react";

// import {
//   ActivityIndicator,
//   Image,
//   Modal,
//   Pressable,
//   ScrollView,
//   StatusBar,
//   StyleSheet,
//   Text,
//   useWindowDimensions,
//   View,
// } from "react-native";

// import { useSafeAreaInsets } from "react-native-safe-area-context";

// import { useRouter } from "expo-router";

// import { getRoleFromToken, logout } from "../auth";

// import { getBusinessProfile, getSubscription } from "../apis/api";

// // Adjust this path to where your Sidebar file lives.
// import Sidebar from "../components/layout/Sidebar";

// /* ======================================================
//    TYPES
// ====================================================== */

// type UserRole = "ADMIN" | "USER" | "CHEF";

// type ViewName =
//   | "pos"
//   | "directPos"
//   | "analytics"
//   | "menu"
//   | "tables"
//   | "categories"
//   | "users"
//   | "chefOrders"
//   | "parties"
//   | "expenses"
//   | "reports"
//   | "profile"
//   | "orders"
//   | "orderHistory"
//   | "subscription"
//   | "contact";

// type SelectedRecord = Record<string, any> | null;

// type BusinessProfile = {
//   businessName?: string;
//   logoUrl?: string;
// };

// /* ======================================================
//    RESPONSIVE BREAKPOINTS
// ====================================================== */

// // >= 768dp wide  => tablet / large screen => permanent sidebar
// const TABLET_BREAKPOINT = 768;

// /* ======================================================
//    ROLE PERMISSIONS
// ====================================================== */

// const ROLE_PERMISSIONS: Record<UserRole, ViewName[]> = {
//   ADMIN: [
//     "pos",
//     "directPos",
//     "analytics",
//     "menu",
//     "tables",
//     "categories",
//     "users",
//     "chefOrders",
//     "parties",
//     "expenses",
//     "reports",
//     "profile",
//     "orders",
//     "orderHistory",
//     "subscription",
//     "contact",
//   ],

//   USER: ["pos", "directPos", "tables", "orders", "orderHistory", "contact"],

//   CHEF: ["chefOrders", "contact"],
// };

// /* ======================================================
//    VIEW TITLES
// ====================================================== */

// const VIEW_TITLES: Record<ViewName, string> = {
//   pos: "POS",
//   directPos: "Direct POS",
//   analytics: "Dashboard / Analytics",
//   menu: "Menu Management",
//   tables: "Restaurant Tables",
//   categories: "Categories",
//   users: "Register User",
//   chefOrders: "Kitchen Orders",
//   parties: "Party Management",
//   expenses: "Expense Management",
//   reports: "Reports / Profit",
//   profile: "Business Profile",
//   orders: "Orders",
//   orderHistory: "Order History",
//   subscription: "Subscription",
//   contact: "Contact Us",
// };

// /* ======================================================
//    SUBSCRIPTION EXPIRY CHECK
// ====================================================== */

// function isSubscriptionExpired(subscription: any): boolean {
//   if (!subscription) {
//     return false;
//   }

//   const status = String(subscription.status || "")
//     .trim()
//     .toUpperCase();

//   const now = Date.now();

//   const parseDate = (value: any): number | null => {
//     if (!value) return null;

//     const parsed = new Date(value).getTime();

//     return Number.isNaN(parsed) ? null : parsed;
//   };

//   const trialEnd = parseDate(subscription.trialEnd);
//   const periodEnd = parseDate(subscription.currentPeriodEnd);

//   if (status === "EXPIRED") {
//     return true;
//   }

//   if (status === "CANCELLED" || status === "PAST_DUE") {
//     return true;
//   }

//   if (status === "TRIALING") {
//     return trialEnd !== null && trialEnd <= now;
//   }

//   if (status === "ACTIVE") {
//     return periodEnd !== null && periodEnd <= now;
//   }

//   return false;
// }

// /* ======================================================
//    DASHBOARD
// ====================================================== */

// export default function Dashboard() {
//   const router = useRouter();

//   /* ======================
//      SCREEN SIZE + SAFE AREA
//      (notch / punch-hole camera / gesture bar)
//   ====================== */

//   const insets = useSafeAreaInsets();
//   const { width } = useWindowDimensions();

//   const isTablet = width >= TABLET_BREAKPOINT;
//   const sidebarWidth = width >= 1000 ? 280 : 240;

//   /* ======================
//      USER ROLE
//   ====================== */

//   const [role, setRole] = useState<UserRole>("USER");
//   const [roleLoading, setRoleLoading] = useState(true);

//   /* ======================
//      CURRENT VIEW
//   ====================== */

//   const [currentView, setCurrentView] = useState<ViewName>("directPos");

//   const [menuOpen, setMenuOpen] = useState(false);

//   /* ======================
//      SELECTED TABLE / ORDER
//   ====================== */

//   const [selectedTable, setSelectedTable] = useState<SelectedRecord>(null);

//   const [selectedOrder, setSelectedOrder] = useState<SelectedRecord>(null);

//   /* ======================
//      BUSINESS PROFILE
//   ====================== */

//   const [profile, setProfile] = useState<BusinessProfile | null>(null);

//   /* ======================
//      SUBSCRIPTION
//   ====================== */

//   const [showExpiredModal, setShowExpiredModal] = useState(false);

//   /* ======================================================
//      INITIALIZE ROLE
//   ====================================================== */

//   useEffect(() => {
//     let active = true;

//     const initializeRole = async () => {
//       try {
//         const tokenRole = await getRoleFromToken();

//         if (!active) return;

//         const normalizedRole = String(tokenRole || "USER")
//           .trim()
//           .toUpperCase();

//         const validRole: UserRole =
//           normalizedRole === "ADMIN" || normalizedRole === "CHEF"
//             ? normalizedRole
//             : "USER";

//         setRole(validRole);

//         setCurrentView(validRole === "CHEF" ? "chefOrders" : "directPos");
//       } catch (error) {
//         console.error("Role initialization failed:", error);
//         router.replace("/" as any);
//       } finally {
//         if (active) {
//           setRoleLoading(false);
//         }
//       }
//     };

//     void initializeRole();

//     return () => {
//       active = false;
//     };
//   }, [router]);

//   /* ======================================================
//      ROLE PERMISSIONS
//   ====================================================== */

//   const canAccessView = useCallback(
//     (view: ViewName) => {
//       return ROLE_PERMISSIONS[role]?.includes(view) ?? false;
//     },
//     [role],
//   );

//   /* ======================================================
//      CHECK ADMIN SUBSCRIPTION
//   ====================================================== */

//   useEffect(() => {
//     let active = true;

//     const checkSubscription = async () => {
//       if (role !== "ADMIN") {
//         setShowExpiredModal(false);
//         return;
//       }

//       try {
//         const subscription = await getSubscription();

//         if (!active) return;

//         setShowExpiredModal(isSubscriptionExpired(subscription));
//       } catch (error) {
//         console.error("Subscription expiry check failed:", error);
//       }
//     };

//     if (!roleLoading) {
//       void checkSubscription();
//     }

//     return () => {
//       active = false;
//     };
//   }, [role, roleLoading]);

//   /* ======================================================
//      LOAD BUSINESS PROFILE
//   ====================================================== */

//   useEffect(() => {
//     let active = true;

//     const loadProfile = async () => {
//       if (role !== "ADMIN") {
//         setProfile(null);
//         return;
//       }

//       try {
//         const data = await getBusinessProfile();

//         if (active) {
//           setProfile(data || null);
//         }
//       } catch (error) {
//         console.error("Business profile load error:", error);
//       }
//     };

//     if (!roleLoading) {
//       void loadProfile();
//     }

//     return () => {
//       active = false;
//     };
//   }, [role, roleLoading]);

//   /* ======================================================
//      PROTECT CURRENT VIEW
//   ====================================================== */

//   useEffect(() => {
//     if (roleLoading) return;

//     if (!canAccessView(currentView)) {
//       setCurrentView(role === "CHEF" ? "chefOrders" : "directPos");
//     }
//   }, [currentView, role, roleLoading, canAccessView]);

//   /* ======================================================
//      CLOSE DRAWER WHEN SWITCHING TO TABLET LAYOUT
//   ====================================================== */

//   useEffect(() => {
//     if (isTablet) setMenuOpen(false);
//   }, [isTablet]);

//   /* ======================================================
//      CHANGE VIEW (used by Sidebar)
//   ====================================================== */

//   const handleViewChange = useCallback(
//     (view: string) => {
//       const target = view as ViewName;

//       if (!canAccessView(target)) {
//         console.warn(`Role "${role}" cannot access "${view}".`);
//         return;
//       }

//       setCurrentView(target);
//       setMenuOpen(false);
//     },
//     [canAccessView, role],
//   );

//   /* ======================================================
//      OPEN POS FROM TABLES
//   ====================================================== */

//   const handleOpenPOS = useCallback(
//     (table: SelectedRecord, order: SelectedRecord) => {
//       if (!canAccessView("pos")) return;

//       setSelectedTable(table || null);
//       setSelectedOrder(order || null);

//       setCurrentView("pos");
//       setMenuOpen(false);
//     },
//     [canAccessView],
//   );

//   /* ======================================================
//      PAY NOW
//   ====================================================== */

//   const handlePayNow = () => {
//     setShowExpiredModal(false);
//     setCurrentView("subscription");
//     setMenuOpen(false);
//   };

//   /* ======================================================
//      LOGOUT
//   ====================================================== */

//   // const handleLogout = async () => {
//   //   try {
//   //     await logout();
//   //     router.replace("/" as any);
//   //   } catch (error) {
//   //     console.error("Logout failed:", error);
//   //   }
//   // };

//   const handleLogout = async () => {
//     try {
//       // Remove the saved authentication token
//       await logout();

//       // Return directly to the Login screen
//       router.replace("/auth/login" as any);
//     } catch (error) {
//       console.error("Logout failed:", error);
//     }
//   };

//   /* ======================================================
//      PAGE TITLE
//   ====================================================== */

//   const pageTitle = VIEW_TITLES[currentView] || "POS";

//   /* ======================================================
//      RENDER FEATURE SCREEN
//   ====================================================== */

// const renderView = () => {
//   if (!canAccessView(currentView)) {
//     return (
//       <View style={styles.placeholder}>
//         <Text style={styles.placeholderTitle}>Access restricted</Text>
//         <Text style={styles.placeholderText}>
//           Your account does not have permission to access this section.
//         </Text>
//       </View>
//     );
//   }

//   switch (currentView) {
//     case "pos":
//       return (
//         <POSView
//           table={selectedTable}
//           order={selectedOrder}
//         />
//       );

//     case "directPos":
//       return <DirectPOSView />;

//     case "categories":
//       return <Categories />;

//     case "menu":
//       return <MenuManagement />;

//     case "orders":
//       return <OrdersView />;

//     case "chefOrders":
//       return <ChefOrdersView />;

//     case "tables":
//       return <TablesView onOpenPOS={handleOpenPOS} />;

//     case "expenses":
//       return <ExpensesView />;

//     case "reports":
//       return <ReportsView />;

//     case "parties":
//       return <PartyView />;

//     case "users":
//       return <RegisterUser />;

//     case "profile":
//       return <BusinessProfileView />;

//     case "subscription":
//       return <SubscriptionView />;

//     case "analytics":
//     case "orderHistory":
//     case "contact":
//       return (
//         <View style={styles.placeholder}>
//           <Text style={styles.placeholderTitle}>{pageTitle}</Text>
//           <Text style={styles.placeholderText}>
//             This screen has not yet been connected to its native component.
//           </Text>
//         </View>
//       );

//     default:
//       return role === "CHEF" ? (
//         <ChefOrdersView />
//       ) : (
//         <DirectPOSView />
//       );
//   }
// };

//     /*
//       Feature components will be connected here as we
//       convert each original React.js component.

//       Do not replace these placeholders with dummy
//       business data.
//     */

//     return (
//       <View style={styles.placeholder}>
//         <Text style={styles.placeholderTitle}>{pageTitle}</Text>

//         <Text style={styles.placeholderText}>
//           {pageTitle} native component will be connected here during the
//           component migration.
//         </Text>
//       </View>
//     );
//   };

//   /* ======================================================
//      LOADING
//   ====================================================== */

//   if (roleLoading) {
//     return (
//       <View style={styles.loadingScreen}>
//         <ActivityIndicator size="large" color={COLORS.chili} />

//         <Text style={styles.loadingText}>Loading SwiftOrder...</Text>
//       </View>
//     );
//   }

//   /* ======================================================
//      MAIN RENDER
//   ====================================================== */

//   return (
//     <View style={styles.container}>
//       <StatusBar barStyle="dark-content" backgroundColor={COLORS.white} />

//       {/* ==========================================
//           TABLET: PERMANENT SIDEBAR
//       ========================================== */}

//       {isTablet && (
//         <Sidebar
//           permanent
//           width={sidebarWidth}
//           currentView={currentView}
//           onViewChange={handleViewChange}
//           role={role}
//           mobileOpen={false}
//           setMobileOpen={setMenuOpen}
//           onLogout={handleLogout}
//         />
//       )}

//       {/* ==========================================
//           RIGHT SIDE: HEADER + CONTENT
//       ========================================== */}

//       <View style={styles.column}>
//         {/* HEADER — padded below the status bar / camera cutout */}
//         <View
//           style={[
//             styles.header,
//             {
//               paddingTop: insets.top,
//               height: 62 + insets.top,
//               paddingLeft: isTablet ? 16 : Math.max(insets.left, 12),
//               paddingRight: Math.max(insets.right, 12),
//             },
//           ]}
//         >
//           <View style={styles.headerLeft}>
//             {!isTablet && (
//               <Pressable
//                 style={styles.menuButton}
//                 onPress={() => setMenuOpen(true)}
//                 hitSlop={6}
//               >
//                 <Text style={styles.menuIcon}>☰</Text>
//               </Pressable>
//             )}

//             {role === "ADMIN" && profile?.logoUrl ? (
//               <Image
//                 source={{ uri: profile.logoUrl }}
//                 style={styles.businessLogo}
//                 resizeMode="contain"
//               />
//             ) : null}

//             <View style={styles.headerTitles}>
//               <Text
//                 style={[
//                   styles.businessName,
//                   isTablet && styles.businessNameTablet,
//                 ]}
//                 numberOfLines={1}
//               >
//                 {profile?.businessName || "SwiftOrder"}
//               </Text>

//               <Text style={styles.pageTitle} numberOfLines={1}>
//                 {pageTitle}
//               </Text>
//             </View>
//           </View>

//           {/* On tablets, logout lives in the sidebar */}
//           {!isTablet && (
//             <Pressable style={styles.logoutButton} onPress={handleLogout}>
//               <Text style={styles.logoutText}>Logout</Text>
//             </Pressable>
//           )}
//         </View>

//         {/* MAIN CONTENT — keeps clear of landscape notch + gesture bar */}
//         <View
//           style={[
//             styles.mainContent,
//             {
//               paddingLeft: isTablet ? 16 : Math.max(insets.left, 12),
//               paddingRight: Math.max(insets.right, 12),
//               paddingBottom: Math.max(insets.bottom, 12),
//               paddingTop: isTablet ? 16 : 12,
//             },
//           ]}
//         >
//           {renderView()}
//         </View>
//       </View>

//       {/* ==========================================
//           PHONE: SLIDE-IN DRAWER
//       ========================================== */}

//       {!isTablet && (
//         <Sidebar
//           width={Math.min(320, Math.round(width * 0.82))}
//           currentView={currentView}
//           onViewChange={handleViewChange}
//           role={role}
//           mobileOpen={menuOpen}
//           setMobileOpen={setMenuOpen}
//           onLogout={handleLogout}
//         />
//       )}

//       {/* ==========================================
//           SUBSCRIPTION EXPIRED MODAL
//           ADMIN ONLY
//       ========================================== */}

//       <Modal
//         visible={showExpiredModal && role === "ADMIN"}
//         transparent
//         animationType="fade"
//         statusBarTranslucent
//         supportedOrientations={["portrait", "landscape"]}
//         onRequestClose={() => setShowExpiredModal(false)}
//       >
//         <View style={styles.modalOverlay}>
//           <ScrollView
//             contentContainerStyle={[
//               styles.modalScroll,
//               {
//                 paddingTop: Math.max(insets.top, 20),
//                 paddingBottom: Math.max(insets.bottom, 20),
//                 paddingLeft: Math.max(insets.left, 20),
//                 paddingRight: Math.max(insets.right, 20),
//               },
//             ]}
//             showsVerticalScrollIndicator={false}
//           >
//             <View style={styles.expiredCard}>
//               <View style={styles.expiredIcon}>
//                 <Text style={styles.expiredIconText}>!</Text>
//               </View>

//               <Text style={styles.expiredTitle}>Subscription Expired</Text>

//               <Text style={styles.expiredDescription}>
//                 Your free trial or paid subscription has expired. Please renew
//                 your subscription to continue using SwiftOrder.
//               </Text>

//               <Pressable style={styles.payNowButton} onPress={handlePayNow}>
//                 <Text style={styles.payNowText}>
//                   Pay Now — Renew Subscription
//                 </Text>
//               </Pressable>

//               <Pressable
//                 style={styles.payLaterButton}
//                 onPress={() => setShowExpiredModal(false)}
//               >
//                 <Text style={styles.payLaterText}>Pay Later</Text>
//               </Pressable>
//             </View>
//           </ScrollView>
//         </View>
//       </Modal>
//     </View>
//   );
// }

// /* ======================================================
//    COLORS
// ====================================================== */

// const COLORS = {
//   ink: "#1c1a17",
//   paper: "#fbf9f4",
//   paperDim: "#f2ede1",
//   white: "#fffdf8",
//   chili: "#e4572e",
//   chiliDark: "#c43f1a",
//   herb: "#3f6b4f",
//   stone: "#6b6459",
//   stoneLight: "#a49c8d",
//   line: "#ddd4c2",
// };

// /* ======================================================
//    STYLES
// ====================================================== */

// const styles = StyleSheet.create({
//   container: {
//     flex: 1,
//     flexDirection: "row",
//     backgroundColor: COLORS.paperDim,
//   },

//   column: {
//     flex: 1,
//     minWidth: 0,
//   },

//   loadingScreen: {
//     flex: 1,
//     backgroundColor: COLORS.paper,
//     justifyContent: "center",
//     alignItems: "center",
//   },

//   loadingText: {
//     marginTop: 14,
//     color: COLORS.stone,
//     fontSize: 14,
//     fontWeight: "600",
//   },

//   header: {
//     backgroundColor: COLORS.white,
//     borderBottomWidth: 1,
//     borderBottomColor: COLORS.line,
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     elevation: 3,
//   },

//   headerLeft: {
//     flex: 1,
//     flexDirection: "row",
//     alignItems: "center",
//     gap: 10,
//     minWidth: 0,
//   },

//   menuButton: {
//     width: 44,
//     height: 44,
//     justifyContent: "center",
//     alignItems: "center",
//     borderRadius: 8,
//     backgroundColor: COLORS.paperDim,
//   },

//   menuIcon: {
//     color: COLORS.ink,
//     fontSize: 23,
//   },

//   businessLogo: {
//     width: 36,
//     height: 36,
//     borderRadius: 18,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//   },

//   headerTitles: {
//     flex: 1,
//     minWidth: 0,
//   },

//   businessName: {
//     color: COLORS.ink,
//     fontSize: 17,
//     fontWeight: "900",
//   },

//   businessNameTablet: {
//     fontSize: 20,
//   },

//   pageTitle: {
//     color: COLORS.chili,
//     fontSize: 10,
//     fontWeight: "800",
//     letterSpacing: 1,
//     marginTop: 3,
//     textTransform: "uppercase",
//   },

//   logoutButton: {
//     minHeight: 44,
//     justifyContent: "center",
//     backgroundColor: COLORS.chili,
//     paddingHorizontal: 14,
//     borderRadius: 8,
//     marginLeft: 8,
//   },

//   logoutText: {
//     color: "#fff",
//     fontSize: 12,
//     fontWeight: "800",
//   },

//   mainContent: {
//     flex: 1,
//   },

//   placeholder: {
//     flex: 1,
//     backgroundColor: COLORS.white,
//     borderRadius: 10,
//     padding: 22,
//     justifyContent: "center",
//     alignItems: "center",
//     borderWidth: 1,
//     borderColor: COLORS.line,
//   },

//   placeholderTitle: {
//     color: COLORS.ink,
//     fontSize: 23,
//     fontWeight: "900",
//     textAlign: "center",
//   },

//   placeholderText: {
//     color: COLORS.stone,
//     fontSize: 14,
//     textAlign: "center",
//     marginTop: 10,
//     lineHeight: 21,
//   },

//   modalOverlay: {
//     flex: 1,
//     backgroundColor: "rgba(18,16,14,0.68)",
//   },

//   modalScroll: {
//     flexGrow: 1,
//     justifyContent: "center",
//     alignItems: "center",
//   },

//   expiredCard: {
//     width: "100%",
//     maxWidth: 440,
//     backgroundColor: COLORS.white,
//     borderRadius: 16,
//     padding: 25,
//     alignItems: "center",
//     borderWidth: 1,
//     borderColor: "#f3c3b0",
//   },

//   expiredIcon: {
//     width: 58,
//     height: 58,
//     borderRadius: 30,
//     backgroundColor: "#fdece6",
//     justifyContent: "center",
//     alignItems: "center",
//     marginBottom: 16,
//   },

//   expiredIconText: {
//     color: COLORS.chiliDark,
//     fontSize: 30,
//     fontWeight: "900",
//   },

//   expiredTitle: {
//     color: COLORS.ink,
//     fontSize: 23,
//     fontWeight: "900",
//     textAlign: "center",
//   },

//   expiredDescription: {
//     color: COLORS.stone,
//     fontSize: 14,
//     lineHeight: 22,
//     textAlign: "center",
//     marginTop: 12,
//     marginBottom: 22,
//   },

//   payNowButton: {
//     width: "100%",
//     backgroundColor: COLORS.chili,
//     borderRadius: 8,
//     padding: 14,
//     alignItems: "center",
//   },

//   payNowText: {
//     color: "#fff",
//     fontSize: 14,
//     fontWeight: "900",
//     textAlign: "center",
//   },

//   payLaterButton: {
//     padding: 13,
//     marginTop: 8,
//   },

//   payLaterText: {
//     color: COLORS.stone,
//     fontSize: 14,
//     fontWeight: "700",
//   },
// });

// import { useCallback, useEffect, useMemo, useState } from "react";

// import {
//     ActivityIndicator,
//     Image,
//     Modal,
//     Pressable,
//     ScrollView,
//     StyleSheet,
//     Text,
//     View,
// } from "react-native";

// import { useRouter } from "expo-router";

// import { getRoleFromToken, logout } from "../auth";

// import { getBusinessProfile, getSubscription } from "../apis/api";

// /* ======================================================
//    TYPES
// ====================================================== */

// type UserRole = "ADMIN" | "USER" | "CHEF";

// type ViewName =
//   | "pos"
//   | "directPos"
//   | "analytics"
//   | "menu"
//   | "tables"
//   | "categories"
//   | "users"
//   | "chefOrders"
//   | "parties"
//   | "expenses"
//   | "reports"
//   | "profile"
//   | "orders"
//   | "orderHistory"
//   | "subscription"
//   | "contact";

// type SelectedRecord = Record<string, any> | null;

// type BusinessProfile = {
//   businessName?: string;
//   logoUrl?: string;
// };

// type DashboardScreenProps = {
//   table?: SelectedRecord;
//   order?: SelectedRecord;
//   onOpenPOS?: (table: SelectedRecord, order: SelectedRecord) => void;
// };

// /* ======================================================
//    ROLE PERMISSIONS
// ====================================================== */

// const ROLE_PERMISSIONS: Record<UserRole, ViewName[]> = {
//   ADMIN: [
//     "pos",
//     "directPos",
//     "analytics",
//     "menu",
//     "tables",
//     "categories",
//     "users",
//     "chefOrders",
//     "parties",
//     "expenses",
//     "reports",
//     "profile",
//     "orders",
//     "orderHistory",
//     "subscription",
//     "contact",
//   ],

//   USER: ["pos", "directPos", "tables", "orders", "orderHistory", "contact"],

//   CHEF: ["chefOrders", "contact"],
// };

// /* ======================================================
//    VIEW TITLES
// ====================================================== */

// const VIEW_TITLES: Record<ViewName, string> = {
//   pos: "POS",
//   directPos: "Direct POS",
//   analytics: "Dashboard / Analytics",
//   menu: "Menu Management",
//   tables: "Restaurant Tables",
//   categories: "Categories",
//   users: "Register User",
//   chefOrders: "Kitchen Orders",
//   parties: "Party Management",
//   expenses: "Expense Management",
//   reports: "Reports / Profit",
//   profile: "Business Profile",
//   orders: "Orders",
//   orderHistory: "Order History",
//   subscription: "Subscription",
//   contact: "Contact Us",
// };

// /* ======================================================
//    MENU CONFIGURATION
// ====================================================== */

// const MENU_ITEMS: {
//   view: ViewName;
//   label: string;
//   icon: string;
// }[] = [
//   { view: "directPos", label: "Direct POS", icon: "🧾" },
//   { view: "pos", label: "POS", icon: "🛒" },
//   { view: "analytics", label: "Analytics", icon: "📊" },
//   { view: "menu", label: "Menu Management", icon: "🍽️" },
//   { view: "categories", label: "Categories", icon: "📂" },
//   { view: "tables", label: "Tables", icon: "🪑" },
//   { view: "orders", label: "Orders", icon: "📋" },
//   { view: "orderHistory", label: "Order History", icon: "🕘" },
//   { view: "chefOrders", label: "Kitchen Orders", icon: "👨‍🍳" },
//   { view: "users", label: "Register User", icon: "👥" },
//   { view: "parties", label: "Parties", icon: "🎉" },
//   { view: "expenses", label: "Expenses", icon: "💰" },
//   { view: "reports", label: "Reports", icon: "📈" },
//   { view: "profile", label: "Business Profile", icon: "🏢" },
//   { view: "subscription", label: "Subscription", icon: "💳" },
//   { view: "contact", label: "Contact Us", icon: "☎️" },
// ];

// /* ======================================================
//    SUBSCRIPTION EXPIRY CHECK
// ====================================================== */

// function isSubscriptionExpired(subscription: any): boolean {
//   if (!subscription) {
//     return false;
//   }

//   const status = String(subscription.status || "")
//     .trim()
//     .toUpperCase();

//   const now = Date.now();

//   const parseDate = (value: any): number | null => {
//     if (!value) return null;

//     const parsed = new Date(value).getTime();

//     return Number.isNaN(parsed) ? null : parsed;
//   };

//   const trialEnd = parseDate(subscription.trialEnd);
//   const periodEnd = parseDate(subscription.currentPeriodEnd);

//   if (status === "EXPIRED") {
//     return true;
//   }

//   if (status === "CANCELLED" || status === "PAST_DUE") {
//     return true;
//   }

//   if (status === "TRIALING") {
//     return trialEnd !== null && trialEnd <= now;
//   }

//   if (status === "ACTIVE") {
//     return periodEnd !== null && periodEnd <= now;
//   }

//   return false;
// }

// /* ======================================================
//    DASHBOARD
// ====================================================== */

// export default function Dashboard() {
//   const router = useRouter();

//   /* ======================
//      USER ROLE
//   ====================== */

//   const [role, setRole] = useState<UserRole>("USER");
//   const [roleLoading, setRoleLoading] = useState(true);

//   /* ======================
//      CURRENT VIEW
//   ====================== */

//   const [currentView, setCurrentView] = useState<ViewName>("directPos");

//   const [menuOpen, setMenuOpen] = useState(false);

//   /* ======================
//      SELECTED TABLE / ORDER
//   ====================== */

//   const [selectedTable, setSelectedTable] = useState<SelectedRecord>(null);

//   const [selectedOrder, setSelectedOrder] = useState<SelectedRecord>(null);

//   /* ======================
//      BUSINESS PROFILE
//   ====================== */

//   const [profile, setProfile] = useState<BusinessProfile | null>(null);

//   /* ======================
//      SUBSCRIPTION
//   ====================== */

//   const [showExpiredModal, setShowExpiredModal] = useState(false);

//   /* ======================================================
//      INITIALIZE ROLE
//   ====================================================== */

//   useEffect(() => {
//     let active = true;

//     const initializeRole = async () => {
//       try {
//         const tokenRole = await getRoleFromToken();

//         if (!active) return;

//         const normalizedRole = String(tokenRole || "USER")
//           .trim()
//           .toUpperCase();

//         const validRole: UserRole =
//           normalizedRole === "ADMIN" || normalizedRole === "CHEF"
//             ? normalizedRole
//             : "USER";

//         setRole(validRole);

//         setCurrentView(validRole === "CHEF" ? "chefOrders" : "directPos");
//       } catch (error) {
//         console.error("Role initialization failed:", error);
//         router.replace("/" as any);
//       } finally {
//         if (active) {
//           setRoleLoading(false);
//         }
//       }
//     };

//     void initializeRole();

//     return () => {
//       active = false;
//     };
//   }, [router]);

//   /* ======================================================
//      ROLE PERMISSIONS
//   ====================================================== */

//   const canAccessView = useCallback(
//     (view: ViewName) => {
//       return ROLE_PERMISSIONS[role]?.includes(view) ?? false;
//     },
//     [role],
//   );

//   const allowedMenuItems = useMemo(
//     () => MENU_ITEMS.filter((item) => canAccessView(item.view)),
//     [canAccessView],
//   );

//   /* ======================================================
//      CHECK ADMIN SUBSCRIPTION
//   ====================================================== */

//   useEffect(() => {
//     let active = true;

//     const checkSubscription = async () => {
//       if (role !== "ADMIN") {
//         setShowExpiredModal(false);
//         return;
//       }

//       try {
//         const subscription = await getSubscription();

//         if (!active) return;

//         setShowExpiredModal(isSubscriptionExpired(subscription));
//       } catch (error) {
//         console.error("Subscription expiry check failed:", error);
//       }
//     };

//     if (!roleLoading) {
//       void checkSubscription();
//     }

//     return () => {
//       active = false;
//     };
//   }, [role, roleLoading]);

//   /* ======================================================
//      LOAD BUSINESS PROFILE
//   ====================================================== */

//   useEffect(() => {
//     let active = true;

//     const loadProfile = async () => {
//       if (role !== "ADMIN") {
//         setProfile(null);
//         return;
//       }

//       try {
//         const data = await getBusinessProfile();

//         if (active) {
//           setProfile(data || null);
//         }
//       } catch (error) {
//         console.error("Business profile load error:", error);
//       }
//     };

//     if (!roleLoading) {
//       void loadProfile();
//     }

//     return () => {
//       active = false;
//     };
//   }, [role, roleLoading]);

//   /* ======================================================
//      PROTECT CURRENT VIEW
//   ====================================================== */

//   useEffect(() => {
//     if (roleLoading) return;

//     if (!canAccessView(currentView)) {
//       setCurrentView(role === "CHEF" ? "chefOrders" : "directPos");
//     }
//   }, [currentView, role, roleLoading, canAccessView]);

//   /* ======================================================
//      CHANGE VIEW
//   ====================================================== */

//   const handleViewChange = useCallback(
//     (view: ViewName) => {
//       if (!canAccessView(view)) {
//         console.warn(`Role "${role}" cannot access "${view}".`);
//         return;
//       }

//       setCurrentView(view);
//       setMenuOpen(false);
//     },
//     [canAccessView, role],
//   );

//   /* ======================================================
//      OPEN POS FROM TABLES
//   ====================================================== */

//   const handleOpenPOS = useCallback(
//     (table: SelectedRecord, order: SelectedRecord) => {
//       if (!canAccessView("pos")) return;

//       setSelectedTable(table || null);
//       setSelectedOrder(order || null);

//       setCurrentView("pos");
//       setMenuOpen(false);
//     },
//     [canAccessView],
//   );

//   /* ======================================================
//      PAY NOW
//   ====================================================== */

//   const handlePayNow = () => {
//     setShowExpiredModal(false);
//     setCurrentView("subscription");
//     setMenuOpen(false);
//   };

//   /* ======================================================
//      LOGOUT
//   ====================================================== */

//   const handleLogout = async () => {
//     try {
//       await logout();
//       router.replace("/" as any);
//     } catch (error) {
//       console.error("Logout failed:", error);
//     }
//   };

//   /* ======================================================
//      PAGE TITLE
//   ====================================================== */

//   const pageTitle = VIEW_TITLES[currentView] || "POS";

//   /* ======================================================
//      RENDER FEATURE SCREEN
//   ====================================================== */

//   const renderView = () => {
//     if (!canAccessView(currentView)) {
//       return (
//         <View style={styles.placeholder}>
//           <Text style={styles.placeholderTitle}>Access restricted</Text>

//           <Text style={styles.placeholderText}>
//             Your account does not have permission to access this section.
//           </Text>
//         </View>
//       );
//     }

//     /*
//       Feature components will be connected here as we
//       convert each original React.js component.

//       Do not replace these placeholders with dummy
//       business data.
//     */

//     return (
//       <View style={styles.placeholder}>
//         <Text style={styles.placeholderTitle}>{pageTitle}</Text>

//         <Text style={styles.placeholderText}>
//           {pageTitle} native component will be connected here during the
//           component migration.
//         </Text>
//       </View>
//     );
//   };

//   /* ======================================================
//      LOADING
//   ====================================================== */

//   if (roleLoading) {
//     return (
//       <View style={styles.loadingScreen}>
//         <ActivityIndicator size="large" color={COLORS.chili} />

//         <Text style={styles.loadingText}>Loading SwiftOrder...</Text>
//       </View>
//     );
//   }

//   /* ======================================================
//      MAIN RENDER
//   ====================================================== */

//   return (
//     <View style={styles.container}>
//       {/* ==========================================
//           HEADER
//       ========================================== */}

//       <View style={styles.header}>
//         <View style={styles.headerLeft}>
//           <Pressable
//             style={styles.menuButton}
//             onPress={() => setMenuOpen(true)}
//           >
//             <Text style={styles.menuIcon}>☰</Text>
//           </Pressable>

//           {role === "ADMIN" && profile?.logoUrl ? (
//             <Image
//               source={{ uri: profile.logoUrl }}
//               style={styles.businessLogo}
//               resizeMode="contain"
//             />
//           ) : null}

//           <View style={styles.headerTitles}>
//             <Text style={styles.businessName} numberOfLines={1}>
//               {profile?.businessName || "SwiftOrder"}
//             </Text>

//             <Text style={styles.pageTitle} numberOfLines={1}>
//               {pageTitle}
//             </Text>
//           </View>
//         </View>

//         <Pressable style={styles.logoutButton} onPress={handleLogout}>
//           <Text style={styles.logoutText}>Logout</Text>
//         </Pressable>
//       </View>

//       {/* ==========================================
//           MAIN CONTENT
//       ========================================== */}

//       <View style={styles.mainContent}>{renderView()}</View>

//       {/* ==========================================
//           NAVIGATION DRAWER
//       ========================================== */}

//       <Modal
//         visible={menuOpen}
//         animationType="slide"
//         transparent
//         onRequestClose={() => setMenuOpen(false)}
//       >
//         <View style={styles.drawerOverlay}>
//           <Pressable
//             style={styles.drawerBackdrop}
//             onPress={() => setMenuOpen(false)}
//           />

//           <View style={styles.drawer}>
//             <View style={styles.drawerHeader}>
//               <Text style={styles.drawerBrand}>SwiftOrder</Text>

//               <Text style={styles.drawerRole}>{role} ACCOUNT</Text>

//               <Pressable
//                 onPress={() => setMenuOpen(false)}
//                 style={styles.closeButton}
//               >
//                 <Text style={styles.closeButtonText}>✕</Text>
//               </Pressable>
//             </View>

//             <ScrollView showsVerticalScrollIndicator={false}>
//               {allowedMenuItems.map((item) => {
//                 const selected = currentView === item.view;

//                 return (
//                   <Pressable
//                     key={item.view}
//                     onPress={() => handleViewChange(item.view)}
//                     style={[
//                       styles.menuItem,
//                       selected && styles.menuItemSelected,
//                     ]}
//                   >
//                     <Text style={styles.menuItemIcon}>{item.icon}</Text>

//                     <Text
//                       style={[
//                         styles.menuItemText,
//                         selected && styles.menuItemTextSelected,
//                       ]}
//                     >
//                       {item.label}
//                     </Text>
//                   </Pressable>
//                 );
//               })}
//             </ScrollView>

//             <Pressable style={styles.drawerLogout} onPress={handleLogout}>
//               <Text style={styles.drawerLogoutText}>Logout</Text>
//             </Pressable>
//           </View>
//         </View>
//       </Modal>

//       {/* ==========================================
//           SUBSCRIPTION EXPIRED MODAL
//           ADMIN ONLY
//       ========================================== */}

//       <Modal
//         visible={showExpiredModal && role === "ADMIN"}
//         transparent
//         animationType="fade"
//         onRequestClose={() => setShowExpiredModal(false)}
//       >
//         <View style={styles.modalOverlay}>
//           <View style={styles.expiredCard}>
//             <View style={styles.expiredIcon}>
//               <Text style={styles.expiredIconText}>!</Text>
//             </View>

//             <Text style={styles.expiredTitle}>Subscription Expired</Text>

//             <Text style={styles.expiredDescription}>
//               Your free trial or paid subscription has expired. Please renew
//               your subscription to continue using SwiftOrder.
//             </Text>

//             <Pressable style={styles.payNowButton} onPress={handlePayNow}>
//               <Text style={styles.payNowText}>
//                 Pay Now — Renew Subscription
//               </Text>
//             </Pressable>

//             <Pressable
//               style={styles.payLaterButton}
//               onPress={() => setShowExpiredModal(false)}
//             >
//               <Text style={styles.payLaterText}>Pay Later</Text>
//             </Pressable>
//           </View>
//         </View>
//       </Modal>
//     </View>
//   );
// }

// /* ======================================================
//    COLORS
// ====================================================== */

// const COLORS = {
//   ink: "#1c1a17",
//   paper: "#fbf9f4",
//   paperDim: "#f2ede1",
//   white: "#fffdf8",
//   chili: "#e4572e",
//   chiliDark: "#c43f1a",
//   herb: "#3f6b4f",
//   stone: "#6b6459",
//   stoneLight: "#a49c8d",
//   line: "#ddd4c2",
// };

// /* ======================================================
//    STYLES
// ====================================================== */

// const styles = StyleSheet.create({
//   container: {
//     flex: 1,
//     backgroundColor: COLORS.paperDim,
//   },

//   loadingScreen: {
//     flex: 1,
//     backgroundColor: COLORS.paper,
//     justifyContent: "center",
//     alignItems: "center",
//   },

//   loadingText: {
//     marginTop: 14,
//     color: COLORS.stone,
//     fontSize: 14,
//     fontWeight: "600",
//   },

//   header: {
//     height: 70,
//     backgroundColor: COLORS.white,
//     borderBottomWidth: 1,
//     borderBottomColor: COLORS.line,
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     paddingHorizontal: 12,
//     elevation: 3,
//   },

//   headerLeft: {
//     flex: 1,
//     flexDirection: "row",
//     alignItems: "center",
//     gap: 9,
//     minWidth: 0,
//   },

//   menuButton: {
//     width: 40,
//     height: 40,
//     justifyContent: "center",
//     alignItems: "center",
//     borderRadius: 7,
//     backgroundColor: COLORS.paperDim,
//   },

//   menuIcon: {
//     color: COLORS.ink,
//     fontSize: 23,
//   },

//   businessLogo: {
//     width: 35,
//     height: 35,
//     borderRadius: 18,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//   },

//   headerTitles: {
//     flex: 1,
//     minWidth: 0,
//   },

//   businessName: {
//     color: COLORS.ink,
//     fontSize: 17,
//     fontWeight: "900",
//   },

//   pageTitle: {
//     color: COLORS.chili,
//     fontSize: 10,
//     fontWeight: "800",
//     letterSpacing: 1,
//     marginTop: 3,
//     textTransform: "uppercase",
//   },

//   logoutButton: {
//     backgroundColor: COLORS.chili,
//     paddingHorizontal: 13,
//     paddingVertical: 10,
//     borderRadius: 7,
//     marginLeft: 8,
//   },

//   logoutText: {
//     color: "#fff",
//     fontSize: 12,
//     fontWeight: "800",
//   },

//   mainContent: {
//     flex: 1,
//     padding: 12,
//   },

//   placeholder: {
//     flex: 1,
//     backgroundColor: COLORS.white,
//     borderRadius: 10,
//     padding: 22,
//     justifyContent: "center",
//     alignItems: "center",
//     borderWidth: 1,
//     borderColor: COLORS.line,
//   },

//   placeholderTitle: {
//     color: COLORS.ink,
//     fontSize: 23,
//     fontWeight: "900",
//     textAlign: "center",
//   },

//   placeholderText: {
//     color: COLORS.stone,
//     fontSize: 14,
//     textAlign: "center",
//     marginTop: 10,
//     lineHeight: 21,
//   },

//   drawerOverlay: {
//     flex: 1,
//     flexDirection: "row",
//     backgroundColor: "rgba(0,0,0,0.5)",
//   },

//   drawerBackdrop: {
//     flex: 1,
//   },

//   drawer: {
//     width: "82%",
//     maxWidth: 340,
//     height: "100%",
//     backgroundColor: COLORS.white,
//     paddingTop: 48,
//     paddingHorizontal: 16,
//     paddingBottom: 20,
//   },

//   drawerHeader: {
//     borderBottomWidth: 1,
//     borderBottomColor: COLORS.line,
//     paddingBottom: 20,
//     marginBottom: 15,
//   },

//   drawerBrand: {
//     color: COLORS.ink,
//     fontSize: 26,
//     fontWeight: "900",
//   },

//   drawerRole: {
//     color: COLORS.chili,
//     fontSize: 11,
//     fontWeight: "800",
//     letterSpacing: 1,
//     marginTop: 5,
//   },

//   closeButton: {
//     position: "absolute",
//     right: 0,
//     top: 0,
//     padding: 8,
//   },

//   closeButtonText: {
//     color: COLORS.stone,
//     fontSize: 19,
//     fontWeight: "800",
//   },

//   menuItem: {
//     flexDirection: "row",
//     alignItems: "center",
//     paddingVertical: 14,
//     paddingHorizontal: 12,
//     borderRadius: 8,
//     marginBottom: 5,
//   },

//   menuItemSelected: {
//     backgroundColor: "#fdece6",
//   },

//   menuItemIcon: {
//     fontSize: 18,
//     width: 34,
//   },

//   menuItemText: {
//     color: COLORS.stone,
//     fontSize: 14,
//     fontWeight: "600",
//   },

//   menuItemTextSelected: {
//     color: COLORS.chiliDark,
//     fontWeight: "900",
//   },

//   drawerLogout: {
//     backgroundColor: COLORS.chili,
//     padding: 14,
//     borderRadius: 8,
//     marginTop: 15,
//     alignItems: "center",
//   },

//   drawerLogoutText: {
//     color: "#fff",
//     fontWeight: "800",
//   },

//   modalOverlay: {
//     flex: 1,
//     backgroundColor: "rgba(18,16,14,0.68)",
//     justifyContent: "center",
//     alignItems: "center",
//     padding: 20,
//   },

//   expiredCard: {
//     width: "100%",
//     maxWidth: 440,
//     backgroundColor: COLORS.white,
//     borderRadius: 16,
//     padding: 25,
//     alignItems: "center",
//     borderWidth: 1,
//     borderColor: "#f3c3b0",
//   },

//   expiredIcon: {
//     width: 58,
//     height: 58,
//     borderRadius: 30,
//     backgroundColor: "#fdece6",
//     justifyContent: "center",
//     alignItems: "center",
//     marginBottom: 16,
//   },

//   expiredIconText: {
//     color: COLORS.chiliDark,
//     fontSize: 30,
//     fontWeight: "900",
//   },

//   expiredTitle: {
//     color: COLORS.ink,
//     fontSize: 23,
//     fontWeight: "900",
//     textAlign: "center",
//   },

//   expiredDescription: {
//     color: COLORS.stone,
//     fontSize: 14,
//     lineHeight: 22,
//     textAlign: "center",
//     marginTop: 12,
//     marginBottom: 22,
//   },

//   payNowButton: {
//     width: "100%",
//     backgroundColor: COLORS.chili,
//     borderRadius: 8,
//     padding: 14,
//     alignItems: "center",
//   },

//   payNowText: {
//     color: "#fff",
//     fontSize: 14,
//     fontWeight: "900",
//     textAlign: "center",
//   },

//   payLaterButton: {
//     padding: 13,
//     marginTop: 8,
//   },

//   payLaterText: {
//     color: COLORS.stone,
//     fontSize: 14,
//     fontWeight: "700",
//   },
// });
