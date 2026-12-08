import {
    ActivityIndicator,
    StyleSheet,
    Text,
    TouchableOpacity,
    View,
} from "react-native";

export type RestaurantTable = {
  id: string | number;
  tableName: string;
  capacity: number;
  notes?: string | null;
  status: string;
};

type TableCardProps = {
  table: RestaurantTable;
  opening?: boolean;
  onEdit: (table: RestaurantTable) => void;
  onDelete: (id: RestaurantTable["id"]) => void;
  onStatusChange: (id: RestaurantTable["id"], status: string) => void;
  onOpen: (table: RestaurantTable) => void;
};

const TABLE_STATUSES = [
  "FREE",
  "RESERVED",
  "OCCUPIED",
  "CLEANING",
  "OUT_OF_SERVICE",
];

const STATUS_LABELS: Record<string, string> = {
  FREE: "FREE",
  RESERVED: "RESERVED",
  OCCUPIED: "OCCUPIED",
  CLEANING: "CLEANING",
  OUT_OF_SERVICE: "OUT OF SERVICE",
};

const STATUS_COLORS: Record<string, { background: string; text: string }> = {
  FREE: { background: "#eaf3ee", text: "#2d4f39" },
  RESERVED: { background: "#fdf3e2", text: "#854f0b" },
  OCCUPIED: { background: "#fdece6", text: "#c43f1a" },
  CLEANING: { background: "#e6f1fb", text: "#0c447c" },
  OUT_OF_SERVICE: { background: "#f2ede1", text: "#6b6459" },
};

export default function TableCard({
  table,
  opening = false,
  onEdit,
  onDelete,
  onStatusChange,
  onOpen,
}: TableCardProps) {
  const currentStatus = table.status || "OUT_OF_SERVICE";
  const statusColor =
    STATUS_COLORS[currentStatus] || STATUS_COLORS.OUT_OF_SERVICE;

  return (
    <View style={styles.card}>
      {/* Card header */}
      <TouchableOpacity
        activeOpacity={0.8}
        onPress={() => onOpen(table)}
        disabled={opening}
      >
        <View style={styles.header}>
          <View style={styles.headerInfo}>
            <Text style={styles.tableName} numberOfLines={2}>
              🍽 {table.tableName}
            </Text>

            <Text style={styles.capacity}>Capacity: {table.capacity}</Text>
          </View>

          <View
            style={[
              styles.statusBadge,
              { backgroundColor: statusColor.background },
            ]}
          >
            <Text style={[styles.statusText, { color: statusColor.text }]}>
              {STATUS_LABELS[currentStatus] || currentStatus}
            </Text>
          </View>
        </View>

        {/* Notes */}
        <View style={styles.notesContainer}>
          <Text style={styles.notes} numberOfLines={3}>
            {table.notes?.trim() || "No Notes"}
          </Text>
        </View>

        {opening && (
          <View style={styles.openingContainer}>
            <ActivityIndicator size="small" color="#e4572e" />
            <Text style={styles.openingText}>Opening table...</Text>
          </View>
        )}
      </TouchableOpacity>

      {/* Change status */}
      <View style={styles.statusSection}>
        <Text style={styles.sectionLabel}>Change Status</Text>

        <View style={styles.statusOptions}>
          {TABLE_STATUSES.map((status) => {
            const selected = currentStatus === status;
            const colors =
              STATUS_COLORS[status] || STATUS_COLORS.OUT_OF_SERVICE;

            return (
              <TouchableOpacity
                key={status}
                activeOpacity={0.8}
                onPress={() => {
                  if (!selected) {
                    onStatusChange(table.id, status);
                  }
                }}
                disabled={selected}
                style={[
                  styles.statusOption,
                  {
                    backgroundColor: colors.background,
                    borderColor: selected ? colors.text : "#ddd4c2",
                  },
                  selected && styles.selectedStatus,
                ]}
              >
                <Text
                  style={[
                    styles.statusOptionText,
                    { color: colors.text },
                    selected && styles.selectedStatusText,
                  ]}
                >
                  {STATUS_LABELS[status]}
                </Text>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Actions */}
      <View style={styles.footer}>
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => onEdit(table)}
          style={styles.editButton}
        >
          <Text style={styles.editButtonText}>Edit</Text>
        </TouchableOpacity>

        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => onDelete(table.id)}
          style={styles.deleteButton}
        >
          <Text style={styles.deleteButtonText}>Delete</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: "#fffdf8",
    borderWidth: 1,
    borderColor: "#ddd4c2",
    borderRadius: 12,
    padding: 12,
    minHeight: 280,
  },
  header: {
    flexDirection: "column",
    gap: 10,
  },
  headerInfo: {
    flex: 1,
  },
  tableName: {
    color: "#1c1a17",
    fontSize: 17,
    fontWeight: "900",
  },
  capacity: {
    color: "#6b6459",
    fontSize: 12,
    marginTop: 5,
  },
  statusBadge: {
    alignSelf: "flex-start",
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 20,
  },
  statusText: {
    fontSize: 10,
    fontWeight: "800",
    letterSpacing: 0.3,
  },
  notesContainer: {
    marginTop: 15,
    minHeight: 42,
  },
  notes: {
    color: "#6b6459",
    fontSize: 12,
    lineHeight: 18,
  },
  openingContainer: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
    marginTop: 8,
  },
  openingText: {
    color: "#e4572e",
    fontSize: 11,
    fontWeight: "700",
  },
  statusSection: {
    marginTop: 14,
  },
  sectionLabel: {
    color: "#6b6459",
    fontSize: 11,
    fontWeight: "800",
    marginBottom: 9,
  },
  statusOptions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
  },
  statusOption: {
    borderWidth: 1,
    borderRadius: 7,
    paddingHorizontal: 7,
    paddingVertical: 7,
  },
  selectedStatus: {
    borderWidth: 1.5,
  },
  statusOptionText: {
    fontSize: 9,
    fontWeight: "800",
  },
  selectedStatusText: {
    fontWeight: "900",
  },
  footer: {
    flexDirection: "row",
    gap: 8,
    marginTop: 17,
  },
  editButton: {
    flex: 1,
    backgroundColor: "#1c1a17",
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  editButtonText: {
    color: "#fbf9f4",
    fontWeight: "800",
    fontSize: 12,
  },
  deleteButton: {
    flex: 1,
    backgroundColor: "#e4572e",
    paddingVertical: 10,
    borderRadius: 8,
    alignItems: "center",
  },
  deleteButtonText: {
    color: "#fbf9f4",
    fontWeight: "800",
    fontSize: 12,
  },
});
