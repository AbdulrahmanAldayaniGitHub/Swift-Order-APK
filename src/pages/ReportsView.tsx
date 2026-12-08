import React, { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";

import DateTimePicker from "@react-native-community/datetimepicker";
import { getReportSummary } from "../apis/api";

interface ChannelSummary {
  sales: number;
  cash: number;
  online: number;
  orderCount: number;
}

interface ReportSummary {
  grossSales: number;
  totalDiscount: number;
  totalSales: number;
  totalCost: number;
  totalExpenses: number;
  profit: number;
  profitMargin: number;
  cashCollected: number;
  onlineCollected: number;
  totalCollected: number;
  outstandingAmount: number;
  totalOrders: number;
  dineInSales: number;
  takeawaySales: number;
  pos: ChannelSummary;
  swiggy: ChannelSummary;
  zomato: ChannelSummary;
}

const emptyChannel: ChannelSummary = {
  sales: 0,
  cash: 0,
  online: 0,
  orderCount: 0,
};

const emptySummary: ReportSummary = {
  grossSales: 0,
  totalDiscount: 0,
  totalSales: 0,
  totalCost: 0,
  totalExpenses: 0,
  profit: 0,
  profitMargin: 0,
  cashCollected: 0,
  onlineCollected: 0,
  totalCollected: 0,
  outstandingAmount: 0,
  totalOrders: 0,
  dineInSales: 0,
  takeawaySales: 0,
  pos: { ...emptyChannel },
  swiggy: { ...emptyChannel },
  zomato: { ...emptyChannel },
};

const COLORS = {
  ink: "#1c1a17",
  paper: "#fffdf8",
  background: "#f2ede1",
  chili: "#e4572e",
  chiliDark: "#c43f1a",
  herb: "#3f6b4f",
  herbDark: "#2d4f39",
  mustard: "#b7791f",
  blue: "#35537d",
  stone: "#6b6459",
  muted: "#a49c8d",
  line: "#ddd4c2",
  red: "#a32618",
};

const toDateInput = (date: Date): string => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const getNumber = (value: unknown): number => {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : 0;
};

const money = (value: unknown): string =>
  `₹${getNumber(value).toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const percent = (value: unknown): string => `${getNumber(value).toFixed(2)}%`;

const getChannel = (channel: any): ChannelSummary => ({
  sales: getNumber(channel?.sales),
  cash: getNumber(channel?.cash),
  online: getNumber(channel?.online),
  orderCount: getNumber(channel?.orderCount),
});

const isValidDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) &&
  !Number.isNaN(new Date(`${value}T00:00:00`).getTime()) &&
  toDateInput(new Date(`${value}T00:00:00`)) === value;

interface MetricCardProps {
  label: string;
  value: string;
  color: string;
  subtitle?: string;
}

function MetricCard({ label, value, color, subtitle }: MetricCardProps) {
  return (
    <View style={styles.metricCard}>
      <View style={[styles.metricAccent, { backgroundColor: color }]} />
      <Text style={styles.metricLabel}>{label}</Text>
      <Text style={[styles.metricValue, { color }]}>{value}</Text>
      {subtitle ? <Text style={styles.metricSubtitle}>{subtitle}</Text> : null}
    </View>
  );
}

interface SectionProps {
  title: string;
  children: React.ReactNode;
}

function Section({ title, children }: SectionProps) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

export default function ReportsView() {
  const now = new Date();

  const [start, setStart] = useState(
    toDateInput(new Date(now.getFullYear(), now.getMonth(), 1)),
  );

  const [end, setEnd] = useState(
    toDateInput(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
  );

  const [showStartPicker, setShowStartPicker] = useState(false);
  const [showEndPicker, setShowEndPicker] = useState(false);

  const [summary, setSummary] = useState<ReportSummary>({
    ...emptySummary,
  });

  const [loading, setLoading] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  const loadSummary = useCallback(
    async (selectedStart: string, selectedEnd: string) => {
      if (!selectedStart || !selectedEnd) {
        Alert.alert("Date required", "Please select both dates.");
        return;
      }

      if (!isValidDate(selectedStart) || !isValidDate(selectedEnd)) {
        Alert.alert(
          "Invalid date",
          "Please enter valid dates in YYYY-MM-DD format.",
        );
        return;
      }

      if (selectedStart > selectedEnd) {
        Alert.alert(
          "Invalid date range",
          "Start date cannot be after end date.",
        );
        return;
      }

      setLoading(true);

      try {
        const response = await getReportSummary(selectedStart, selectedEnd);

        const data = response?.data ?? response;

        setSummary({
          ...emptySummary,
          ...data,
          pos: getChannel(data?.pos),
          swiggy: getChannel(data?.swiggy),
          zomato: getChannel(data?.zomato),
        });

        setLastUpdated(new Date());
      } catch (error: any) {
        console.error("Report loading failed:", error);

        Alert.alert(
          "Report Error",
          error?.response?.data?.message || "Failed to load report data.",
        );
      } finally {
        setLoading(false);
      }
    },
    [],
  );

  useEffect(() => {
    loadSummary(start, end);
    // Initial report load only.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleToday = () => {
    const todayValue = toDateInput(new Date());

    setShowStartPicker(false);
    setShowEndPicker(false);
    setStart(todayValue);
    setEnd(todayValue);

    loadSummary(todayValue, todayValue);
  };

  const isTodaySelected = start === end && start === toDateInput(new Date());

  const channels = [
    {
      key: "pos",
      label: "Direct POS",
      description: "Restaurant POS orders",
      icon: "🏪",
      data: summary.pos,
      color: COLORS.chili,
    },
    {
      key: "swiggy",
      label: "Swiggy",
      description: "Swiggy orders",
      icon: "🛵",
      data: summary.swiggy,
      color: COLORS.mustard,
    },
    {
      key: "zomato",
      label: "Zomato",
      description: "Zomato orders",
      icon: "🍽️",
      data: summary.zomato,
      color: COLORS.blue,
    },
  ];

  const maxChannelSales = Math.max(
    1,
    ...channels.map((channel) => getNumber(channel.data.sales)),
  );

  const totalSales = getNumber(summary.totalSales);
  const totalCollected = getNumber(summary.totalCollected);

  const cashPercentage =
    totalCollected > 0
      ? (getNumber(summary.cashCollected) / totalCollected) * 100
      : 0;

  const onlinePercentage =
    totalCollected > 0
      ? (getNumber(summary.onlineCollected) / totalCollected) * 100
      : 0;

  const profitNegative = getNumber(summary.profit) < 0;

  const reportCards = [
    {
      key: "gross",
      label: "Gross Sales",
      value: money(summary.grossSales),
      color: COLORS.chili,
    },
    {
      key: "discount",
      label: "Discounts",
      value: money(summary.totalDiscount),
      color: COLORS.mustard,
    },
    {
      key: "net",
      label: "Net Sales",
      value: money(summary.totalSales),
      color: COLORS.herb,
    },
    {
      key: "orders",
      label: "Total Orders",
      value: getNumber(summary.totalOrders).toLocaleString("en-IN"),
      color: COLORS.blue,
    },
  ];

  const profitLines = [
    {
      label: "Net Sales",
      value: money(summary.totalSales),
    },
    {
      label: "Cost of Goods",
      value: money(summary.totalCost),
    },
    {
      label: "Expenses (All Time)",
      value: money(summary.totalExpenses),
    },
    {
      label: "Estimated Profit",
      value: money(summary.profit),
      color: profitNegative ? COLORS.red : COLORS.herbDark,
    },
    {
      label: "Profit Margin",
      value: percent(summary.profitMargin),
    },
  ];

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
    >
      {/* HEADER */}

      <View style={styles.header}>
        <Text style={styles.eyebrow}>BUSINESS PERFORMANCE</Text>
        <Text style={styles.title}>Reports / Sales & Payments</Text>
        <Text style={styles.periodText}>
          {start} → {end}
        </Text>
      </View>

      {/* DATE FILTER */}

      <View style={styles.panel}>
        <Text style={styles.panelTitle}>Report Period</Text>

        <Text style={styles.fieldLabel}>START DATE</Text>

        <TouchableOpacity
          style={styles.datePickerButton}
          onPress={() => {
            setShowEndPicker(false);
            setShowStartPicker(true);
          }}
          disabled={loading}
        >
          <Text style={styles.datePickerText}>📅 {start}</Text>
          <Text style={styles.datePickerAction}>Select date</Text>
        </TouchableOpacity>

        {showStartPicker && (
          <DateTimePicker
            value={new Date(`${start}T00:00:00`)}
            mode="date"
            display={Platform.OS === "ios" ? "compact" : "default"}
            onChange={(event, selectedDate) => {
              setShowStartPicker(false);

              if (selectedDate) {
                setStart(toDateInput(selectedDate));
              }
            }}
          />
        )}

        <Text style={styles.fieldLabel}>END DATE</Text>

        <TouchableOpacity
          style={styles.datePickerButton}
          onPress={() => {
            setShowStartPicker(false);
            setShowEndPicker(true);
          }}
          disabled={loading}
        >
          <Text style={styles.datePickerText}>📅 {end}</Text>
          <Text style={styles.datePickerAction}>Select date</Text>
        </TouchableOpacity>

        {showEndPicker && (
          <DateTimePicker
            value={new Date(`${end}T00:00:00`)}
            mode="date"
            display={Platform.OS === "ios" ? "compact" : "default"}
            onChange={(event, selectedDate) => {
              setShowEndPicker(false);

              if (selectedDate) {
                setEnd(toDateInput(selectedDate));
              }
            }}
          />
        )}

        <View style={styles.filterActions}>
          <TouchableOpacity
            style={[
              styles.todayButton,
              isTodaySelected && styles.todayButtonActive,
            ]}
            onPress={handleToday}
            disabled={loading}
          >
            <Text
              style={[
                styles.todayButtonText,
                isTodaySelected && styles.todayButtonTextActive,
              ]}
            >
              Today
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.refreshButton}
            onPress={() => loadSummary(start, end)}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#fff" size="small" />
            ) : (
              <Text style={styles.refreshButtonText}>Refresh Report</Text>
            )}
          </TouchableOpacity>
        </View>

        {lastUpdated && (
          <Text style={styles.updatedText}>
            Last updated: {lastUpdated.toLocaleString("en-IN")}
          </Text>
        )}
      </View>

      {loading && (
        <View style={styles.loadingBanner}>
          <ActivityIndicator color={COLORS.chili} />
          <Text style={styles.loadingText}>Updating report...</Text>
        </View>
      )}

      {/* SALES OVERVIEW */}

      <Section title="Sales Overview">
        <View style={styles.metricGrid}>
          {reportCards.map((card) => (
            <MetricCard
              key={card.key}
              label={card.label}
              value={card.value}
              color={card.color}
            />
          ))}
        </View>
      </Section>

      {/* PAYMENTS */}

      <Section title="Payments & Collections">
        <View style={styles.metricGrid}>
          <MetricCard
            label="Cash Collected"
            value={money(summary.cashCollected)}
            color={COLORS.herb}
          />

          <MetricCard
            label="Online Collected"
            value={money(summary.onlineCollected)}
            color={COLORS.blue}
          />

          <MetricCard
            label="Total Collected"
            value={money(summary.totalCollected)}
            color={COLORS.herbDark}
          />

          <MetricCard
            label="Outstanding Balance"
            value={money(summary.outstandingAmount)}
            color={COLORS.chili}
          />
        </View>
      </Section>

      {/* COLLECTION BREAKDOWN */}

      <Section title="Collection Breakdown">
        <View style={styles.panel}>
          <Text style={styles.panelSubtitle}>
            Cash and online collection percentages
          </Text>

          <View style={styles.paymentBar}>
            <View
              style={[
                styles.cashBar,
                { width: `${Math.min(100, cashPercentage)}%` },
              ]}
            />
            <View
              style={[
                styles.onlineBar,
                { width: `${Math.min(100, onlinePercentage)}%` },
              ]}
            />
          </View>

          <View style={styles.legendRow}>
            <View style={styles.legendLeft}>
              <View
                style={[styles.legendDot, { backgroundColor: COLORS.herb }]}
              />
              <Text style={styles.legendLabel}>Cash</Text>
            </View>
            <Text style={styles.legendValue}>
              {money(summary.cashCollected)}
            </Text>
          </View>

          <View style={styles.legendRow}>
            <View style={styles.legendLeft}>
              <View
                style={[styles.legendDot, { backgroundColor: COLORS.blue }]}
              />
              <Text style={styles.legendLabel}>Online</Text>
            </View>
            <Text style={styles.legendValue}>
              {money(summary.onlineCollected)}
            </Text>
          </View>

          <Text style={styles.note}>
            Collection percentages are calculated from the cash and online
            amounts recorded on orders.
          </Text>
        </View>
      </Section>

      {/* SALES BY CHANNEL */}

      <Section title="Sales by Order Channel">
        <View style={styles.panel}>
          {channels.map((channel) => (
            <View key={channel.key} style={styles.channelCard}>
              <View style={styles.channelHeader}>
                <Text style={styles.channelName}>
                  {channel.icon} {channel.label}
                </Text>
                <Text style={styles.channelSales}>
                  {money(channel.data.sales)}
                </Text>
              </View>

              <View style={styles.channelDetailRow}>
                <Text style={styles.channelDetailLabel}>Cash</Text>
                <Text style={styles.channelDetailValue}>
                  {money(channel.data.cash)}
                </Text>
              </View>

              <View style={styles.channelDetailRow}>
                <Text style={styles.channelDetailLabel}>Online</Text>
                <Text style={styles.channelDetailValue}>
                  {money(channel.data.online)}
                </Text>
              </View>

              <View style={styles.channelDetailRow}>
                <Text style={styles.channelDetailLabel}>Orders</Text>
                <Text style={styles.channelDetailValue}>
                  {channel.data.orderCount}
                </Text>
              </View>
            </View>
          ))}

          <View style={styles.totalRow}>
            <Text style={styles.totalLabel}>Total Sales</Text>
            <Text style={styles.totalValue}>{money(totalSales)}</Text>
          </View>

          <Text style={styles.note}>
            Channel sales are calculated from final order totals after
            discounts. Cash and online show the amounts recorded against each
            channel.
          </Text>
        </View>
      </Section>

      {/* CHANNEL COMPARISON */}

      <Section title="Channel Sales Comparison">
        <View style={styles.panel}>
          {channels.map((channel) => {
            const width =
              (getNumber(channel.data.sales) / maxChannelSales) * 100;

            return (
              <View key={channel.key} style={styles.chartRow}>
                <View style={styles.chartLabelRow}>
                  <Text style={styles.chartLabel}>
                    {channel.icon} {channel.label}
                  </Text>
                  <Text style={styles.chartValue}>
                    {money(channel.data.sales)}
                  </Text>
                </View>

                <View style={styles.chartTrack}>
                  <View
                    style={[
                      styles.chartFill,
                      {
                        width: `${width}%`,
                        backgroundColor: channel.color,
                      },
                    ]}
                  />
                </View>
              </View>
            );
          })}
        </View>
      </Section>

      {/* ORDER TYPE */}

      <Section title="Order Type Breakdown">
        <View style={styles.metricGrid}>
          <MetricCard
            label="Dine In Sales"
            value={money(summary.dineInSales)}
            color={COLORS.chili}
          />

          <MetricCard
            label="Takeaway Sales"
            value={money(summary.takeawaySales)}
            color={COLORS.blue}
          />
        </View>
      </Section>

      {/* PROFIT AND COST */}

      <Section title="Profit & Cost Analysis">
        <View style={styles.panel}>
          {profitLines.map((line, index) => (
            <View
              key={line.label}
              style={[
                styles.profitLine,
                index === profitLines.length - 1 && styles.profitLastLine,
              ]}
            >
              <Text style={styles.profitLabel}>{line.label}</Text>
              <Text
                style={[
                  styles.profitValue,
                  line.color ? { color: line.color } : null,
                ]}
              >
                {line.value}
              </Text>
            </View>
          ))}

          <Text style={styles.note}>
            Profit currently uses selected-period net sales and cost of goods,
            minus all-time expenses. It is not a date-matched profit figure
            until expense dates are included in the backend report.
          </Text>
        </View>
      </Section>

      <Text style={styles.footer}>
        Report period: {start} → {end}
      </Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  header: {
    marginBottom: 20,
  },
  eyebrow: {
    color: COLORS.chili,
    fontSize: 10,
    fontWeight: "900",
    letterSpacing: 2,
  },
  title: {
    color: COLORS.ink,
    fontSize: 25,
    fontWeight: "900",
    marginTop: 6,
  },
  periodText: {
    color: COLORS.stone,
    fontSize: 11,
    marginTop: 8,
  },
  panel: {
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 12,
    padding: 16,
    marginBottom: 16,
  },
  panelTitle: {
    color: COLORS.ink,
    fontSize: 16,
    fontWeight: "900",
    marginBottom: 12,
  },
  panelSubtitle: {
    color: COLORS.stone,
    fontSize: 12,
  },
  fieldLabel: {
    color: COLORS.stone,
    fontSize: 10,
    fontWeight: "800",
    marginTop: 12,
    marginBottom: 6,
  },
  datePickerButton: {
    minHeight: 48,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 8,
    backgroundColor: "#fbf9f4",
    paddingHorizontal: 12,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  datePickerText: {
    color: COLORS.ink,
    fontSize: 15,
    fontWeight: "700",
  },
  datePickerAction: {
    color: COLORS.chili,
    fontSize: 12,
    fontWeight: "800",
  },
  filterActions: {
    flexDirection: "row",
    gap: 10,
    marginTop: 16,
  },
  todayButton: {
    flex: 1,
    height: 46,
    borderRadius: 8,
    borderWidth: 1.5,
    borderColor: COLORS.herb,
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  todayButtonActive: {
    backgroundColor: COLORS.herb,
  },
  todayButtonText: {
    color: COLORS.herbDark,
    fontSize: 12,
    fontWeight: "800",
  },
  todayButtonTextActive: {
    color: "#fff",
  },
  refreshButton: {
    flex: 1.5,
    height: 46,
    borderRadius: 8,
    backgroundColor: COLORS.chili,
    alignItems: "center",
    justifyContent: "center",
  },
  refreshButtonText: {
    color: "#fff",
    fontSize: 12,
    fontWeight: "800",
  },
  updatedText: {
    color: COLORS.muted,
    fontSize: 10,
    marginTop: 12,
  },
  loadingBanner: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    padding: 12,
    backgroundColor: COLORS.paper,
    borderRadius: 8,
    marginBottom: 16,
  },
  loadingText: {
    color: COLORS.stone,
    fontSize: 12,
  },
  section: {
    marginBottom: 18,
  },
  sectionTitle: {
    color: COLORS.ink,
    fontSize: 19,
    fontWeight: "900",
    marginBottom: 12,
  },
  metricGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
  },
  metricCard: {
    width: "48%",
    flexGrow: 1,
    minWidth: 135,
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 12,
    padding: 14,
    overflow: "hidden",
  },
  metricAccent: {
    height: 4,
    marginHorizontal: -14,
    marginTop: -14,
    marginBottom: 12,
  },
  metricLabel: {
    color: COLORS.stone,
    fontSize: 10,
    fontWeight: "800",
    textTransform: "uppercase",
  },
  metricValue: {
    fontSize: 19,
    fontWeight: "900",
    marginTop: 10,
  },
  metricSubtitle: {
    color: COLORS.muted,
    fontSize: 10,
    marginTop: 4,
  },
  paymentBar: {
    flexDirection: "row",
    height: 14,
    borderRadius: 20,
    overflow: "hidden",
    backgroundColor: COLORS.background,
    marginVertical: 18,
  },
  cashBar: {
    height: "100%",
    backgroundColor: COLORS.herb,
  },
  onlineBar: {
    height: "100%",
    backgroundColor: COLORS.blue,
  },
  legendRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginVertical: 9,
  },
  legendLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  legendDot: {
    width: 9,
    height: 9,
    borderRadius: 5,
  },
  legendLabel: {
    color: COLORS.ink,
    fontSize: 13,
  },
  legendValue: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: "800",
  },
  channelCard: {
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
    paddingVertical: 12,
  },
  channelHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    marginBottom: 10,
  },
  channelName: {
    color: COLORS.ink,
    fontSize: 14,
    fontWeight: "800",
  },
  channelSales: {
    color: COLORS.herbDark,
    fontSize: 14,
    fontWeight: "900",
  },
  channelDetailRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    marginTop: 6,
  },
  channelDetailLabel: {
    color: COLORS.stone,
    fontSize: 12,
  },
  channelDetailValue: {
    color: COLORS.ink,
    fontSize: 12,
    fontWeight: "700",
  },
  totalRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingTop: 15,
  },
  totalLabel: {
    color: COLORS.ink,
    fontWeight: "900",
    fontSize: 14,
  },
  totalValue: {
    color: COLORS.herbDark,
    fontWeight: "900",
    fontSize: 14,
  },
  note: {
    color: COLORS.stone,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 15,
  },
  chartRow: {
    marginBottom: 18,
  },
  chartLabelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 10,
    marginBottom: 8,
  },
  chartLabel: {
    color: COLORS.ink,
    fontSize: 12,
    fontWeight: "700",
    flex: 1,
  },
  chartValue: {
    color: COLORS.ink,
    fontSize: 12,
    fontWeight: "800",
  },
  chartTrack: {
    height: 12,
    width: "100%",
    borderRadius: 20,
    backgroundColor: COLORS.background,
    overflow: "hidden",
  },
  chartFill: {
    height: "100%",
    borderRadius: 20,
  },
  profitLine: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.line,
    paddingVertical: 13,
  },
  profitLastLine: {
    borderBottomWidth: 0,
  },
  profitLabel: {
    color: COLORS.ink,
    fontSize: 12,
    flex: 1,
  },
  profitValue: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: "800",
  },
  footer: {
    color: COLORS.stone,
    fontSize: 10,
    marginTop: 3,
  },
});

// import React, { useCallback, useEffect, useState } from "react";
// import {
//   ActivityIndicator,
//   Alert,
//   ScrollView,
//   StyleSheet,
//   Text,
//   TextInput,
//   TouchableOpacity,
//   View,
// } from "react-native";

// import { getReportSummary } from "../apis/api";

// interface ChannelSummary {
//   sales: number;
//   cash: number;
//   online: number;
//   orderCount: number;
// }

// interface ReportSummary {
//   grossSales: number;
//   totalDiscount: number;
//   totalSales: number;
//   totalCost: number;
//   totalExpenses: number;
//   profit: number;
//   profitMargin: number;
//   cashCollected: number;
//   onlineCollected: number;
//   totalCollected: number;
//   outstandingAmount: number;
//   totalOrders: number;
//   dineInSales: number;
//   takeawaySales: number;
//   pos: ChannelSummary;
//   swiggy: ChannelSummary;
//   zomato: ChannelSummary;
// }

// const emptyChannel: ChannelSummary = {
//   sales: 0,
//   cash: 0,
//   online: 0,
//   orderCount: 0,
// };

// const emptySummary: ReportSummary = {
//   grossSales: 0,
//   totalDiscount: 0,
//   totalSales: 0,
//   totalCost: 0,
//   totalExpenses: 0,
//   profit: 0,
//   profitMargin: 0,
//   cashCollected: 0,
//   onlineCollected: 0,
//   totalCollected: 0,
//   outstandingAmount: 0,
//   totalOrders: 0,
//   dineInSales: 0,
//   takeawaySales: 0,
//   pos: { ...emptyChannel },
//   swiggy: { ...emptyChannel },
//   zomato: { ...emptyChannel },
// };

// const COLORS = {
//   ink: "#1c1a17",
//   paper: "#fffdf8",
//   background: "#f2ede1",
//   chili: "#e4572e",
//   chiliDark: "#c43f1a",
//   herb: "#3f6b4f",
//   herbDark: "#2d4f39",
//   mustard: "#b7791f",
//   blue: "#35537d",
//   stone: "#6b6459",
//   muted: "#a49c8d",
//   line: "#ddd4c2",
//   red: "#a32618",
// };

// const toDateInput = (date: Date): string => {
//   const year = date.getFullYear();
//   const month = String(date.getMonth() + 1).padStart(2, "0");
//   const day = String(date.getDate()).padStart(2, "0");

//   return `${year}-${month}-${day}`;
// };

// const getNumber = (value: unknown): number => {
//   const parsed = Number(value);
//   return Number.isFinite(parsed) ? parsed : 0;
// };

// const money = (value: unknown): string =>
//   `₹${getNumber(value).toLocaleString("en-IN", {
//     minimumFractionDigits: 2,
//     maximumFractionDigits: 2,
//   })}`;

// const percent = (value: unknown): string => `${getNumber(value).toFixed(2)}%`;

// const getChannel = (channel: any): ChannelSummary => ({
//   sales: getNumber(channel?.sales),
//   cash: getNumber(channel?.cash),
//   online: getNumber(channel?.online),
//   orderCount: getNumber(channel?.orderCount),
// });

// const isValidDate = (value: string) =>
//   /^\d{4}-\d{2}-\d{2}$/.test(value) &&
//   !Number.isNaN(new Date(`${value}T00:00:00`).getTime()) &&
//   toDateInput(new Date(`${value}T00:00:00`)) === value;

// interface MetricCardProps {
//   label: string;
//   value: string;
//   color: string;
//   subtitle?: string;
// }

// function MetricCard({ label, value, color, subtitle }: MetricCardProps) {
//   return (
//     <View style={styles.metricCard}>
//       <View style={[styles.metricAccent, { backgroundColor: color }]} />
//       <Text style={styles.metricLabel}>{label}</Text>
//       <Text style={[styles.metricValue, { color }]}>{value}</Text>
//       {subtitle ? <Text style={styles.metricSubtitle}>{subtitle}</Text> : null}
//     </View>
//   );
// }

// interface SectionProps {
//   title: string;
//   children: React.ReactNode;
// }

// function Section({ title, children }: SectionProps) {
//   return (
//     <View style={styles.section}>
//       <Text style={styles.sectionTitle}>{title}</Text>
//       {children}
//     </View>
//   );
// }

// export default function ReportsView() {
//   const now = new Date();

//   const [start, setStart] = useState(
//     toDateInput(new Date(now.getFullYear(), now.getMonth(), 1)),
//   );

//   const [end, setEnd] = useState(
//     toDateInput(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
//   );

//   const [summary, setSummary] = useState<ReportSummary>({
//     ...emptySummary,
//   });

//   const [loading, setLoading] = useState(false);
//   const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

//   const loadSummary = useCallback(
//     async (selectedStart: string, selectedEnd: string) => {
//       if (!selectedStart || !selectedEnd) {
//         Alert.alert("Date required", "Please select both dates.");
//         return;
//       }

//       if (!isValidDate(selectedStart) || !isValidDate(selectedEnd)) {
//         Alert.alert(
//           "Invalid date",
//           "Please enter valid dates in YYYY-MM-DD format.",
//         );
//         return;
//       }

//       if (selectedStart > selectedEnd) {
//         Alert.alert(
//           "Invalid date range",
//           "Start date cannot be after end date.",
//         );
//         return;
//       }

//       setLoading(true);

//       try {
//         const response = await getReportSummary(selectedStart, selectedEnd);

//         const data = response?.data ?? response;

//         setSummary({
//           ...emptySummary,
//           ...data,
//           pos: getChannel(data?.pos),
//           swiggy: getChannel(data?.swiggy),
//           zomato: getChannel(data?.zomato),
//         });

//         setLastUpdated(new Date());
//       } catch (error: any) {
//         console.error("Report loading failed:", error);

//         Alert.alert(
//           "Report Error",
//           error?.response?.data?.message || "Failed to load report data.",
//         );
//       } finally {
//         setLoading(false);
//       }
//     },
//     [],
//   );

//   useEffect(() => {
//     loadSummary(start, end);
//     // Initial report load only.
//     // eslint-disable-next-line react-hooks/exhaustive-deps
//   }, []);

//   const handleToday = () => {
//     const todayValue = toDateInput(new Date());

//     setStart(todayValue);
//     setEnd(todayValue);

//     loadSummary(todayValue, todayValue);
//   };

//   const isTodaySelected = start === end && start === toDateInput(new Date());

//   const channels = [
//     {
//       key: "pos",
//       label: "Direct POS",
//       description: "Restaurant POS orders",
//       icon: "🏪",
//       data: summary.pos,
//       color: COLORS.chili,
//     },
//     {
//       key: "swiggy",
//       label: "Swiggy",
//       description: "Swiggy orders",
//       icon: "🛵",
//       data: summary.swiggy,
//       color: COLORS.mustard,
//     },
//     {
//       key: "zomato",
//       label: "Zomato",
//       description: "Zomato orders",
//       icon: "🍽️",
//       data: summary.zomato,
//       color: COLORS.blue,
//     },
//   ];

//   const maxChannelSales = Math.max(
//     1,
//     ...channels.map((channel) => getNumber(channel.data.sales)),
//   );

//   const totalSales = getNumber(summary.totalSales);
//   const totalCollected = getNumber(summary.totalCollected);

//   const cashPercentage =
//     totalCollected > 0
//       ? (getNumber(summary.cashCollected) / totalCollected) * 100
//       : 0;

//   const onlinePercentage =
//     totalCollected > 0
//       ? (getNumber(summary.onlineCollected) / totalCollected) * 100
//       : 0;

//   const profitNegative = getNumber(summary.profit) < 0;

//   const reportCards = [
//     {
//       key: "gross",
//       label: "Gross Sales",
//       value: money(summary.grossSales),
//       color: COLORS.chili,
//     },
//     {
//       key: "discount",
//       label: "Discounts",
//       value: money(summary.totalDiscount),
//       color: COLORS.mustard,
//     },
//     {
//       key: "net",
//       label: "Net Sales",
//       value: money(summary.totalSales),
//       color: COLORS.herb,
//     },
//     {
//       key: "orders",
//       label: "Total Orders",
//       value: getNumber(summary.totalOrders).toLocaleString("en-IN"),
//       color: COLORS.blue,
//     },
//   ];

//   const profitLines = [
//     {
//       label: "Net Sales",
//       value: money(summary.totalSales),
//     },
//     {
//       label: "Cost of Goods",
//       value: money(summary.totalCost),
//     },
//     {
//       label: "Expenses (All Time)",
//       value: money(summary.totalExpenses),
//     },
//     {
//       label: "Estimated Profit",
//       value: money(summary.profit),
//       color: profitNegative ? COLORS.red : COLORS.herbDark,
//     },
//     {
//       label: "Profit Margin",
//       value: percent(summary.profitMargin),
//     },
//   ];

//   return (
//     <ScrollView
//       style={styles.container}
//       contentContainerStyle={styles.content}
//       showsVerticalScrollIndicator={false}
//     >
//       {/* HEADER */}

//       <View style={styles.header}>
//         <Text style={styles.eyebrow}>BUSINESS PERFORMANCE</Text>
//         <Text style={styles.title}>Reports / Sales & Payments</Text>
//         <Text style={styles.periodText}>
//           {start} → {end}
//         </Text>
//       </View>

//       {/* DATE FILTER */}

//       <View style={styles.panel}>
//         <Text style={styles.panelTitle}>Report Period</Text>

//         <Text style={styles.fieldLabel}>START DATE (YYYY-MM-DD)</Text>
//         <TextInput
//           style={styles.dateInput}
//           value={start}
//           onChangeText={setStart}
//           placeholder="YYYY-MM-DD"
//           placeholderTextColor={COLORS.muted}
//           keyboardType="numbers-and-punctuation"
//           maxLength={10}
//         />

//         <Text style={styles.fieldLabel}>END DATE (YYYY-MM-DD)</Text>
//         <TextInput
//           style={styles.dateInput}
//           value={end}
//           onChangeText={setEnd}
//           placeholder="YYYY-MM-DD"
//           placeholderTextColor={COLORS.muted}
//           keyboardType="numbers-and-punctuation"
//           maxLength={10}
//         />

//         <View style={styles.filterActions}>
//           <TouchableOpacity
//             style={[
//               styles.todayButton,
//               isTodaySelected && styles.todayButtonActive,
//             ]}
//             onPress={handleToday}
//             disabled={loading}
//           >
//             <Text
//               style={[
//                 styles.todayButtonText,
//                 isTodaySelected && styles.todayButtonTextActive,
//               ]}
//             >
//               Today
//             </Text>
//           </TouchableOpacity>

//           <TouchableOpacity
//             style={styles.refreshButton}
//             onPress={() => loadSummary(start, end)}
//             disabled={loading}
//           >
//             {loading ? (
//               <ActivityIndicator color="#fff" size="small" />
//             ) : (
//               <Text style={styles.refreshButtonText}>Refresh Report</Text>
//             )}
//           </TouchableOpacity>
//         </View>

//         {lastUpdated && (
//           <Text style={styles.updatedText}>
//             Last updated: {lastUpdated.toLocaleString("en-IN")}
//           </Text>
//         )}
//       </View>

//       {loading && (
//         <View style={styles.loadingBanner}>
//           <ActivityIndicator color={COLORS.chili} />
//           <Text style={styles.loadingText}>Updating report...</Text>
//         </View>
//       )}

//       {/* SALES OVERVIEW */}

//       <Section title="Sales Overview">
//         <View style={styles.metricGrid}>
//           {reportCards.map((card) => (
//             <MetricCard
//               key={card.key}
//               label={card.label}
//               value={card.value}
//               color={card.color}
//             />
//           ))}
//         </View>
//       </Section>

//       {/* PAYMENTS */}

//       <Section title="Payments & Collections">
//         <View style={styles.metricGrid}>
//           <MetricCard
//             label="Cash Collected"
//             value={money(summary.cashCollected)}
//             color={COLORS.herb}
//           />

//           <MetricCard
//             label="Online Collected"
//             value={money(summary.onlineCollected)}
//             color={COLORS.blue}
//           />

//           <MetricCard
//             label="Total Collected"
//             value={money(summary.totalCollected)}
//             color={COLORS.herbDark}
//           />

//           <MetricCard
//             label="Outstanding Balance"
//             value={money(summary.outstandingAmount)}
//             color={COLORS.chili}
//           />
//         </View>
//       </Section>

//       {/* COLLECTION BREAKDOWN */}

//       <Section title="Collection Breakdown">
//         <View style={styles.panel}>
//           <Text style={styles.panelSubtitle}>
//             Cash and online collection percentages
//           </Text>

//           <View style={styles.paymentBar}>
//             <View
//               style={[
//                 styles.cashBar,
//                 { width: `${Math.min(100, cashPercentage)}%` },
//               ]}
//             />
//             <View
//               style={[
//                 styles.onlineBar,
//                 { width: `${Math.min(100, onlinePercentage)}%` },
//               ]}
//             />
//           </View>

//           <View style={styles.legendRow}>
//             <View style={styles.legendLeft}>
//               <View
//                 style={[styles.legendDot, { backgroundColor: COLORS.herb }]}
//               />
//               <Text style={styles.legendLabel}>Cash</Text>
//             </View>
//             <Text style={styles.legendValue}>
//               {money(summary.cashCollected)}
//             </Text>
//           </View>

//           <View style={styles.legendRow}>
//             <View style={styles.legendLeft}>
//               <View
//                 style={[styles.legendDot, { backgroundColor: COLORS.blue }]}
//               />
//               <Text style={styles.legendLabel}>Online</Text>
//             </View>
//             <Text style={styles.legendValue}>
//               {money(summary.onlineCollected)}
//             </Text>
//           </View>

//           <Text style={styles.note}>
//             Collection percentages are calculated from the cash and online
//             amounts recorded on orders.
//           </Text>
//         </View>
//       </Section>

//       {/* SALES BY CHANNEL */}

//       <Section title="Sales by Order Channel">
//         <View style={styles.panel}>
//           {channels.map((channel) => (
//             <View key={channel.key} style={styles.channelCard}>
//               <View style={styles.channelHeader}>
//                 <Text style={styles.channelName}>
//                   {channel.icon} {channel.label}
//                 </Text>
//                 <Text style={styles.channelSales}>
//                   {money(channel.data.sales)}
//                 </Text>
//               </View>

//               <View style={styles.channelDetailRow}>
//                 <Text style={styles.channelDetailLabel}>Cash</Text>
//                 <Text style={styles.channelDetailValue}>
//                   {money(channel.data.cash)}
//                 </Text>
//               </View>

//               <View style={styles.channelDetailRow}>
//                 <Text style={styles.channelDetailLabel}>Online</Text>
//                 <Text style={styles.channelDetailValue}>
//                   {money(channel.data.online)}
//                 </Text>
//               </View>

//               <View style={styles.channelDetailRow}>
//                 <Text style={styles.channelDetailLabel}>Orders</Text>
//                 <Text style={styles.channelDetailValue}>
//                   {channel.data.orderCount}
//                 </Text>
//               </View>
//             </View>
//           ))}

//           <View style={styles.totalRow}>
//             <Text style={styles.totalLabel}>Total Sales</Text>
//             <Text style={styles.totalValue}>{money(totalSales)}</Text>
//           </View>

//           <Text style={styles.note}>
//             Channel sales are calculated from final order totals after
//             discounts. Cash and online show the amounts recorded against each
//             channel.
//           </Text>
//         </View>
//       </Section>

//       {/* CHANNEL COMPARISON */}

//       <Section title="Channel Sales Comparison">
//         <View style={styles.panel}>
//           {channels.map((channel) => {
//             const width =
//               (getNumber(channel.data.sales) / maxChannelSales) * 100;

//             return (
//               <View key={channel.key} style={styles.chartRow}>
//                 <View style={styles.chartLabelRow}>
//                   <Text style={styles.chartLabel}>
//                     {channel.icon} {channel.label}
//                   </Text>
//                   <Text style={styles.chartValue}>
//                     {money(channel.data.sales)}
//                   </Text>
//                 </View>

//                 <View style={styles.chartTrack}>
//                   <View
//                     style={[
//                       styles.chartFill,
//                       {
//                         width: `${width}%`,
//                         backgroundColor: channel.color,
//                       },
//                     ]}
//                   />
//                 </View>
//               </View>
//             );
//           })}
//         </View>
//       </Section>

//       {/* ORDER TYPE */}

//       <Section title="Order Type Breakdown">
//         <View style={styles.metricGrid}>
//           <MetricCard
//             label="Dine In Sales"
//             value={money(summary.dineInSales)}
//             color={COLORS.chili}
//           />

//           <MetricCard
//             label="Takeaway Sales"
//             value={money(summary.takeawaySales)}
//             color={COLORS.blue}
//           />
//         </View>
//       </Section>

//       {/* PROFIT AND COST */}

//       <Section title="Profit & Cost Analysis">
//         <View style={styles.panel}>
//           {profitLines.map((line, index) => (
//             <View
//               key={line.label}
//               style={[
//                 styles.profitLine,
//                 index === profitLines.length - 1 && styles.profitLastLine,
//               ]}
//             >
//               <Text style={styles.profitLabel}>{line.label}</Text>
//               <Text
//                 style={[
//                   styles.profitValue,
//                   line.color ? { color: line.color } : null,
//                 ]}
//               >
//                 {line.value}
//               </Text>
//             </View>
//           ))}

//           <Text style={styles.note}>
//             Profit currently uses selected-period net sales and cost of goods,
//             minus all-time expenses. It is not a date-matched profit figure
//             until expense dates are included in the backend report.
//           </Text>
//         </View>
//       </Section>

//       <Text style={styles.footer}>
//         Report period: {start} → {end}
//       </Text>
//     </ScrollView>
//   );
// }

// const styles = StyleSheet.create({
//   container: {
//     flex: 1,
//     backgroundColor: COLORS.background,
//   },
//   content: {
//     padding: 16,
//     paddingBottom: 40,
//   },
//   header: {
//     marginBottom: 20,
//   },
//   eyebrow: {
//     color: COLORS.chili,
//     fontSize: 10,
//     fontWeight: "900",
//     letterSpacing: 2,
//   },
//   title: {
//     color: COLORS.ink,
//     fontSize: 25,
//     fontWeight: "900",
//     marginTop: 6,
//   },
//   periodText: {
//     color: COLORS.stone,
//     fontSize: 11,
//     marginTop: 8,
//   },
//   panel: {
//     backgroundColor: COLORS.paper,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     borderRadius: 12,
//     padding: 16,
//     marginBottom: 16,
//   },
//   panelTitle: {
//     color: COLORS.ink,
//     fontSize: 16,
//     fontWeight: "900",
//     marginBottom: 12,
//   },
//   panelSubtitle: {
//     color: COLORS.stone,
//     fontSize: 12,
//   },
//   fieldLabel: {
//     color: COLORS.stone,
//     fontSize: 10,
//     fontWeight: "800",
//     marginTop: 12,
//     marginBottom: 6,
//   },
//   dateInput: {
//     height: 46,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     borderRadius: 8,
//     backgroundColor: "#fbf9f4",
//     color: COLORS.ink,
//     paddingHorizontal: 12,
//     fontSize: 15,
//   },
//   filterActions: {
//     flexDirection: "row",
//     gap: 10,
//     marginTop: 16,
//   },
//   todayButton: {
//     flex: 1,
//     height: 46,
//     borderRadius: 8,
//     borderWidth: 1.5,
//     borderColor: COLORS.herb,
//     backgroundColor: "#fff",
//     alignItems: "center",
//     justifyContent: "center",
//   },
//   todayButtonActive: {
//     backgroundColor: COLORS.herb,
//   },
//   todayButtonText: {
//     color: COLORS.herbDark,
//     fontSize: 12,
//     fontWeight: "800",
//   },
//   todayButtonTextActive: {
//     color: "#fff",
//   },
//   refreshButton: {
//     flex: 1.5,
//     height: 46,
//     borderRadius: 8,
//     backgroundColor: COLORS.chili,
//     alignItems: "center",
//     justifyContent: "center",
//   },
//   refreshButtonText: {
//     color: "#fff",
//     fontSize: 12,
//     fontWeight: "800",
//   },
//   updatedText: {
//     color: COLORS.muted,
//     fontSize: 10,
//     marginTop: 12,
//   },
//   loadingBanner: {
//     flexDirection: "row",
//     alignItems: "center",
//     gap: 10,
//     padding: 12,
//     backgroundColor: COLORS.paper,
//     borderRadius: 8,
//     marginBottom: 16,
//   },
//   loadingText: {
//     color: COLORS.stone,
//     fontSize: 12,
//   },
//   section: {
//     marginBottom: 18,
//   },
//   sectionTitle: {
//     color: COLORS.ink,
//     fontSize: 19,
//     fontWeight: "900",
//     marginBottom: 12,
//   },
//   metricGrid: {
//     flexDirection: "row",
//     flexWrap: "wrap",
//     gap: 10,
//   },
//   metricCard: {
//     width: "48%",
//     flexGrow: 1,
//     minWidth: 135,
//     backgroundColor: COLORS.paper,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     borderRadius: 12,
//     padding: 14,
//     overflow: "hidden",
//   },
//   metricAccent: {
//     height: 4,
//     marginHorizontal: -14,
//     marginTop: -14,
//     marginBottom: 12,
//   },
//   metricLabel: {
//     color: COLORS.stone,
//     fontSize: 10,
//     fontWeight: "800",
//     textTransform: "uppercase",
//   },
//   metricValue: {
//     fontSize: 19,
//     fontWeight: "900",
//     marginTop: 10,
//   },
//   metricSubtitle: {
//     color: COLORS.muted,
//     fontSize: 10,
//     marginTop: 4,
//   },
//   paymentBar: {
//     flexDirection: "row",
//     height: 14,
//     borderRadius: 20,
//     overflow: "hidden",
//     backgroundColor: COLORS.background,
//     marginVertical: 18,
//   },
//   cashBar: {
//     height: "100%",
//     backgroundColor: COLORS.herb,
//   },
//   onlineBar: {
//     height: "100%",
//     backgroundColor: COLORS.blue,
//   },
//   legendRow: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     marginVertical: 9,
//   },
//   legendLeft: {
//     flexDirection: "row",
//     alignItems: "center",
//     gap: 9,
//   },
//   legendDot: {
//     width: 9,
//     height: 9,
//     borderRadius: 5,
//   },
//   legendLabel: {
//     color: COLORS.ink,
//     fontSize: 13,
//   },
//   legendValue: {
//     color: COLORS.ink,
//     fontSize: 13,
//     fontWeight: "800",
//   },
//   channelCard: {
//     borderBottomWidth: 1,
//     borderBottomColor: COLORS.line,
//     paddingVertical: 12,
//   },
//   channelHeader: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     alignItems: "center",
//     gap: 8,
//     marginBottom: 10,
//   },
//   channelName: {
//     color: COLORS.ink,
//     fontSize: 14,
//     fontWeight: "800",
//   },
//   channelSales: {
//     color: COLORS.herbDark,
//     fontSize: 14,
//     fontWeight: "900",
//   },
//   channelDetailRow: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     marginTop: 6,
//   },
//   channelDetailLabel: {
//     color: COLORS.stone,
//     fontSize: 12,
//   },
//   channelDetailValue: {
//     color: COLORS.ink,
//     fontSize: 12,
//     fontWeight: "700",
//   },
//   totalRow: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     paddingTop: 15,
//   },
//   totalLabel: {
//     color: COLORS.ink,
//     fontWeight: "900",
//     fontSize: 14,
//   },
//   totalValue: {
//     color: COLORS.herbDark,
//     fontWeight: "900",
//     fontSize: 14,
//   },
//   note: {
//     color: COLORS.stone,
//     fontSize: 11,
//     lineHeight: 17,
//     marginTop: 15,
//   },
//   chartRow: {
//     marginBottom: 18,
//   },
//   chartLabelRow: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     gap: 10,
//     marginBottom: 8,
//   },
//   chartLabel: {
//     color: COLORS.ink,
//     fontSize: 12,
//     fontWeight: "700",
//     flex: 1,
//   },
//   chartValue: {
//     color: COLORS.ink,
//     fontSize: 12,
//     fontWeight: "800",
//   },
//   chartTrack: {
//     height: 12,
//     width: "100%",
//     borderRadius: 20,
//     backgroundColor: COLORS.background,
//     overflow: "hidden",
//   },
//   chartFill: {
//     height: "100%",
//     borderRadius: 20,
//   },
//   profitLine: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     alignItems: "center",
//     gap: 12,
//     borderBottomWidth: 1,
//     borderBottomColor: COLORS.line,
//     paddingVertical: 13,
//   },
//   profitLastLine: {
//     borderBottomWidth: 0,
//   },
//   profitLabel: {
//     color: COLORS.ink,
//     fontSize: 12,
//     flex: 1,
//   },
//   profitValue: {
//     color: COLORS.ink,
//     fontSize: 13,
//     fontWeight: "800",
//   },
//   footer: {
//     color: COLORS.stone,
//     fontSize: 10,
//     marginTop: 3,
//   },
// });
