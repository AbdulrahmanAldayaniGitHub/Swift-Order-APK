import {
  CalendarDays,
  DollarSign,
  Star,
  TrendingUp,
} from "lucide-react-native";
import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  ActivityIndicator,
  LayoutChangeEvent,
  PanResponder,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import Svg, {
  Circle,
  Defs,
  Line,
  LinearGradient,
  Path,
  Rect,
  Stop,
  Text as SvgText,
} from "react-native-svg";
import { getDashboardData, getMonthlySales } from "../apis/api";

// ======================================================
// THEME
// ======================================================

const COLORS = {
  background: "#FBF9F4",
  card: "#FFFDF8",
  ink: "#1C1A17",
  muted: "#777064",
  line: "#E8E0D2",
  accent: "#FFB319",
  orange: "#E4572E",
  green: "#23845B",
  blue: "#3978C6",
};

const TABLET_BREAKPOINT = 768;

// ======================================================
// TYPES
// ======================================================

interface DashboardMetrics {
  todaysSales: number;
  yearlySales: number;
}

interface MonthlySale {
  month: string;
  sales: number;
}

// ======================================================
// HELPERS
// ======================================================

const formatCurrency = (value: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 0,
  }).format(value || 0);

const formatAxisCurrency = (value: number) => {
  if (value >= 10000000) return `₹${(value / 10000000).toFixed(1)}Cr`;
  if (value >= 100000) return `₹${(value / 100000).toFixed(1)}L`;
  if (value >= 1000) return `₹${(value / 1000).toFixed(0)}k`;
  return `₹${Math.round(value)}`;
};

// Picks a "nice" step (1, 2, 2.5, 5, 10 x 10^n) so the Y axis reads cleanly
const niceStep = (raw: number) => {
  if (raw <= 0) return 25;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / pow;
  const nice =
    norm <= 1 ? 1 : norm <= 2 ? 2 : norm <= 2.5 ? 2.5 : norm <= 5 ? 5 : 10;
  return nice * pow;
};

// ======================================================
// METRIC CARD
// ======================================================

interface MetricCardProps {
  title: string;
  value: string;
  icon: React.ReactNode;
  iconColor: string;
  description: string;
  isTablet: boolean;
}

function MetricCard({
  title,
  value,
  icon,
  iconColor,
  description,
  isTablet,
}: MetricCardProps) {
  return (
    <View style={[styles.metricCard, isTablet && styles.metricCardTablet]}>
      <View style={styles.metricTop}>
        <Text style={styles.metricTitle}>{title}</Text>
        <View
          style={[styles.metricIcon, { backgroundColor: `${iconColor}15` }]}
        >
          {icon}
        </View>
      </View>

      <Text
        style={[styles.metricAmount, isTablet && styles.metricAmountTablet]}
        numberOfLines={1}
        adjustsFontSizeToFit
      >
        {value}
      </Text>

      <Text style={styles.metricDescription}>{description}</Text>
      <View style={styles.metricBottomLine} />
    </View>
  );
}

// ======================================================
// MONTHLY SALES CHART (touch + drag)
// ======================================================

interface SalesChartProps {
  data: MonthlySale[];
  height: number;
  selectedIndex: number | null;
  onSelect: (index: number) => void;
  onInteractionChange: (active: boolean) => void;
  isTablet: boolean;
}

function MonthlySalesChart({
  data,
  height,
  selectedIndex,
  onSelect,
  onInteractionChange,
  isTablet,
}: SalesChartProps) {
  // Measure the real container width (works for phones, tablets, rotation, split view)
  const [width, setWidth] = useState(0);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = Math.floor(e.nativeEvent.layout.width);
    if (w !== width) setWidth(w);
  };

  const padding = {
    left: isTablet ? 64 : 52,
    right: 16,
    top: 24,
    bottom: 34,
  };

  const graphWidth = Math.max(width - padding.left - padding.right, 1);
  const graphHeight = height - padding.top - padding.bottom;

  const { max: yMax, ticks } = useMemo(() => {
    const top = Math.max(...data.map((d) => d.sales), 0);
    const step = niceStep(top / 4);
    const max = step * 4;
    return { max, ticks: [0, 1, 2, 3, 4].map((i) => max - step * i) };
  }, [data]);

  const points = useMemo(
    () =>
      data.map((item, index) => ({
        ...item,
        x:
          padding.left +
          (data.length <= 1
            ? graphWidth / 2
            : (index / (data.length - 1)) * graphWidth),
        y: padding.top + graphHeight - (item.sales / yMax) * graphHeight,
      })),
    [data, graphWidth, graphHeight, yMax, padding.left, padding.top],
  );

  const linePath = points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`)
    .join(" ");

  const baseY = padding.top + graphHeight;
  const areaPath =
    points.length > 1
      ? `${linePath} L ${points[points.length - 1].x} ${baseY} L ${points[0].x} ${baseY} Z`
      : "";

  // Always-fresh picker so the PanResponder (created once) never uses stale points
  const pickRef = useRef<(x: number) => void>(() => {});
  pickRef.current = (touchX: number) => {
    if (!points.length) return;
    let nearest = 0;
    let best = Infinity;
    points.forEach((p, i) => {
      const d = Math.abs(p.x - touchX);
      if (d < best) {
        best = d;
        nearest = i;
      }
    });
    onSelect(nearest);
  };

  const interactionRef = useRef(onInteractionChange);
  interactionRef.current = onInteractionChange;

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      // Keep the gesture so the parent ScrollView doesn't steal the drag
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        interactionRef.current(true);
        pickRef.current(e.nativeEvent.locationX);
      },
      onPanResponderMove: (e) => pickRef.current(e.nativeEvent.locationX),
      onPanResponderRelease: () => interactionRef.current(false),
      onPanResponderTerminate: () => interactionRef.current(false),
    }),
  ).current;

  const selected = selectedIndex !== null ? points[selectedIndex] : null;

  // Tooltip drawn inside the chart, clamped so it never goes off-screen
  const tipW = isTablet ? 130 : 112;
  const tipH = 44;
  const tipX = selected
    ? Math.min(Math.max(selected.x - tipW / 2, 4), width - tipW - 4)
    : 0;
  const tipY = selected
    ? selected.y - tipH - 14 < 2
      ? selected.y + 14
      : selected.y - tipH - 14
    : 0;

  if (data.length === 0) {
    return (
      <View style={[styles.emptyChart, { height }]}>
        <TrendingUp size={35} color={COLORS.muted} />
        <Text style={styles.emptyTitle}>No sales data available</Text>
        <Text style={styles.emptySubtitle}>
          Monthly sales will appear here when available.
        </Text>
      </View>
    );
  }

  return (
    <View
      style={{ width: "100%", height }}
      onLayout={onLayout}
      {...panResponder.panHandlers}
      accessible
      accessibilityLabel="Monthly sales chart. Touch or drag to see sales for each month."
    >
      {width > 0 && (
        // pointerEvents none => the wrapper View receives touches, so locationX is always chart-relative
        <Svg width={width} height={height} pointerEvents="none">
          <Defs>
            <LinearGradient id="areaFill" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={COLORS.accent} stopOpacity="0.35" />
              <Stop offset="1" stopColor={COLORS.accent} stopOpacity="0.02" />
            </LinearGradient>
          </Defs>

          {/* Grid + Y labels */}
          {ticks.map((value, i) => {
            const y = padding.top + (graphHeight / 4) * i;
            return (
              <React.Fragment key={i}>
                <Line
                  x1={padding.left}
                  y1={y}
                  x2={width - padding.right}
                  y2={y}
                  stroke={COLORS.line}
                  strokeWidth={1}
                  strokeDasharray="4 4"
                />
                <SvgText
                  x={padding.left - 8}
                  y={y + 4}
                  fontSize={isTablet ? 12 : 10}
                  fill={COLORS.muted}
                  textAnchor="end"
                >
                  {formatAxisCurrency(value)}
                </SvgText>
              </React.Fragment>
            );
          })}

          {/* Area + line */}
          {areaPath !== "" && <Path d={areaPath} fill="url(#areaFill)" />}
          {points.length > 1 && (
            <Path
              d={linePath}
              stroke={COLORS.accent}
              strokeWidth={3}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          )}

          {/* Selection guide line */}
          {selected && (
            <Line
              x1={selected.x}
              y1={padding.top}
              x2={selected.x}
              y2={baseY}
              stroke={COLORS.orange}
              strokeWidth={1}
              strokeDasharray="4 4"
            />
          )}

          {/* Points + month labels */}
          {points.map((p, i) => {
            const isSel = selectedIndex === i;
            // Skip some labels on narrow screens when there are many months
            const showLabel =
              isTablet || points.length <= 8 || i % 2 === 0 || isSel;
            return (
              <React.Fragment key={`${p.month}-${i}`}>
                <Circle
                  cx={p.x}
                  cy={p.y}
                  r={isSel ? 8 : 5}
                  fill={isSel ? COLORS.orange : COLORS.card}
                  stroke={COLORS.orange}
                  strokeWidth={2.5}
                />
                {showLabel && (
                  <SvgText
                    x={p.x}
                    y={height - 10}
                    fontSize={isTablet ? 12 : 10}
                    fill={isSel ? COLORS.orange : COLORS.muted}
                    textAnchor="middle"
                    fontWeight={isSel ? "bold" : "normal"}
                  >
                    {p.month.substring(0, 3)}
                  </SvgText>
                )}
              </React.Fragment>
            );
          })}

          {/* Tooltip */}
          {selected && (
            <>
              <Rect
                x={tipX}
                y={tipY}
                width={tipW}
                height={tipH}
                rx={10}
                fill={COLORS.ink}
              />
              <SvgText
                x={tipX + tipW / 2}
                y={tipY + 17}
                fontSize={11}
                fill="#D9D2C3"
                textAnchor="middle"
              >
                {selected.month}
              </SvgText>
              <SvgText
                x={tipX + tipW / 2}
                y={tipY + 35}
                fontSize={14}
                fontWeight="bold"
                fill="#FFFFFF"
                textAnchor="middle"
              >
                {formatCurrency(selected.sales)}
              </SvgText>
            </>
          )}
        </Svg>
      )}
    </View>
  );
}

// ======================================================
// ANALYTICS DASHBOARD
// ======================================================

export default function AnalyticsDashboard() {
  const { width } = useWindowDimensions();
  const isTablet = width >= TABLET_BREAKPOINT;

  const [metrics, setMetrics] = useState<DashboardMetrics>({
    todaysSales: 0,
    yearlySales: 0,
  });
  const [monthlySales, setMonthlySales] = useState<MonthlySale[]>([]);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  // Disable page scroll while the finger is on the chart
  const [chartTouching, setChartTouching] = useState(false);

  const chipsRef = useRef<ScrollView>(null);

  // ====================================================
  // FETCH
  // ====================================================

  const fetchDashboard = useCallback(async (showLoader = true) => {
    try {
      if (showLoader) setLoading(true);
      setErrorMessage("");

      const [dashboardResponse, monthlyResponse] = await Promise.all([
        getDashboardData(),
        getMonthlySales(),
      ]);

      setMetrics({
        todaysSales: Number(dashboardResponse?.totalSalesToday) || 0,
        yearlySales: Number(dashboardResponse?.totalSalesYear) || 0,
      });

      const list: MonthlySale[] = Array.isArray(monthlyResponse)
        ? monthlyResponse.map((item: any) => ({
            month: String(item?.month ?? ""),
            sales: Number(item?.sales) || 0,
          }))
        : [];

      setMonthlySales(list);
      // Preselect the latest month so details are visible right away
      setSelectedIndex(list.length ? list.length - 1 : null);
    } catch (error: any) {
      console.error(
        "Error fetching analytics dashboard:",
        error?.response?.data || error?.message || error,
      );
      setErrorMessage(
        error?.response?.data?.message ||
          "Unable to load analytics. Please try again.",
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    fetchDashboard();
  }, [fetchDashboard]);

  const handleRefresh = async () => {
    setRefreshing(true);
    await fetchDashboard(false);
  };

  // ====================================================
  // DERIVED STATS
  // ====================================================

  const stats = useMemo(() => {
    if (!monthlySales.length)
      return { total: 0, average: 0, best: null as MonthlySale | null };
    const total = monthlySales.reduce((s, m) => s + m.sales, 0);
    const best = monthlySales.reduce((a, b) => (b.sales > a.sales ? b : a));
    return { total, average: total / monthlySales.length, best };
  }, [monthlySales]);

  const selected = selectedIndex !== null ? monthlySales[selectedIndex] : null;
  const previous =
    selectedIndex !== null && selectedIndex > 0
      ? monthlySales[selectedIndex - 1]
      : null;

  const change =
    selected && previous && previous.sales > 0
      ? ((selected.sales - previous.sales) / previous.sales) * 100
      : null;

  const handleSelect = useCallback((index: number) => {
    setSelectedIndex(index);
  }, []);

  // Keep the chip row scrolled to the selected month
  useEffect(() => {
    if (selectedIndex === null) return;
    chipsRef.current?.scrollTo({
      x: Math.max(selectedIndex * 74 - 120, 0),
      animated: true,
    });
  }, [selectedIndex]);

  // ====================================================
  // LOADING
  // ====================================================

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={COLORS.orange} />
        <Text style={styles.loadingText}>Loading analytics...</Text>
      </View>
    );
  }

  // ====================================================
  // MAIN UI
  // ====================================================

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={[styles.content, isTablet && styles.contentTablet]}
      scrollEnabled={!chartTouching}
      showsVerticalScrollIndicator={false}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={handleRefresh}
          tintColor={COLORS.orange}
          colors={[COLORS.orange]}
        />
      }
    >
      <View style={styles.inner}>
        {/* HEADER */}
        <View style={styles.header}>
          <View>
            <Text style={[styles.heading, isTablet && styles.headingTablet]}>
              Analytics Dashboard
            </Text>
            <Text style={styles.subheading}>
              Monitor your restaurant performance
            </Text>
          </View>
          <View style={styles.headerIcon}>
            <TrendingUp size={22} color={COLORS.orange} />
          </View>
        </View>

        {!!errorMessage && (
          <View style={styles.errorBox}>
            <Text style={styles.errorText}>{errorMessage}</Text>
          </View>
        )}

        {/* METRIC CARDS: stacked on phone, one row on tablet */}
        <View
          style={[styles.metricsGrid, isTablet && styles.metricsGridTablet]}
        >
          <MetricCard
            title="Today's Sales"
            value={formatCurrency(metrics.todaysSales)}
            icon={<DollarSign size={23} color={COLORS.green} />}
            iconColor={COLORS.green}
            description="Total sales for today"
            isTablet={isTablet}
          />
          <MetricCard
            title="Yearly Sales"
            value={formatCurrency(metrics.yearlySales)}
            icon={<CalendarDays size={22} color={COLORS.blue} />}
            iconColor={COLORS.blue}
            description="Total sales this year"
            isTablet={isTablet}
          />
          <MetricCard
            title="Best Month"
            value={stats.best ? formatCurrency(stats.best.sales) : "—"}
            icon={<Star size={22} color={COLORS.orange} />}
            iconColor={COLORS.orange}
            description={stats.best ? stats.best.month : "No data yet"}
            isTablet={isTablet}
          />
        </View>

        {/* MONTHLY SALES */}
        <View style={styles.chartCard}>
          <View style={styles.chartHeader}>
            <View>
              <Text style={styles.chartTitle}>Monthly Sales Trend</Text>
              <Text style={styles.chartSubtitle}>
                Touch or drag on the graph to see each month
              </Text>
            </View>
            <View style={styles.chartBadge}>
              <TrendingUp size={16} color={COLORS.green} />
            </View>
          </View>

          <MonthlySalesChart
            data={monthlySales}
            height={isTablet ? 340 : 240}
            selectedIndex={selectedIndex}
            onSelect={handleSelect}
            onInteractionChange={setChartTouching}
            isTablet={isTablet}
          />

          {/* Month chips: big tap targets as an alternative to dragging */}
          {monthlySales.length > 0 && (
            <ScrollView
              ref={chipsRef}
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}
            >
              {monthlySales.map((m, i) => {
                const active = i === selectedIndex;
                return (
                  <Pressable
                    key={`${m.month}-${i}`}
                    onPress={() => setSelectedIndex(i)}
                    style={[styles.chip, active && styles.chipActive]}
                    accessibilityRole="button"
                    accessibilityLabel={`${m.month}, ${formatCurrency(m.sales)}`}
                  >
                    <Text
                      style={[styles.chipText, active && styles.chipTextActive]}
                    >
                      {m.month.substring(0, 3)}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          )}

          {/* Selected month detail */}
          {selected && (
            <View style={styles.selectedSalesBox}>
              <View style={styles.selectedLeft}>
                <Text style={styles.selectedSalesMonth}>{selected.month}</Text>
                <Text style={styles.selectedSalesAmount}>
                  {formatCurrency(selected.sales)}
                </Text>
              </View>

              {change !== null && (
                <View
                  style={[
                    styles.changePill,
                    { backgroundColor: change >= 0 ? "#E3F2EA" : "#FDE6DF" },
                  ]}
                >
                  <Text
                    style={[
                      styles.changeText,
                      { color: change >= 0 ? COLORS.green : COLORS.orange },
                    ]}
                  >
                    {change >= 0 ? "▲" : "▼"} {Math.abs(change).toFixed(1)}%
                  </Text>
                  <Text style={styles.changeHint}>vs previous month</Text>
                </View>
              )}
            </View>
          )}

          {/* Quick stats */}
          {monthlySales.length > 0 && (
            <View style={styles.statsRow}>
              <View style={styles.statBox}>
                <Text style={styles.statLabel}>Total</Text>
                <Text
                  style={styles.statValue}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {formatCurrency(stats.total)}
                </Text>
              </View>
              <View style={styles.statBox}>
                <Text style={styles.statLabel}>Avg / month</Text>
                <Text
                  style={styles.statValue}
                  numberOfLines={1}
                  adjustsFontSizeToFit
                >
                  {formatCurrency(stats.average)}
                </Text>
              </View>
            </View>
          )}
        </View>

        <Text style={styles.footer}>SwiftOrder Analytics</Text>
      </View>
    </ScrollView>
  );
}

// ======================================================
// STYLES
// ======================================================

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },

  content: { padding: 16, paddingBottom: 35 },
  contentTablet: { padding: 28, alignItems: "center" },
  inner: { width: "100%", maxWidth: 1100 },

  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 22,
  },
  heading: { fontSize: 23, fontWeight: "800", color: COLORS.ink },
  headingTablet: { fontSize: 30 },
  subheading: { fontSize: 12, color: COLORS.muted, marginTop: 5 },
  headerIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: "#FDECE6",
    alignItems: "center",
    justifyContent: "center",
  },

  metricsGrid: { gap: 14, marginBottom: 22 },
  metricsGridTablet: { flexDirection: "row", gap: 18, marginBottom: 26 },

  metricCard: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    padding: 19,
    borderWidth: 1,
    borderColor: COLORS.line,
    overflow: "hidden",
    position: "relative",
  },
  metricCardTablet: { flex: 1, padding: 24 },
  metricTop: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  metricTitle: { fontSize: 14, fontWeight: "600", color: COLORS.muted },
  metricIcon: {
    width: 42,
    height: 42,
    borderRadius: 13,
    alignItems: "center",
    justifyContent: "center",
  },
  metricAmount: {
    fontSize: 27,
    fontWeight: "800",
    color: COLORS.ink,
    marginTop: 15,
  },
  metricAmountTablet: { fontSize: 32 },
  metricDescription: { fontSize: 11, color: COLORS.muted, marginTop: 7 },
  metricBottomLine: {
    height: 4,
    backgroundColor: COLORS.accent,
    position: "absolute",
    bottom: 0,
    left: 0,
    right: 0,
  },

  chartCard: {
    backgroundColor: COLORS.card,
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: COLORS.line,
    marginBottom: 18,
  },
  chartHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 12,
  },
  chartTitle: { fontSize: 17, fontWeight: "800", color: COLORS.ink },
  chartSubtitle: { fontSize: 11, color: COLORS.muted, marginTop: 5 },
  chartBadge: {
    width: 35,
    height: 35,
    borderRadius: 11,
    backgroundColor: "#EAF3EE",
    alignItems: "center",
    justifyContent: "center",
  },

  // Month chips (min 44px touch height)
  chipsRow: { paddingVertical: 12, gap: 8 },
  chip: {
    minWidth: 64,
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.background,
    alignItems: "center",
    justifyContent: "center",
  },
  chipActive: { backgroundColor: COLORS.orange, borderColor: COLORS.orange },
  chipText: { fontSize: 13, fontWeight: "700", color: COLORS.muted },
  chipTextActive: { color: "#FFFFFF" },

  selectedSalesBox: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#FFF4DF",
    borderRadius: 12,
    padding: 14,
    borderWidth: 1,
    borderColor: "#F2D9A8",
  },
  selectedLeft: { flexShrink: 1 },
  selectedSalesMonth: { color: COLORS.muted, fontSize: 12, fontWeight: "700" },
  selectedSalesAmount: {
    color: COLORS.ink,
    fontSize: 23,
    fontWeight: "900",
    marginTop: 4,
  },
  changePill: {
    borderRadius: 10,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: "center",
  },
  changeText: { fontSize: 14, fontWeight: "800" },
  changeHint: { fontSize: 10, color: COLORS.muted, marginTop: 2 },

  statsRow: { flexDirection: "row", gap: 12, marginTop: 12 },
  statBox: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.line,
    padding: 12,
  },
  statLabel: { fontSize: 11, color: COLORS.muted },
  statValue: {
    fontSize: 16,
    fontWeight: "800",
    color: COLORS.ink,
    marginTop: 4,
  },

  emptyChart: { alignItems: "center", justifyContent: "center" },
  emptyTitle: {
    fontSize: 14,
    fontWeight: "700",
    color: COLORS.ink,
    marginTop: 12,
  },
  emptySubtitle: {
    fontSize: 11,
    color: COLORS.muted,
    marginTop: 5,
    textAlign: "center",
  },

  errorBox: {
    backgroundColor: "#FDECE6",
    borderColor: "#F3C3B0",
    borderWidth: 1,
    borderRadius: 10,
    padding: 12,
    marginBottom: 16,
  },
  errorText: { fontSize: 12, color: "#A12F1B" },

  loadingContainer: {
    flex: 1,
    minHeight: 300,
    backgroundColor: COLORS.background,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: { fontSize: 13, color: COLORS.muted, marginTop: 12 },

  footer: {
    fontSize: 10,
    color: COLORS.muted,
    textAlign: "center",
    marginTop: 8,
  },
});

// import { CalendarDays, DollarSign, TrendingUp } from "lucide-react-native";
// import React, { useCallback, useEffect, useMemo, useState } from "react";
// import {
//   ActivityIndicator,
//   RefreshControl,
//   ScrollView,
//   StyleSheet,
//   Text,
//   View,
//   useWindowDimensions,
// } from "react-native";
// import Svg, { Circle, Line, Path, Text as SvgText } from "react-native-svg";
// import { getDashboardData, getMonthlySales } from "../apis/api";

// // ======================================================
// // THEME
// // ======================================================

// const COLORS = {
//   background: "#FBF9F4",
//   card: "#FFFDF8",
//   ink: "#1C1A17",
//   muted: "#777064",
//   line: "#E8E0D2",
//   accent: "#FFB319",
//   orange: "#E4572E",
//   green: "#23845B",
//   blue: "#3978C6",
// };

// // ======================================================
// // TYPES
// // ======================================================

// interface DashboardMetrics {
//   todaysSales: number;
//   yearlySales: number;
// }

// interface MonthlySale {
//   month: string;
//   sales: number;
// }

// // ======================================================
// // HELPERS
// // ======================================================

// const formatCurrency = (value: number) => {
//   return new Intl.NumberFormat("en-IN", {
//     style: "currency",
//     currency: "INR",
//     maximumFractionDigits: 0,
//   }).format(value || 0);
// };

// const formatAxisCurrency = (value: number) => {
//   if (value >= 100000) {
//     return `₹${(value / 100000).toFixed(1)}L`;
//   }

//   if (value >= 1000) {
//     return `₹${(value / 1000).toFixed(0)}k`;
//   }

//   return `₹${Math.round(value)}`;
// };

// // ======================================================
// // METRIC CARD
// // ======================================================

// interface MetricCardProps {
//   title: string;
//   amount: number;
//   icon: React.ReactNode;
//   iconColor: string;
//   description: string;
// }

// function MetricCard({
//   title,
//   amount,
//   icon,
//   iconColor,
//   description,
// }: MetricCardProps) {
//   return (
//     <View style={styles.metricCard}>
//       <View style={styles.metricTop}>
//         <Text style={styles.metricTitle}>{title}</Text>

//         <View
//           style={[styles.metricIcon, { backgroundColor: `${iconColor}15` }]}
//         >
//           {icon}
//         </View>
//       </View>

//       <Text style={styles.metricAmount}>{formatCurrency(amount)}</Text>

//       <Text style={styles.metricDescription}>{description}</Text>

//       <View style={styles.metricBottomLine} />
//     </View>
//   );
// }

// // ======================================================
// // MONTHLY SALES CHART
// // ======================================================

// interface SalesChartProps {
//   data: MonthlySale[];
//   screenWidth: number;
// }

// function MonthlySalesChart({ data, screenWidth }: SalesChartProps) {
//   const chartWidth = Math.max(screenWidth - 64, 250);
//   const chartHeight = 230;

//   const leftPadding = 58;
//   const rightPadding = 15;
//   const topPadding = 20;
//   const bottomPadding = 38;

//   const graphWidth = chartWidth - leftPadding - rightPadding;
//   const graphHeight = chartHeight - topPadding - bottomPadding;

//   const [selectedIndex, setSelectedIndex] = useState<number | null>(null);

//   const chartData = useMemo(
//     () =>
//       data.map((item) => ({
//         month: String(item.month ?? ""),
//         sales: Number(item.sales) || 0,
//       })),
//     [data],
//   );

//   const maxSales = Math.max(...chartData.map((item) => item.sales), 100);
//   const roundedMax = Math.ceil(maxSales / 4) * 4 || 100;

//   const points = chartData.map((item, index) => {
//     const x =
//       leftPadding +
//       (chartData.length <= 1
//         ? graphWidth / 2
//         : (index / (chartData.length - 1)) * graphWidth);

//     const y =
//       topPadding + graphHeight - (item.sales / roundedMax) * graphHeight;

//     return { x, y, ...item };
//   });

//   const linePath = points
//     .map((point, index) => `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`)
//     .join(" ");

//   const selectNearestPoint = (touchX: number) => {
//     if (!points.length) return;

//     const graphX = Math.max(
//       leftPadding,
//       Math.min(chartWidth - rightPadding, touchX),
//     );

//     let nearestIndex = 0;
//     let nearestDistance = Infinity;

//     points.forEach((point, index) => {
//       const distance = Math.abs(point.x - graphX);

//       if (distance < nearestDistance) {
//         nearestDistance = distance;
//         nearestIndex = index;
//       }
//     });

//     setSelectedIndex(nearestIndex);
//   };

//   const selectedPoint = selectedIndex !== null ? points[selectedIndex] : null;

//   return (
//     <View style={styles.chartContainer}>
//       {data.length === 0 ? (
//         <View style={styles.emptyChart}>
//           <TrendingUp size={35} color={COLORS.muted} />
//           <Text style={styles.emptyTitle}>No sales data available</Text>
//           <Text style={styles.emptySubtitle}>
//             Monthly sales will appear here when available.
//           </Text>
//         </View>
//       ) : (
//         <>
//           <View
//             style={styles.chartTouchArea}
//             onStartShouldSetResponder={() => true}
//             onMoveShouldSetResponder={() => true}
//             onResponderGrant={(event) =>
//               selectNearestPoint(event.nativeEvent.locationX)
//             }
//             onResponderMove={(event) =>
//               selectNearestPoint(event.nativeEvent.locationX)
//             }
//           >
//             <Svg width={chartWidth} height={chartHeight}>
//               {[0, 1, 2, 3, 4].map((index) => {
//                 const y = topPadding + (graphHeight / 4) * index;
//                 const value = roundedMax - (roundedMax / 4) * index;

//                 return (
//                   <React.Fragment key={index}>
//                     <Line
//                       x1={leftPadding}
//                       y1={y}
//                       x2={chartWidth - rightPadding}
//                       y2={y}
//                       stroke={COLORS.line}
//                       strokeWidth={1}
//                       strokeDasharray="4 4"
//                     />

//                     <SvgText
//                       x={leftPadding - 8}
//                       y={y + 4}
//                       fontSize={10}
//                       fill={COLORS.muted}
//                       textAnchor="end"
//                     >
//                       {formatAxisCurrency(value)}
//                     </SvgText>
//                   </React.Fragment>
//                 );
//               })}

//               {points.length > 1 && (
//                 <Path
//                   d={linePath}
//                   stroke={COLORS.accent}
//                   strokeWidth={3}
//                   fill="none"
//                   strokeLinecap="round"
//                   strokeLinejoin="round"
//                 />
//               )}

//               {selectedPoint && (
//                 <Line
//                   x1={selectedPoint.x}
//                   y1={topPadding}
//                   x2={selectedPoint.x}
//                   y2={chartHeight - bottomPadding}
//                   stroke={COLORS.orange}
//                   strokeWidth={1}
//                   strokeDasharray="4 4"
//                 />
//               )}

//               {points.map((point, index) => {
//                 const selected = selectedIndex === index;

//                 return (
//                   <React.Fragment key={`${point.month}-${index}`}>
//                     <Circle
//                       cx={point.x}
//                       cy={point.y}
//                       r={selected ? 8 : 5}
//                       fill={selected ? COLORS.orange : COLORS.card}
//                       stroke={COLORS.orange}
//                       strokeWidth={2.5}
//                     />

//                     <SvgText
//                       x={point.x}
//                       y={chartHeight - 10}
//                       fontSize={10}
//                       fill={selected ? COLORS.orange : COLORS.muted}
//                       textAnchor="middle"
//                       fontWeight={selected ? "bold" : "normal"}
//                     >
//                       {point.month.substring(0, 3)}
//                     </SvgText>
//                   </React.Fragment>
//                 );
//               })}
//             </Svg>
//           </View>

//           <View style={styles.chartTouchHint}>
//             <Text style={styles.chartTouchHintText}>
//               Touch or drag on the graph to check monthly sales
//             </Text>
//           </View>

//           {selectedPoint && (
//             <View style={styles.selectedSalesBox}>
//               <Text style={styles.selectedSalesMonth}>
//                 {selectedPoint.month}
//               </Text>

//               <Text style={styles.selectedSalesAmount}>
//                 {formatCurrency(selectedPoint.sales)}
//               </Text>
//             </View>
//           )}
//         </>
//       )}
//     </View>
//   );
// }

// // ======================================================
// // ANALYTICS DASHBOARD
// // ======================================================

// export default function AnalyticsDashboard() {
//   const { width } = useWindowDimensions();

//   const [metrics, setMetrics] = useState<DashboardMetrics>({
//     todaysSales: 0,
//     yearlySales: 0,
//   });

//   const [monthlySales, setMonthlySales] = useState<MonthlySale[]>([]);

//   const [loading, setLoading] = useState(true);
//   const [refreshing, setRefreshing] = useState(false);
//   const [errorMessage, setErrorMessage] = useState("");

//   // ====================================================
//   // FETCH DASHBOARD DATA
//   // ====================================================

//   const fetchDashboard = useCallback(async (showLoader = true) => {
//     try {
//       if (showLoader) {
//         setLoading(true);
//       }

//       setErrorMessage("");

//       const [dashboardResponse, monthlyResponse] = await Promise.all([
//         getDashboardData(),
//         getMonthlySales(),
//       ]);

//       setMetrics({
//         todaysSales: Number(dashboardResponse?.totalSalesToday) || 0,
//         yearlySales: Number(dashboardResponse?.totalSalesYear) || 0,
//       });

//       setMonthlySales(
//         Array.isArray(monthlyResponse)
//           ? monthlyResponse.map((item: any) => ({
//               month: String(item?.month ?? ""),
//               sales: Number(item?.sales) || 0,
//             }))
//           : [],
//       );
//     } catch (error: any) {
//       console.error(
//         "Error fetching analytics dashboard:",
//         error?.response?.data || error?.message || error,
//       );

//       setErrorMessage(
//         error?.response?.data?.message ||
//           "Unable to load analytics. Please try again.",
//       );
//     } finally {
//       setLoading(false);
//       setRefreshing(false);
//     }
//   }, []);

//   useEffect(() => {
//     fetchDashboard();
//   }, [fetchDashboard]);

//   // ====================================================
//   // REFRESH
//   // ====================================================

//   const handleRefresh = async () => {
//     setRefreshing(true);
//     await fetchDashboard(false);
//   };

//   // ====================================================
//   // LOADING
//   // ====================================================

//   if (loading) {
//     return (
//       <View style={styles.loadingContainer}>
//         <ActivityIndicator size="large" color={COLORS.orange} />
//         <Text style={styles.loadingText}>Loading analytics...</Text>
//       </View>
//     );
//   }

//   // ====================================================
//   // MAIN UI
//   // ====================================================

//   return (
//     <ScrollView
//       style={styles.container}
//       contentContainerStyle={styles.content}
//       showsVerticalScrollIndicator={false}
//       refreshControl={
//         <RefreshControl
//           refreshing={refreshing}
//           onRefresh={handleRefresh}
//           tintColor={COLORS.orange}
//           colors={[COLORS.orange]}
//         />
//       }
//     >
//       {/* HEADER */}
//       <View style={styles.header}>
//         <View>
//           <Text style={styles.heading}>Analytics Dashboard</Text>
//           <Text style={styles.subheading}>
//             Monitor your restaurant performance
//           </Text>
//         </View>

//         <View style={styles.headerIcon}>
//           <TrendingUp size={22} color={COLORS.orange} />
//         </View>
//       </View>

//       {/* ERROR MESSAGE */}
//       {!!errorMessage && (
//         <View style={styles.errorBox}>
//           <Text style={styles.errorText}>{errorMessage}</Text>
//         </View>
//       )}

//       {/* METRIC CARDS */}
//       <View style={styles.metricsGrid}>
//         <MetricCard
//           title="Today's Sales"
//           amount={metrics.todaysSales}
//           icon={<DollarSign size={23} color={COLORS.green} />}
//           iconColor={COLORS.green}
//           description="Total sales for today"
//         />

//         <MetricCard
//           title="Yearly Sales"
//           amount={metrics.yearlySales}
//           icon={<CalendarDays size={22} color={COLORS.blue} />}
//           iconColor={COLORS.blue}
//           description="Total sales this year"
//         />
//       </View>

//       {/* MONTHLY SALES TREND */}
//       <View style={styles.chartCard}>
//         <View style={styles.chartHeader}>
//           <View>
//             <Text style={styles.chartTitle}>Monthly Sales Trend</Text>
//             <Text style={styles.chartSubtitle}>Sales performance by month</Text>
//           </View>

//           <View style={styles.chartBadge}>
//             <TrendingUp size={16} color={COLORS.green} />
//           </View>
//         </View>

//         <MonthlySalesChart data={monthlySales} screenWidth={width} />

//         <View style={styles.chartLegend}>
//           <View style={styles.legendDot} />
//           <Text style={styles.legendText}>Monthly Revenue</Text>
//         </View>
//       </View>

//       {/* FOOTER */}
//       <Text style={styles.footer}>SwiftOrder Analytics</Text>
//     </ScrollView>
//   );
// }

// // ======================================================
// // STYLES
// // ======================================================

// const styles = StyleSheet.create({
//   container: {
//     flex: 1,
//     backgroundColor: COLORS.background,
//   },

//   content: {
//     padding: 16,
//     paddingBottom: 35,
//   },

//   header: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     marginBottom: 22,
//   },

//   heading: {
//     fontSize: 23,
//     fontWeight: "800",
//     color: COLORS.ink,
//   },

//   subheading: {
//     fontSize: 12,
//     color: COLORS.muted,
//     marginTop: 5,
//   },

//   headerIcon: {
//     width: 44,
//     height: 44,
//     borderRadius: 14,
//     backgroundColor: "#FDECE6",
//     alignItems: "center",
//     justifyContent: "center",
//   },

//   metricsGrid: {
//     gap: 14,
//     marginBottom: 22,
//   },

//   metricCard: {
//     backgroundColor: COLORS.card,
//     borderRadius: 16,
//     padding: 19,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     overflow: "hidden",
//     position: "relative",
//   },

//   metricTop: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//   },

//   metricTitle: {
//     fontSize: 14,
//     fontWeight: "600",
//     color: COLORS.muted,
//   },

//   metricIcon: {
//     width: 42,
//     height: 42,
//     borderRadius: 13,
//     alignItems: "center",
//     justifyContent: "center",
//   },

//   metricAmount: {
//     fontSize: 27,
//     fontWeight: "800",
//     color: COLORS.ink,
//     marginTop: 15,
//   },

//   metricDescription: {
//     fontSize: 11,
//     color: COLORS.muted,
//     marginTop: 7,
//   },

//   metricBottomLine: {
//     height: 4,
//     backgroundColor: COLORS.accent,
//     position: "absolute",
//     bottom: 0,
//     left: 0,
//     right: 0,
//   },

//   chartCard: {
//     backgroundColor: COLORS.card,
//     borderRadius: 16,
//     padding: 16,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     marginBottom: 18,
//   },

//   chartHeader: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     marginBottom: 12,
//   },

//   chartTitle: {
//     fontSize: 17,
//     fontWeight: "800",
//     color: COLORS.ink,
//   },

//   chartSubtitle: {
//     fontSize: 11,
//     color: COLORS.muted,
//     marginTop: 5,
//   },

//   chartBadge: {
//     width: 35,
//     height: 35,
//     borderRadius: 11,
//     backgroundColor: "#EAF3EE",
//     alignItems: "center",
//     justifyContent: "center",
//   },

//   chartContainer: {
//     alignItems: "center",
//     justifyContent: "center",
//     minHeight: 230,
//   },

//   chartTouchArea: {
//     width: "100%",
//     alignItems: "center",
//   },

//   chartTouchHint: {
//     alignItems: "center",
//     paddingVertical: 10,
//   },

//   chartTouchHintText: {
//     color: COLORS.muted,
//     fontSize: 11,
//     textAlign: "center",
//   },

//   selectedSalesBox: {
//     width: "100%",
//     backgroundColor: "#FFF4DF",
//     borderRadius: 12,
//     padding: 14,
//     marginTop: 5,
//     borderWidth: 1,
//     borderColor: "#F2D9A8",
//     alignItems: "center",
//   },

//   selectedSalesMonth: {
//     color: COLORS.muted,
//     fontSize: 12,
//     fontWeight: "700",
//   },

//   selectedSalesAmount: {
//     color: COLORS.ink,
//     fontSize: 23,
//     fontWeight: "900",
//     marginTop: 5,
//   },

//   emptyChart: {
//     height: 220,
//     alignItems: "center",
//     justifyContent: "center",
//   },

//   emptyTitle: {
//     fontSize: 14,
//     fontWeight: "700",
//     color: COLORS.ink,
//     marginTop: 12,
//   },

//   emptySubtitle: {
//     fontSize: 11,
//     color: COLORS.muted,
//     marginTop: 5,
//     textAlign: "center",
//   },

//   chartLegend: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "center",
//     marginTop: 10,
//     gap: 7,
//   },

//   legendDot: {
//     width: 9,
//     height: 9,
//     borderRadius: 5,
//     backgroundColor: COLORS.accent,
//   },

//   legendText: {
//     fontSize: 11,
//     color: COLORS.muted,
//   },

//   errorBox: {
//     backgroundColor: "#FDECE6",
//     borderColor: "#F3C3B0",
//     borderWidth: 1,
//     borderRadius: 10,
//     padding: 12,
//     marginBottom: 16,
//   },

//   errorText: {
//     fontSize: 12,
//     color: "#A12F1B",
//   },

//   loadingContainer: {
//     flex: 1,
//     minHeight: 300,
//     backgroundColor: COLORS.background,
//     alignItems: "center",
//     justifyContent: "center",
//   },

//   loadingText: {
//     fontSize: 13,
//     color: COLORS.muted,
//     marginTop: 12,
//   },

//   footer: {
//     fontSize: 10,
//     color: COLORS.muted,
//     textAlign: "center",
//     marginTop: 8,
//   },
// });

// import React, { useCallback, useEffect, useMemo, useState } from "react";

// import {
//     ActivityIndicator,
//     RefreshControl,
//     ScrollView,
//     StyleSheet,
//     Text,
//     View,
//     useWindowDimensions,
// } from "react-native";

// import Svg, { Circle, Line, Path, Text as SvgText } from "react-native-svg";

// import { CalendarDays, DollarSign, TrendingUp } from "lucide-react-native";

// import { getDashboardData, getMonthlySales } from "../apis/api";

// // ======================================================
// // THEME
// // ======================================================

// const COLORS = {
//   background: "#FBF9F4",
//   card: "#FFFDF8",
//   ink: "#1C1A17",
//   muted: "#777064",
//   line: "#E8E0D2",
//   accent: "#FFB319",
//   orange: "#E4572E",
//   green: "#23845B",
//   blue: "#3978C6",
// };

// // ======================================================
// // TYPES
// // ======================================================

// interface DashboardMetrics {
//   todaysSales: number;
//   yearlySales: number;
// }

// interface MonthlySale {
//   month: string;
//   sales: number;
// }

// // ======================================================
// // HELPERS
// // ======================================================

// const formatCurrency = (value: number) => {
//   return new Intl.NumberFormat("en-IN", {
//     style: "currency",
//     currency: "INR",
//     maximumFractionDigits: 0,
//   }).format(value || 0);
// };

// const formatAxisCurrency = (value: number) => {
//   if (value >= 100000) {
//     return `₹${(value / 100000).toFixed(1)}L`;
//   }

//   if (value >= 1000) {
//     return `₹${(value / 1000).toFixed(0)}k`;
//   }

//   return `₹${Math.round(value)}`;
// };

// // ======================================================
// // METRIC CARD
// // ======================================================

// interface MetricCardProps {
//   title: string;
//   amount: number;
//   icon: React.ReactNode;
//   iconColor: string;
//   description: string;
// }

// function MetricCard({
//   title,
//   amount,
//   icon,
//   iconColor,
//   description,
// }: MetricCardProps) {
//   return (
//     <View style={styles.metricCard}>
//       <View style={styles.metricTop}>
//         <Text style={styles.metricTitle}>{title}</Text>

//         <View
//           style={[styles.metricIcon, { backgroundColor: `${iconColor}15` }]}
//         >
//           {icon}
//         </View>
//       </View>

//       <Text style={styles.metricAmount}>{formatCurrency(amount)}</Text>

//       <Text style={styles.metricDescription}>{description}</Text>

//       <View style={styles.metricBottomLine} />
//     </View>
//   );
// }

// // ======================================================
// // MONTHLY SALES CHART
// // ======================================================

// interface SalesChartProps {
//   data: MonthlySale[];
//   screenWidth: number;
// }

// function MonthlySalesChart({ data, screenWidth }: SalesChartProps) {
//   const chartWidth = Math.max(screenWidth - 100, 230);
//   const chartHeight = 230;

//   const leftPadding = 58;
//   const rightPadding = 15;
//   const topPadding = 20;
//   const bottomPadding = 38;

//   const graphWidth = chartWidth - leftPadding - rightPadding;
//   const graphHeight = chartHeight - topPadding - bottomPadding;

//   const chartData = useMemo(() => {
//     return data.map((item) => ({
//       month: String(item.month ?? ""),
//       sales: Number(item.sales) || 0,
//     }));
//   }, [data]);

//   const maxSales = Math.max(...chartData.map((item) => item.sales), 100);

//   const roundedMax = Math.ceil(maxSales / 4) * 4 || 100;

//   const points = chartData.map((item, index) => {
//     const x =
//       leftPadding +
//       (chartData.length <= 1
//         ? graphWidth / 2
//         : (index / (chartData.length - 1)) * graphWidth);

//     const y =
//       topPadding + graphHeight - (item.sales / roundedMax) * graphHeight;

//     return { x, y, ...item };
//   });

//   const linePath = points
//     .map((point, index) => {
//       return `${index === 0 ? "M" : "L"} ${point.x} ${point.y}`;
//     })
//     .join(" ");

//   return (
//     <View style={styles.chartContainer}>
//       {data.length === 0 ? (
//         <View style={styles.emptyChart}>
//           <TrendingUp size={35} color={COLORS.muted} />
//           <Text style={styles.emptyTitle}>No sales data available</Text>
//           <Text style={styles.emptySubtitle}>
//             Monthly sales will appear here when available.
//           </Text>
//         </View>
//       ) : (
//         <Svg width={chartWidth} height={chartHeight}>
//           {/* Horizontal grid and Y-axis labels */}

//           {[0, 1, 2, 3, 4].map((index) => {
//             const y = topPadding + (graphHeight / 4) * index;

//             const value = roundedMax - (roundedMax / 4) * index;

//             return (
//               <React.Fragment key={index}>
//                 <Line
//                   x1={leftPadding}
//                   y1={y}
//                   x2={chartWidth - rightPadding}
//                   y2={y}
//                   stroke={COLORS.line}
//                   strokeWidth={1}
//                   strokeDasharray="4 4"
//                 />

//                 <SvgText
//                   x={leftPadding - 8}
//                   y={y + 4}
//                   fontSize={10}
//                   fill={COLORS.muted}
//                   textAnchor="end"
//                 >
//                   {formatAxisCurrency(value)}
//                 </SvgText>
//               </React.Fragment>
//             );
//           })}

//           {/* Sales line */}

//           {points.length > 1 && (
//             <Path
//               d={linePath}
//               stroke={COLORS.accent}
//               strokeWidth={3}
//               fill="none"
//               strokeLinecap="round"
//               strokeLinejoin="round"
//             />
//           )}

//           {/* Sales points */}

//           {points.map((point, index) => (
//             <React.Fragment key={`${point.month}-${index}`}>
//               <Circle
//                 cx={point.x}
//                 cy={point.y}
//                 r={5}
//                 fill={COLORS.card}
//                 stroke={COLORS.orange}
//                 strokeWidth={2.5}
//               />

//               <SvgText
//                 x={point.x}
//                 y={chartHeight - 10}
//                 fontSize={10}
//                 fill={COLORS.muted}
//                 textAnchor="middle"
//               >
//                 {point.month.substring(0, 3)}
//               </SvgText>
//             </React.Fragment>
//           ))}
//         </Svg>
//       )}
//     </View>
//   );
// }

// // ======================================================
// // ANALYTICS DASHBOARD
// // ======================================================

// export default function AnalyticsDashboard() {
//   const { width } = useWindowDimensions();

//   const [metrics, setMetrics] = useState<DashboardMetrics>({
//     todaysSales: 0,
//     yearlySales: 0,
//   });

//   const [monthlySales, setMonthlySales] = useState<MonthlySale[]>([]);

//   const [loading, setLoading] = useState(true);
//   const [refreshing, setRefreshing] = useState(false);
//   const [errorMessage, setErrorMessage] = useState("");

//   // ====================================================
//   // FETCH DASHBOARD DATA
//   // ====================================================

//   const fetchDashboard = useCallback(async (showLoader = true) => {
//     try {
//       if (showLoader) {
//         setLoading(true);
//       }

//       setErrorMessage("");

//       const [dashboardResponse, monthlyResponse] = await Promise.all([
//         getDashboardData(),
//         getMonthlySales(),
//       ]);

//       setMetrics({
//         todaysSales: Number(dashboardResponse?.totalSalesToday) || 0,

//         yearlySales: Number(dashboardResponse?.totalSalesYear) || 0,
//       });

//       setMonthlySales(
//         Array.isArray(monthlyResponse)
//           ? monthlyResponse.map((item: any) => ({
//               month: String(item?.month ?? ""),
//               sales: Number(item?.sales) || 0,
//             }))
//           : [],
//       );
//     } catch (error: any) {
//       console.error(
//         "Error fetching analytics dashboard:",
//         error?.response?.data || error?.message || error,
//       );

//       setErrorMessage(
//         error?.response?.data?.message ||
//           "Unable to load analytics. Please try again.",
//       );
//     } finally {
//       setLoading(false);
//       setRefreshing(false);
//     }
//   }, []);

//   useEffect(() => {
//     fetchDashboard();
//   }, [fetchDashboard]);

//   // ====================================================
//   // REFRESH
//   // ====================================================

//   const handleRefresh = async () => {
//     setRefreshing(true);
//     await fetchDashboard(false);
//   };

//   // ====================================================
//   // LOADING
//   // ====================================================

//   if (loading) {
//     return (
//       <View style={styles.loadingContainer}>
//         <ActivityIndicator size="large" color={COLORS.orange} />

//         <Text style={styles.loadingText}>Loading analytics...</Text>
//       </View>
//     );
//   }

//   // ====================================================
//   // MAIN UI
//   // ====================================================

//   return (
//     <ScrollView
//       style={styles.container}
//       contentContainerStyle={styles.content}
//       showsVerticalScrollIndicator={false}
//       refreshControl={
//         <RefreshControl
//           refreshing={refreshing}
//           onRefresh={handleRefresh}
//           tintColor={COLORS.orange}
//           colors={[COLORS.orange]}
//         />
//       }
//     >
//       {/* HEADER */}

//       <View style={styles.header}>
//         <View>
//           <Text style={styles.heading}>Analytics Dashboard</Text>

//           <Text style={styles.subheading}>
//             Monitor your restaurant performance
//           </Text>
//         </View>

//         <View style={styles.headerIcon}>
//           <TrendingUp size={22} color={COLORS.orange} />
//         </View>
//       </View>

//       {/* ERROR MESSAGE */}

//       {!!errorMessage && (
//         <View style={styles.errorBox}>
//           <Text style={styles.errorText}>{errorMessage}</Text>
//         </View>
//       )}

//       {/* METRIC CARDS */}

//       <View style={styles.metricsGrid}>
//         <MetricCard
//           title="Today's Sales"
//           amount={metrics.todaysSales}
//           icon={<DollarSign size={23} color={COLORS.green} />}
//           iconColor={COLORS.green}
//           description="Total sales for today"
//         />

//         <MetricCard
//           title="Yearly Sales"
//           amount={metrics.yearlySales}
//           icon={<CalendarDays size={22} color={COLORS.blue} />}
//           iconColor={COLORS.blue}
//           description="Total sales this year"
//         />
//       </View>

//       {/* MONTHLY SALES TREND */}

//       <View style={styles.chartCard}>
//         <View style={styles.chartHeader}>
//           <View>
//             <Text style={styles.chartTitle}>Monthly Sales Trend</Text>

//             <Text style={styles.chartSubtitle}>Sales performance by month</Text>
//           </View>

//           <View style={styles.chartBadge}>
//             <TrendingUp size={16} color={COLORS.green} />
//           </View>
//         </View>

//         <MonthlySalesChart data={monthlySales} screenWidth={width} />

//         <View style={styles.chartLegend}>
//           <View style={styles.legendDot} />

//           <Text style={styles.legendText}>Monthly Revenue</Text>
//         </View>
//       </View>

//       {/* FOOTER */}

//       <Text style={styles.footer}>SwiftOrder Analytics</Text>
//     </ScrollView>
//   );
// }

// // ======================================================
// // STYLES
// // ======================================================

// const styles = StyleSheet.create({
//   container: {
//     flex: 1,
//     backgroundColor: COLORS.background,
//   },

//   content: {
//     padding: 16,
//     paddingBottom: 35,
//   },

//   header: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     marginBottom: 22,
//   },

//   heading: {
//     fontSize: 23,
//     fontWeight: "800",
//     color: COLORS.ink,
//   },

//   subheading: {
//     fontSize: 12,
//     color: COLORS.muted,
//     marginTop: 5,
//   },

//   headerIcon: {
//     width: 44,
//     height: 44,
//     borderRadius: 14,
//     backgroundColor: "#FDECE6",
//     alignItems: "center",
//     justifyContent: "center",
//   },

//   metricsGrid: {
//     gap: 14,
//     marginBottom: 22,
//   },

//   metricCard: {
//     backgroundColor: COLORS.card,
//     borderRadius: 16,
//     padding: 19,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     overflow: "hidden",
//     position: "relative",
//   },

//   metricTop: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//   },

//   metricTitle: {
//     fontSize: 14,
//     fontWeight: "600",
//     color: COLORS.muted,
//   },

//   metricIcon: {
//     width: 42,
//     height: 42,
//     borderRadius: 13,
//     alignItems: "center",
//     justifyContent: "center",
//   },

//   metricAmount: {
//     fontSize: 27,
//     fontWeight: "800",
//     color: COLORS.ink,
//     marginTop: 15,
//   },

//   metricDescription: {
//     fontSize: 11,
//     color: COLORS.muted,
//     marginTop: 7,
//   },

//   metricBottomLine: {
//     height: 4,
//     backgroundColor: COLORS.accent,
//     position: "absolute",
//     bottom: 0,
//     left: 0,
//     right: 0,
//   },

//   chartCard: {
//     backgroundColor: COLORS.card,
//     borderRadius: 16,
//     padding: 16,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     marginBottom: 18,
//   },

//   chartHeader: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     marginBottom: 12,
//   },

//   chartTitle: {
//     fontSize: 17,
//     fontWeight: "800",
//     color: COLORS.ink,
//   },

//   chartSubtitle: {
//     fontSize: 11,
//     color: COLORS.muted,
//     marginTop: 5,
//   },

//   chartBadge: {
//     width: 35,
//     height: 35,
//     borderRadius: 11,
//     backgroundColor: "#EAF3EE",
//     alignItems: "center",
//     justifyContent: "center",
//   },

//   chartContainer: {
//     alignItems: "center",
//     justifyContent: "center",
//     minHeight: 230,
//   },

//   emptyChart: {
//     height: 220,
//     alignItems: "center",
//     justifyContent: "center",
//   },

//   emptyTitle: {
//     fontSize: 14,
//     fontWeight: "700",
//     color: COLORS.ink,
//     marginTop: 12,
//   },

//   emptySubtitle: {
//     fontSize: 11,
//     color: COLORS.muted,
//     marginTop: 5,
//     textAlign: "center",
//   },

//   chartLegend: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "center",
//     marginTop: 10,
//     gap: 7,
//   },

//   legendDot: {
//     width: 9,
//     height: 9,
//     borderRadius: 5,
//     backgroundColor: COLORS.accent,
//   },

//   legendText: {
//     fontSize: 11,
//     color: COLORS.muted,
//   },

//   errorBox: {
//     backgroundColor: "#FDECE6",
//     borderColor: "#F3C3B0",
//     borderWidth: 1,
//     borderRadius: 10,
//     padding: 12,
//     marginBottom: 16,
//   },

//   errorText: {
//     fontSize: 12,
//     color: "#A12F1B",
//   },

//   loadingContainer: {
//     flex: 1,
//     minHeight: 300,
//     backgroundColor: COLORS.background,
//     alignItems: "center",
//     justifyContent: "center",
//   },

//   loadingText: {
//     fontSize: 13,
//     color: COLORS.muted,
//     marginTop: 12,
//   },

//   footer: {
//     fontSize: 10,
//     color: COLORS.muted,
//     textAlign: "center",
//     marginTop: 8,
//   },
// });
