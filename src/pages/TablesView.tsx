import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
  RefreshControl,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
  useWindowDimensions,
} from "react-native";

import {
  createTable,
  deleteTable,
  getOrCreateTableOrder,
  getTables,
  updateTable,
  updateTableStatus,
} from "../apis/api";
import TableCard, { RestaurantTable } from "../components/common/TableCard";
import TableModal, { TableForm } from "../components/modals/TableModal";

type TablesViewProps = {
  onOpenPOS: (table: RestaurantTable, order: any) => void;
};

const EMPTY_TABLE: TableForm = {
  tableName: "",
  capacity: 4,
  notes: "",
};

// Layout settings
const MIN_CARD_WIDTH = 150; // smallest comfortable card
const MAX_COLUMNS = 5;
const MAX_CONTENT_WIDTH = 1200; // keeps very large tablets tidy
const SCREEN_PADDING = 16;
const GAP = 12;

export default function TablesView({ onOpenPOS }: TablesViewProps) {
  const { width } = useWindowDimensions();

  // Responsive grid: 1 column on tiny phones, 2 on phones, 3-5 on tablets.
  // Recalculates on rotation and split-screen.
  const { numColumns, cardWidth } = useMemo(() => {
    const available = Math.min(width, MAX_CONTENT_WIDTH) - SCREEN_PADDING * 2;
    const columns = Math.max(
      1,
      Math.min(
        MAX_COLUMNS,
        Math.floor((available + GAP) / (MIN_CARD_WIDTH + GAP)),
      ),
    );
    const w = Math.floor((available - GAP * (columns - 1)) / columns);
    return { numColumns: columns, cardWidth: w };
  }, [width]);

  const isTablet = width >= 768;

  const [tables, setTables] = useState<RestaurantTable[]>([]);
  const [loading, setLoading] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [openingTableId, setOpeningTableId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editingTable, setEditingTable] = useState<RestaurantTable | null>(
    null,
  );
  const [tableForm, setTableForm] = useState<TableForm>(EMPTY_TABLE);

  const loadTables = useCallback(async (showLoader = true) => {
    try {
      if (showLoader) setLoading(true);
      const response = await getTables();
      const data = response?.data ?? response;
      setTables(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Unable to load tables:", error);
      Alert.alert("Error", "Unable to load restaurant tables.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadTables();
  }, [loadTables]);

  const handleRefresh = () => {
    setRefreshing(true);
    loadTables(false);
  };

  const filteredTables = useMemo(() => {
    const keyword = search.trim().toLowerCase();

    if (!keyword) return tables;

    return tables.filter((table) => {
      return (
        (table.tableName || "").toLowerCase().includes(keyword) ||
        (table.notes || "").toLowerCase().includes(keyword)
      );
    });
  }, [search, tables]);

  const handleOpenTable = async (table: RestaurantTable) => {
    try {
      setOpeningTableId(String(table.id));
      const response = await getOrCreateTableOrder(table.id);
      const order = response?.data ?? response;
      onOpenPOS(table, order);
    } catch (error) {
      console.error("Unable to open table:", error);
      Alert.alert("Error", "Unable to open table.");
    } finally {
      setOpeningTableId(null);
    }
  };

  const handleAdd = () => {
    Keyboard.dismiss();
    setEditingTable(null);
    setTableForm({ ...EMPTY_TABLE });
    setShowModal(true);
  };

  const handleEdit = (table: RestaurantTable) => {
    Keyboard.dismiss();
    setEditingTable(table);
    setTableForm({
      tableName: table.tableName || "",
      capacity: Number(table.capacity) || 1,
      notes: table.notes || "",
    });
    setShowModal(true);
  };

  const handleSave = async () => {
    const name = tableForm.tableName.trim();

    if (!name) {
      Alert.alert("Missing information", "Enter table name.");
      return;
    }

    if (!Number.isFinite(tableForm.capacity) || tableForm.capacity < 1) {
      Alert.alert("Invalid capacity", "Capacity must be at least 1.");
      return;
    }

    const payload = {
      ...tableForm,
      tableName: name,
      capacity: Math.floor(tableForm.capacity),
    };

    try {
      setSaving(true);

      if (editingTable) {
        await updateTable(editingTable.id, payload);
      } else {
        await createTable(payload);
      }

      setShowModal(false);
      setEditingTable(null);
      setTableForm({ ...EMPTY_TABLE });
      await loadTables(false);
    } catch (error: any) {
      console.error("Unable to save table:", error);
      Alert.alert(
        "Error",
        error?.response?.data?.message || "Unable to save table.",
      );
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = (id: RestaurantTable["id"]) => {
    Alert.alert("Delete table", "Are you sure you want to delete this table?", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: async () => {
          try {
            await deleteTable(id);
            await loadTables(false);
          } catch (error: any) {
            console.error("Unable to delete table:", error);
            Alert.alert(
              "Error",
              error?.response?.data?.message || "Unable to delete table.",
            );
          }
        },
      },
    ]);
  };

  const handleStatusChange = async (
    id: RestaurantTable["id"],
    status: string,
  ) => {
    try {
      await updateTableStatus(id, status);
      await loadTables(false); // silent reload: no full-screen flicker
    } catch (error: any) {
      console.error("Unable to update table status:", error);
      Alert.alert(
        "Error",
        error?.response?.data?.message || "Unable to update status.",
      );
    }
  };

  const renderTable = ({ item }: { item: RestaurantTable }) => (
    <View style={{ width: cardWidth }}>
      <TableCard
        table={item}
        opening={openingTableId === String(item.id)}
        onEdit={handleEdit}
        onDelete={handleDelete}
        onStatusChange={handleStatusChange}
        onOpen={handleOpenTable}
      />
    </View>
  );

  return (
    <View style={styles.screen}>
      <FlatList
        // key forces a re-mount when the column count changes (React Native requirement)
        key={`columns-${numColumns}`}
        data={filteredTables}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderTable}
        numColumns={numColumns}
        columnWrapperStyle={numColumns > 1 ? styles.columnWrapper : undefined}
        contentContainerStyle={[
          styles.listContent,
          { alignSelf: "center", width: "100%", maxWidth: MAX_CONTENT_WIDTH },
          // single column rows need their own spacing
          numColumns === 1 && { gap: GAP },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={handleRefresh}
            tintColor="#e4572e"
            colors={["#e4572e"]}
          />
        }
        ListHeaderComponent={
          <View>
            {/* Header wraps to two lines on narrow screens instead of squeezing */}
            <View style={styles.header}>
              <View style={styles.headerText}>
                <Text style={[styles.title, isTablet && styles.titleTablet]}>
                  Restaurant Tables
                </Text>
                <Text style={styles.subtitle}>
                  {tables.length} {tables.length === 1 ? "table" : "tables"} ·
                  Manage dining tables
                </Text>
              </View>

              <TouchableOpacity
                style={styles.addButton}
                onPress={handleAdd}
                activeOpacity={0.85}
                accessibilityRole="button"
                accessibilityLabel="Add table"
              >
                <Text style={styles.addButtonText}>+ Add Table</Text>
              </TouchableOpacity>
            </View>

            <View style={styles.searchBox}>
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search table..."
                placeholderTextColor="#a49c8d"
                style={styles.searchInput}
                returnKeyType="search"
                autoCorrect={false}
                autoCapitalize="none"
                clearButtonMode="while-editing" // iOS
              />

              {/* Android has no native clear button */}
              {search.length > 0 && (
                <TouchableOpacity
                  onPress={() => setSearch("")}
                  style={styles.clearButton}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  accessibilityLabel="Clear search"
                >
                  <Text style={styles.clearButtonText}>✕</Text>
                </TouchableOpacity>
              )}
            </View>

            {loading && (
              <View style={styles.loading}>
                <ActivityIndicator size="large" color="#e4572e" />
                <Text style={styles.loadingText}>Loading tables...</Text>
              </View>
            )}

            {!loading && filteredTables.length === 0 && (
              <View style={styles.empty}>
                <Text style={styles.emptyTitle}>No Tables Found</Text>
                <Text style={[styles.subtitle, styles.emptyText]}>
                  {search.trim()
                    ? "Try a different search."
                    : 'Tap "Add Table" to create one.'}
                </Text>
              </View>
            )}
          </View>
        }
        ListEmptyComponent={null}
        ListFooterComponent={<View style={{ height: 30 }} />}
      />

      <TableModal
        open={showModal}
        onClose={() => {
          if (!saving) setShowModal(false);
        }}
        tableForm={tableForm}
        setTableForm={setTableForm}
        onSave={handleSave}
        editing={editingTable}
        saving={saving}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: "#f2ede1",
  },
  listContent: {
    padding: SCREEN_PADDING,
  },
  header: {
    flexDirection: "row",
    flexWrap: "wrap", // button drops under the title on very narrow screens
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 18,
    gap: 10,
  },
  headerText: {
    flexGrow: 1,
    flexShrink: 1,
    minWidth: 180,
  },
  title: {
    color: "#1c1a17",
    fontSize: 24,
    fontWeight: "900",
  },
  titleTablet: {
    fontSize: 30,
  },
  subtitle: {
    color: "#6b6459",
    marginTop: 4,
    fontSize: 13,
  },
  addButton: {
    backgroundColor: "#e4572e",
    minHeight: 44, // minimum comfortable touch target
    paddingHorizontal: 18,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  addButtonText: {
    color: "#fbf9f4",
    fontWeight: "800",
    fontSize: 14,
  },
  searchBox: {
    backgroundColor: "#fffdf8",
    borderWidth: 1,
    borderColor: "#ddd4c2",
    borderRadius: 10,
    padding: 10,
    marginBottom: 18,
    justifyContent: "center",
  },
  searchInput: {
    backgroundColor: "#fbf9f4",
    borderWidth: 1,
    borderColor: "#ddd4c2",
    borderRadius: 8,
    paddingHorizontal: 13,
    paddingRight: 40, // room for the clear button
    minHeight: 44,
    paddingVertical: 10,
    color: "#1c1a17",
    fontSize: 16, // 16+ stops iOS zooming into the field
  },
  clearButton: {
    position: "absolute",
    right: 20,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: "#e8e0d2",
    alignItems: "center",
    justifyContent: "center",
  },
  clearButtonText: {
    color: "#6b6459",
    fontSize: 12,
    fontWeight: "800",
  },
  columnWrapper: {
    gap: GAP,
    marginBottom: GAP,
    justifyContent: "flex-start", // last row keeps card size instead of stretching
  },
  loading: {
    alignItems: "center",
    paddingVertical: 35,
  },
  loadingText: {
    color: "#6b6459",
    marginTop: 10,
  },
  empty: {
    backgroundColor: "#fffdf8",
    borderWidth: 1,
    borderColor: "#ddd4c2",
    borderRadius: 12,
    padding: 30,
    alignItems: "center",
    marginBottom: 15,
  },
  emptyTitle: {
    color: "#1c1a17",
    fontSize: 21,
    fontWeight: "800",
    marginBottom: 7,
  },
  emptyText: {
    textAlign: "center",
  },
});

// import { useCallback, useEffect, useMemo, useState } from "react";
// import {
//   ActivityIndicator,
//   Alert,
//   FlatList,
//   StyleSheet,
//   Text,
//   TextInput,
//   TouchableOpacity,
//   View,
// } from "react-native";

// import {
//   createTable,
//   deleteTable,
//   getOrCreateTableOrder,
//   getTables,
//   updateTable,
//   updateTableStatus,
// } from "../apis/api";
// import TableCard, { RestaurantTable } from "../components/common/TableCard";
// import TableModal, { TableForm } from "../components/modals/TableModal";

// type TablesViewProps = {
//   onOpenPOS: (table: RestaurantTable, order: any) => void;
// };

// const EMPTY_TABLE: TableForm = {
//   tableName: "",
//   capacity: 4,
//   notes: "",
// };

// export default function TablesView({ onOpenPOS }: TablesViewProps) {
//   const [tables, setTables] = useState<RestaurantTable[]>([]);
//   const [loading, setLoading] = useState(false);
//   const [openingTableId, setOpeningTableId] = useState<string | null>(null);
//   const [search, setSearch] = useState("");
//   const [showModal, setShowModal] = useState(false);
//   const [saving, setSaving] = useState(false);
//   const [editingTable, setEditingTable] = useState<RestaurantTable | null>(
//     null,
//   );
//   const [tableForm, setTableForm] = useState<TableForm>(EMPTY_TABLE);

//   const loadTables = useCallback(async () => {
//     try {
//       setLoading(true);
//       const response = await getTables();
//       const data = response?.data ?? response;
//       setTables(Array.isArray(data) ? data : []);
//     } catch (error) {
//       console.error("Unable to load tables:", error);
//       Alert.alert("Error", "Unable to load restaurant tables.");
//     } finally {
//       setLoading(false);
//     }
//   }, []);

//   useEffect(() => {
//     loadTables();
//   }, [loadTables]);

//   const filteredTables = useMemo(() => {
//     const keyword = search.trim().toLowerCase();

//     if (!keyword) return tables;

//     return tables.filter((table) => {
//       return (
//         (table.tableName || "").toLowerCase().includes(keyword) ||
//         (table.notes || "").toLowerCase().includes(keyword)
//       );
//     });
//   }, [search, tables]);

//   const handleOpenTable = async (table: RestaurantTable) => {
//     try {
//       setOpeningTableId(String(table.id));
//       const response = await getOrCreateTableOrder(table.id);
//       const order = response?.data ?? response;
//       onOpenPOS(table, order);
//     } catch (error) {
//       console.error("Unable to open table:", error);
//       Alert.alert("Error", "Unable to open table.");
//     } finally {
//       setOpeningTableId(null);
//     }
//   };

//   const handleAdd = () => {
//     setEditingTable(null);
//     setTableForm({ ...EMPTY_TABLE });
//     setShowModal(true);
//   };

//   const handleEdit = (table: RestaurantTable) => {
//     setEditingTable(table);
//     setTableForm({
//       tableName: table.tableName || "",
//       capacity: Number(table.capacity) || 1,
//       notes: table.notes || "",
//     });
//     setShowModal(true);
//   };

//   const handleSave = async () => {
//     const name = tableForm.tableName.trim();

//     if (!name) {
//       Alert.alert("Missing information", "Enter table name.");
//       return;
//     }

//     if (!Number.isFinite(tableForm.capacity) || tableForm.capacity < 1) {
//       Alert.alert("Invalid capacity", "Capacity must be at least 1.");
//       return;
//     }

//     const payload = {
//       ...tableForm,
//       tableName: name,
//       capacity: Math.floor(tableForm.capacity),
//     };

//     try {
//       setSaving(true);

//       if (editingTable) {
//         await updateTable(editingTable.id, payload);
//       } else {
//         await createTable(payload);
//       }

//       setShowModal(false);
//       setEditingTable(null);
//       setTableForm({ ...EMPTY_TABLE });
//       await loadTables();
//     } catch (error: any) {
//       console.error("Unable to save table:", error);
//       Alert.alert(
//         "Error",
//         error?.response?.data?.message || "Unable to save table.",
//       );
//     } finally {
//       setSaving(false);
//     }
//   };

//   const handleDelete = (id: RestaurantTable["id"]) => {
//     Alert.alert("Delete table", "Are you sure you want to delete this table?", [
//       { text: "Cancel", style: "cancel" },
//       {
//         text: "Delete",
//         style: "destructive",
//         onPress: async () => {
//           try {
//             await deleteTable(id);
//             await loadTables();
//           } catch (error: any) {
//             console.error("Unable to delete table:", error);
//             Alert.alert(
//               "Error",
//               error?.response?.data?.message || "Unable to delete table.",
//             );
//           }
//         },
//       },
//     ]);
//   };

//   const handleStatusChange = async (
//     id: RestaurantTable["id"],
//     status: string,
//   ) => {
//     try {
//       await updateTableStatus(id, status);
//       await loadTables();
//     } catch (error: any) {
//       console.error("Unable to update table status:", error);
//       Alert.alert(
//         "Error",
//         error?.response?.data?.message || "Unable to update status.",
//       );
//     }
//   };

//   const renderTable = ({ item }: { item: RestaurantTable }) => (
//     <View style={styles.cardWrapper}>
//       <TableCard
//         table={item}
//         opening={openingTableId === String(item.id)}
//         onEdit={handleEdit}
//         onDelete={handleDelete}
//         onStatusChange={handleStatusChange}
//         onOpen={handleOpenTable}
//       />
//     </View>
//   );

//   return (
//     <View style={styles.screen}>
//       <FlatList
//         data={filteredTables}
//         keyExtractor={(item) => String(item.id)}
//         renderItem={renderTable}
//         numColumns={2}
//         columnWrapperStyle={styles.columnWrapper}
//         contentContainerStyle={styles.listContent}
//         keyboardShouldPersistTaps="handled"
//         ListHeaderComponent={
//           <View>
//             <View style={styles.header}>
//               <View style={styles.headerText}>
//                 <Text style={styles.title}>Restaurant Tables</Text>
//                 <Text style={styles.subtitle}>Manage dining tables</Text>
//               </View>

//               <TouchableOpacity
//                 style={styles.addButton}
//                 onPress={handleAdd}
//                 activeOpacity={0.85}
//               >
//                 <Text style={styles.addButtonText}>+ Add Table</Text>
//               </TouchableOpacity>
//             </View>

//             <View style={styles.searchBox}>
//               <TextInput
//                 value={search}
//                 onChangeText={setSearch}
//                 placeholder="Search table..."
//                 placeholderTextColor="#a49c8d"
//                 style={styles.searchInput}
//                 returnKeyType="search"
//               />
//             </View>

//             {loading && (
//               <View style={styles.loading}>
//                 <ActivityIndicator size="large" color="#e4572e" />
//                 <Text style={styles.loadingText}>Loading tables...</Text>
//               </View>
//             )}

//             {!loading && filteredTables.length === 0 && (
//               <View style={styles.empty}>
//                 <Text style={styles.emptyTitle}>No Tables Found</Text>
//                 <Text style={styles.subtitle}>
//                   Click "Add Table" to create one.
//                 </Text>
//               </View>
//             )}
//           </View>
//         }
//         ListEmptyComponent={null}
//         ListFooterComponent={<View style={{ height: 30 }} />}
//       />

//       <TableModal
//         open={showModal}
//         onClose={() => {
//           if (!saving) setShowModal(false);
//         }}
//         tableForm={tableForm}
//         setTableForm={setTableForm}
//         onSave={handleSave}
//         editing={editingTable}
//         saving={saving}
//       />
//     </View>
//   );
// }

// const styles = StyleSheet.create({
//   screen: {
//     flex: 1,
//     backgroundColor: "#f2ede1",
//   },
//   listContent: {
//     padding: 16,
//   },
//   header: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     marginBottom: 20,
//     gap: 10,
//   },
//   headerText: {
//     flex: 1,
//   },
//   title: {
//     color: "#1c1a17",
//     fontSize: 25,
//     fontWeight: "900",
//   },
//   subtitle: {
//     color: "#6b6459",
//     marginTop: 4,
//     fontSize: 13,
//   },
//   addButton: {
//     backgroundColor: "#e4572e",
//     paddingHorizontal: 14,
//     paddingVertical: 12,
//     borderRadius: 9,
//   },
//   addButtonText: {
//     color: "#fbf9f4",
//     fontWeight: "800",
//     fontSize: 13,
//   },
//   searchBox: {
//     backgroundColor: "#fffdf8",
//     borderWidth: 1,
//     borderColor: "#ddd4c2",
//     borderRadius: 10,
//     padding: 10,
//     marginBottom: 18,
//   },
//   searchInput: {
//     backgroundColor: "#fbf9f4",
//     borderWidth: 1,
//     borderColor: "#ddd4c2",
//     borderRadius: 8,
//     paddingHorizontal: 13,
//     paddingVertical: 11,
//     color: "#1c1a17",
//     fontSize: 14,
//   },
//   columnWrapper: {
//     justifyContent: "space-between",
//     gap: 10,
//     marginBottom: 12,
//   },
//   cardWrapper: {
//     width: "48.5%",
//   },
//   loading: {
//     alignItems: "center",
//     paddingVertical: 35,
//   },
//   loadingText: {
//     color: "#6b6459",
//     marginTop: 10,
//   },
//   empty: {
//     backgroundColor: "#fffdf8",
//     borderWidth: 1,
//     borderColor: "#ddd4c2",
//     borderRadius: 12,
//     padding: 30,
//     alignItems: "center",
//     marginBottom: 15,
//   },
//   emptyTitle: {
//     color: "#1c1a17",
//     fontSize: 21,
//     fontWeight: "800",
//     marginBottom: 7,
//   },
// });
