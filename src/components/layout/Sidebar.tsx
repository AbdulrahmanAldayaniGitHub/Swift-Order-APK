import {
  Building2,
  ChartBar,
  ChartPie,
  CreditCard,
  History,
  LayoutDashboard,
  LogOut,
  LucideIcon,
  Mail,
  Package,
  Receipt,
  Table2,
  Tag,
  Users,
  Wallet,
  X,
} from "lucide-react-native";
import { useCallback, useEffect, useState } from "react";
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { getKitchenCount } from "../../utils/kitchenBadge";

type SidebarProps = {
  currentView: string;
  onViewChange: (view: string) => void;
  role?: string;
  mobileOpen: boolean;
  setMobileOpen: (open: boolean) => void;
  /** true on tablets / large screens: sidebar is always visible (no Modal) */
  permanent?: boolean;
  /** width of the sidebar (permanent mode uses this exactly) */
  width?: number;
  onLogout?: () => void;
};

type MenuItem = {
  label: string;
  view: string;
  icon: LucideIcon;
};

const COLORS = {
  ink: "#1c1a17",
  paper: "#fbf9f4",
  chili: "#e4572e",
  chiliDark: "#c43f1a",
  herb: "#3f6b4f",
  stone: "#a49c8d",
  divider: "rgba(251,249,244,0.18)",
};

const POS_MENU: MenuItem[] = [
  { label: "POS", view: "pos", icon: LayoutDashboard },
  { label: "Direct POS", view: "directPos", icon: LayoutDashboard },
  { label: "Restaurant Tables", view: "tables", icon: Table2 },
  { label: "Order History", view: "orderHistory", icon: History },
];

const ADMIN_MENU: MenuItem[] = [
  { label: "Dashboard", view: "analytics", icon: ChartBar },
  { label: "Menu Items", view: "menu", icon: Package },
  { label: "Categories", view: "categories", icon: Tag },
  { label: "Users", view: "users", icon: Users },
  { label: "Parties", view: "parties", icon: Users },
  { label: "Expenses", view: "expenses", icon: Wallet },
  { label: "Reports", view: "reports", icon: ChartPie },
  { label: "Business Profile", view: "profile", icon: Building2 },
  { label: "Subscription", view: "subscription", icon: CreditCard },
  { label: "Contact", view: "contact", icon: Mail },
];

export default function Sidebar({
  currentView,
  onViewChange,
  role,
  mobileOpen,
  setMobileOpen,
  permanent = false,
  width = 280,
  onLogout,
}: SidebarProps) {
  const insets = useSafeAreaInsets();
  const [kitchenCount, setKitchenCount] = useState(0);

  const normalizedRole = String(role || "")
    .trim()
    .toUpperCase();

  // Refresh kitchen badge.
  useEffect(() => {
    let mounted = true;

    const updateKitchenCount = () => {
      try {
        const count = getKitchenCount();

        if (mounted) {
          setKitchenCount(Number(count) || 0);
        }
      } catch (error) {
        console.warn("Kitchen badge update failed:", error);
      }
    };

    updateKitchenCount();

    const intervalId = setInterval(updateKitchenCount, 1000);

    return () => {
      mounted = false;
      clearInterval(intervalId);
    };
  }, []);

  const handleViewChange = useCallback(
    (view: string) => {
      onViewChange(view);
      if (!permanent) setMobileOpen(false);
    },
    [onViewChange, setMobileOpen, permanent],
  );

  const renderMenuItem = (item: MenuItem) => {
    const active = currentView === item.view;
    const Icon = item.icon;

    return (
      <TouchableOpacity
        key={item.view}
        activeOpacity={0.75}
        onPress={() => handleViewChange(item.view)}
        style={[styles.menuButton, active && styles.menuButtonActive]}
      >
        <Icon size={19} color={active ? COLORS.paper : COLORS.stone} />

        <Text
          numberOfLines={1}
          style={[styles.menuText, active && styles.menuTextActive]}
        >
          {item.label}
        </Text>
      </TouchableOpacity>
    );
  };

  const renderKitchenButton = () => (
    <TouchableOpacity
      activeOpacity={0.75}
      onPress={() => handleViewChange("chefOrders")}
      style={[
        styles.menuButton,
        currentView === "chefOrders" && styles.menuButtonActive,
      ]}
    >
      <Receipt
        size={19}
        color={currentView === "chefOrders" ? COLORS.paper : COLORS.stone}
      />

      <Text
        numberOfLines={1}
        style={[
          styles.menuText,
          currentView === "chefOrders" && styles.menuTextActive,
        ]}
      >
        Kitchen Orders
      </Text>

      {kitchenCount > 0 && (
        <View
          style={[
            styles.badge,
            currentView === "chefOrders" && styles.badgeActive,
          ]}
        >
          <Text
            style={[
              styles.badgeText,
              currentView === "chefOrders" && styles.badgeTextActive,
            ]}
          >
            {kitchenCount > 99 ? "99+" : kitchenCount}
          </Text>
        </View>
      )}
    </TouchableOpacity>
  );

  const renderMenu = () => {
    if (normalizedRole === "CHEF") {
      return renderKitchenButton();
    }

    if (normalizedRole === "USER") {
      return POS_MENU.map(renderMenuItem);
    }

    return (
      <>
        {POS_MENU.map(renderMenuItem)}

        <View style={styles.divider} />

        {renderMenuItem(ADMIN_MENU[0])}
        {renderMenuItem(ADMIN_MENU[1])}
        {renderMenuItem(ADMIN_MENU[2])}
        {renderMenuItem(ADMIN_MENU[3])}
        {renderKitchenButton()}

        {ADMIN_MENU.slice(4).map(renderMenuItem)}
      </>
    );
  };

  const renderHeader = (showClose: boolean) => (
    <View style={styles.header}>
      <View>
        <Text style={styles.brand}>
          Swift
          <Text style={styles.brandAccent}>Order</Text>
        </Text>

        <Text style={styles.role}>{normalizedRole || "USER"}</Text>
      </View>

      {showClose && (
        <TouchableOpacity
          onPress={() => setMobileOpen(false)}
          style={styles.closeButton}
          hitSlop={8}
        >
          <X size={23} color={COLORS.stone} />
        </TouchableOpacity>
      )}
    </View>
  );

  const renderLogout = () =>
    onLogout ? (
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={onLogout}
        style={styles.logoutButton}
      >
        <LogOut size={18} color="#fff" />
        <Text style={styles.logoutText}>Logout</Text>
      </TouchableOpacity>
    ) : null;

  /* ---------- Tablet / large screen: always-visible sidebar ---------- */
  if (permanent) {
    return (
      <View
        style={[
          styles.drawerBase,
          {
            width,
            paddingTop: insets.top + 12,
            paddingBottom: Math.max(insets.bottom, 12),
            // landscape notch / camera cutout on the left edge
            paddingLeft: Math.max(insets.left, 16),
            paddingRight: 16,
          },
        ]}
      >
        {renderHeader(false)}

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.menuContent}
        >
          {renderMenu()}
        </ScrollView>

        {renderLogout()}
      </View>
    );
  }

  /* ---------- Phone: slide-in drawer ---------- */
  return (
    <Modal
      visible={mobileOpen}
      transparent
      animationType="fade"
      statusBarTranslucent
      supportedOrientations={["portrait", "landscape"]}
      onRequestClose={() => setMobileOpen(false)}
    >
      <View style={styles.modalContainer}>
        <Pressable
          style={styles.overlay}
          onPress={() => setMobileOpen(false)}
        />

        <View
          style={[
            styles.drawerBase,
            styles.mobileDrawer,
            {
              width,
              paddingTop: insets.top + 12,
              paddingBottom: Math.max(insets.bottom, 12),
              paddingLeft: Math.max(insets.left, 16),
              paddingRight: 16,
            },
          ]}
        >
          {renderHeader(true)}

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.menuContent}
          >
            {renderMenu()}
          </ScrollView>

          {renderLogout()}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  modalContainer: {
    flex: 1,
    flexDirection: "row",
  },

  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: "rgba(0,0,0,0.55)",
  },

  drawerBase: {
    height: "100%",
    backgroundColor: COLORS.ink,
  },

  mobileDrawer: {
    maxWidth: "85%",
    elevation: 12,
  },

  header: {
    minHeight: 72,
    borderBottomWidth: 1,
    borderBottomColor: "rgba(251,249,244,0.14)",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 16,
    paddingBottom: 14,
  },

  brand: {
    fontSize: 27,
    fontWeight: "900",
    color: COLORS.paper,
    letterSpacing: 0.2,
  },

  brandAccent: {
    color: COLORS.chili,
  },

  role: {
    color: COLORS.stone,
    fontSize: 11,
    letterSpacing: 2,
    marginTop: 3,
    fontWeight: "600",
  },

  closeButton: {
    padding: 8,
    borderRadius: 8,
  },

  menuContent: {
    paddingBottom: 16,
  },

  menuButton: {
    minHeight: 48,
    paddingHorizontal: 13,
    paddingVertical: 12,
    borderRadius: 9,
    marginBottom: 6,
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
  },

  menuButtonActive: {
    backgroundColor: COLORS.chili,
  },

  menuText: {
    color: COLORS.stone,
    fontSize: 14,
    fontWeight: "500",
    flex: 1,
  },

  menuTextActive: {
    color: COLORS.paper,
    fontWeight: "700",
  },

  badge: {
    minWidth: 22,
    height: 22,
    paddingHorizontal: 5,
    borderRadius: 12,
    backgroundColor: COLORS.paper,
    alignItems: "center",
    justifyContent: "center",
  },

  badgeActive: {
    backgroundColor: COLORS.ink,
  },

  badgeText: {
    color: COLORS.chiliDark,
    fontSize: 11,
    fontWeight: "800",
  },

  badgeTextActive: {
    color: COLORS.paper,
  },

  divider: {
    borderTopWidth: 1,
    borderStyle: "dashed",
    borderColor: COLORS.divider,
    marginVertical: 14,
  },

  logoutButton: {
    minHeight: 48,
    backgroundColor: COLORS.chili,
    borderRadius: 9,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 8,
    marginTop: 8,
  },

  logoutText: {
    color: "#fff",
    fontSize: 14,
    fontWeight: "800",
  },
});

// import {
//     Building2,
//     ChartBar,
//     ChartPie,
//     CreditCard,
//     History,
//     LayoutDashboard,
//     LucideIcon,
//     Mail,
//     Package,
//     Receipt,
//     Table2,
//     Tag,
//     Users,
//     Wallet,
//     X,
// } from "lucide-react-native";
// import { useCallback, useEffect, useState } from "react";
// import {
//     Modal,
//     Pressable,
//     ScrollView,
//     StyleSheet,
//     Text,
//     TouchableOpacity,
//     View,
// } from "react-native";

// import { getKitchenCount } from "../../utils/kitchenBadge";

// type SidebarProps = {
//   currentView: string;
//   onViewChange: (view: string) => void;
//   role?: string;
//   mobileOpen: boolean;
//   setMobileOpen: (open: boolean) => void;
// };

// type MenuItem = {
//   label: string;
//   view: string;
//   icon: LucideIcon;
// };

// const COLORS = {
//   ink: "#1c1a17",
//   paper: "#fbf9f4",
//   chili: "#e4572e",
//   chiliDark: "#c43f1a",
//   herb: "#3f6b4f",
//   stone: "#a49c8d",
//   divider: "rgba(251,249,244,0.18)",
// };

// const POS_MENU: MenuItem[] = [
//   { label: "POS", view: "pos", icon: LayoutDashboard },
//   { label: "Direct POS", view: "directPos", icon: LayoutDashboard },
//   { label: "Restaurant Tables", view: "tables", icon: Table2 },
//   { label: "Order History", view: "orderHistory", icon: History },
// ];

// const ADMIN_MENU: MenuItem[] = [
//   { label: "Dashboard", view: "analytics", icon: ChartBar },
//   { label: "Menu Items", view: "menu", icon: Package },
//   { label: "Categories", view: "categories", icon: Tag },
//   { label: "Users", view: "users", icon: Users },
//   { label: "Parties", view: "parties", icon: Users },
//   { label: "Expenses", view: "expenses", icon: Wallet },
//   { label: "Reports", view: "reports", icon: ChartPie },
//   { label: "Business Profile", view: "profile", icon: Building2 },
//   { label: "Subscription", view: "subscription", icon: CreditCard },
//   { label: "Contact", view: "contact", icon: Mail },
// ];

// export default function Sidebar({
//   currentView,
//   onViewChange,
//   role,
//   mobileOpen,
//   setMobileOpen,
// }: SidebarProps) {
//   const [kitchenCount, setKitchenCount] = useState(0);

//   const normalizedRole = String(role || "")
//     .trim()
//     .toUpperCase();

//   // Refresh kitchen badge.
//   useEffect(() => {
//     let mounted = true;

//     const updateKitchenCount = () => {
//       try {
//         const count = getKitchenCount();

//         if (mounted) {
//           setKitchenCount(Number(count) || 0);
//         }
//       } catch (error) {
//         console.warn("Kitchen badge update failed:", error);
//       }
//     };

//     updateKitchenCount();

//     const intervalId = setInterval(updateKitchenCount, 1000);

//     return () => {
//       mounted = false;
//       clearInterval(intervalId);
//     };
//   }, []);

//   const handleViewChange = useCallback(
//     (view: string) => {
//       onViewChange(view);
//       setMobileOpen(false);
//     },
//     [onViewChange, setMobileOpen],
//   );

//   const renderMenuItem = (item: MenuItem) => {
//     const active = currentView === item.view;
//     const Icon = item.icon;

//     return (
//       <TouchableOpacity
//         key={item.view}
//         activeOpacity={0.75}
//         onPress={() => handleViewChange(item.view)}
//         style={[styles.menuButton, active && styles.menuButtonActive]}
//       >
//         <Icon size={19} color={active ? COLORS.paper : COLORS.stone} />

//         <Text style={[styles.menuText, active && styles.menuTextActive]}>
//           {item.label}
//         </Text>
//       </TouchableOpacity>
//     );
//   };

//   const renderKitchenButton = () => (
//     <TouchableOpacity
//       activeOpacity={0.75}
//       onPress={() => handleViewChange("chefOrders")}
//       style={[
//         styles.menuButton,
//         currentView === "chefOrders" && styles.menuButtonActive,
//       ]}
//     >
//       <Receipt
//         size={19}
//         color={currentView === "chefOrders" ? COLORS.paper : COLORS.stone}
//       />

//       <Text
//         style={[
//           styles.menuText,
//           currentView === "chefOrders" && styles.menuTextActive,
//         ]}
//       >
//         Kitchen Orders
//       </Text>

//       {kitchenCount > 0 && (
//         <View
//           style={[
//             styles.badge,
//             currentView === "chefOrders" && styles.badgeActive,
//           ]}
//         >
//           <Text
//             style={[
//               styles.badgeText,
//               currentView === "chefOrders" && styles.badgeTextActive,
//             ]}
//           >
//             {kitchenCount > 99 ? "99+" : kitchenCount}
//           </Text>
//         </View>
//       )}
//     </TouchableOpacity>
//   );

//   const renderMenu = () => {
//     if (normalizedRole === "CHEF") {
//       return renderKitchenButton();
//     }

//     if (normalizedRole === "USER") {
//       return POS_MENU.map(renderMenuItem);
//     }

//     return (
//       <>
//         {POS_MENU.map(renderMenuItem)}

//         <View style={styles.divider} />

//         {renderMenuItem(ADMIN_MENU[0])}
//         {renderMenuItem(ADMIN_MENU[1])}
//         {renderMenuItem(ADMIN_MENU[2])}
//         {renderMenuItem(ADMIN_MENU[3])}
//         {renderKitchenButton()}

//         {ADMIN_MENU.slice(4).map(renderMenuItem)}
//       </>
//     );
//   };

//   const renderHeader = (showClose: boolean) => (
//     <View style={styles.header}>
//       <View>
//         <Text style={styles.brand}>
//           Swift
//           <Text style={styles.brandAccent}>Order</Text>
//         </Text>

//         <Text style={styles.role}>{normalizedRole || "USER"}</Text>
//       </View>

//       {showClose && (
//         <TouchableOpacity
//           onPress={() => setMobileOpen(false)}
//           style={styles.closeButton}
//         >
//           <X size={23} color={COLORS.stone} />
//         </TouchableOpacity>
//       )}
//     </View>
//   );

//   // Mobile drawer.
//   return (
//     <>
//       <Modal
//         visible={mobileOpen}
//         transparent
//         animationType="fade"
//         onRequestClose={() => setMobileOpen(false)}
//       >
//         <View style={styles.modalContainer}>
//           <Pressable
//             style={styles.overlay}
//             onPress={() => setMobileOpen(false)}
//           />

//           <View style={styles.mobileDrawer}>
//             {renderHeader(true)}

//             <ScrollView
//               showsVerticalScrollIndicator={false}
//               contentContainerStyle={styles.menuContent}
//             >
//               {renderMenu()}
//             </ScrollView>
//           </View>
//         </View>
//       </Modal>

//       {/* Desktop sidebar is not used in native mobile apps. */}
//     </>
//   );
// }

// const styles = StyleSheet.create({
//   modalContainer: {
//     flex: 1,
//     flexDirection: "row",
//   },

//   overlay: {
//     ...StyleSheet.absoluteFillObject,
//     backgroundColor: "rgba(0,0,0,0.55)",
//   },

//   mobileDrawer: {
//     width: 280,
//     maxWidth: "85%",
//     height: "100%",
//     backgroundColor: COLORS.ink,
//     paddingHorizontal: 16,
//     paddingTop: 20,
//     paddingBottom: 16,
//     elevation: 12,
//   },

//   header: {
//     minHeight: 76,
//     borderBottomWidth: 1,
//     borderBottomColor: "rgba(251,249,244,0.14)",
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     marginBottom: 16,
//     paddingBottom: 14,
//   },

//   brand: {
//     fontSize: 27,
//     fontWeight: "900",
//     color: COLORS.paper,
//     letterSpacing: 0.2,
//   },

//   brandAccent: {
//     color: COLORS.chili,
//   },

//   role: {
//     color: COLORS.stone,
//     fontSize: 11,
//     letterSpacing: 2,
//     marginTop: 3,
//     fontWeight: "600",
//   },

//   closeButton: {
//     padding: 8,
//     borderRadius: 8,
//   },

//   menuContent: {
//     paddingBottom: 25,
//   },

//   menuButton: {
//     minHeight: 48,
//     paddingHorizontal: 13,
//     paddingVertical: 12,
//     borderRadius: 9,
//     marginBottom: 7,
//     flexDirection: "row",
//     alignItems: "center",
//     gap: 13,
//   },

//   menuButtonActive: {
//     backgroundColor: COLORS.chili,
//   },

//   menuText: {
//     color: COLORS.stone,
//     fontSize: 14,
//     fontWeight: "500",
//     flex: 1,
//   },

//   menuTextActive: {
//     color: COLORS.paper,
//     fontWeight: "700",
//   },

//   badge: {
//     minWidth: 22,
//     height: 22,
//     paddingHorizontal: 5,
//     borderRadius: 12,
//     backgroundColor: COLORS.paper,
//     alignItems: "center",
//     justifyContent: "center",
//   },

//   badgeActive: {
//     backgroundColor: COLORS.ink,
//   },

//   badgeText: {
//     color: COLORS.chiliDark,
//     fontSize: 11,
//     fontWeight: "800",
//   },

//   badgeTextActive: {
//     color: COLORS.paper,
//   },

//   divider: {
//     borderTopWidth: 1,
//     borderStyle: "dashed",
//     borderColor: COLORS.divider,
//     marginVertical: 16,
//   },
// });
