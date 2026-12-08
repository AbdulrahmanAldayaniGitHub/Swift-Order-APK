// BluetoothPrinterModal.tsx  (keep next to printerService.ts)
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { printSampleReceipt } from "./escposReceipt";
import {
  connectAndSave,
  forgetPrinter,
  getAutoCut,
  getPairedDevices,
  getPaperSize,
  PaperMm,
  PrinterStatus,
  requestBluetoothPermissions,
  SavedPrinter,
  scanDevices,
  setAutoCut,
  setPaperSize,
  subscribePrinter,
} from "./printerService";

type Item = { address: string; name?: string };

const C = {
  ink: "#1c1a17",
  paper: "#fbf9f4",
  white: "#fffdf8",
  paperDim: "#f2ede1",
  chili: "#e4572e",
  chiliSoft: "#fdece6",
  herb: "#3f6b4f",
  herbSoft: "#e6f0ea",
  amber: "#d9a21b",
  stone: "#6b6459",
  line: "#ddd4c2",
};

export default function BluetoothPrinterModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();

  const [devices, setDevices] = useState<Item[]>([]);
  const [scanning, setScanning] = useState(false);
  const [busyAddress, setBusyAddress] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [status, setStatus] = useState<PrinterStatus>("disconnected");
  const [saved, setSaved] = useState<SavedPrinter | null>(null);
  const [paper, setPaper] = useState<PaperMm>(58);
  const [cut, setCut] = useState(true);

  useEffect(
    () =>
      subscribePrinter((s, p) => {
        setStatus(s);
        setSaved(p);
      }),
    [],
  );

  const merge = (list: Item[]) =>
    setDevices((prev) => {
      const map = new Map<string, Item>();
      [...prev, ...list].forEach((d) => map.set(d.address, d));
      return Array.from(map.values());
    });

  const loadPaired = useCallback(async () => {
    const ok = await requestBluetoothPermissions();
    if (!ok) {
      Alert.alert(
        "Permission needed",
        "Allow 'Nearby devices' permission in App info to find printers.",
      );
      return;
    }
    try {
      const paired = await getPairedDevices();
      merge(paired.map((d) => ({ address: d.address, name: d.name })));
    } catch (e: any) {
      Alert.alert(
        "Bluetooth",
        e?.message || "Turn on Bluetooth and try again.",
      );
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    void getPaperSize().then(setPaper);
    void getAutoCut().then(setCut);
    void loadPaired();
  }, [visible, loadPaired]);

  const scan = async () => {
    setScanning(true);
    try {
      const found = await scanDevices();
      merge(found.map((d) => ({ address: d.address, name: d.name })));
    } catch (e: any) {
      Alert.alert("Scan failed", e?.message || "Could not scan for devices.");
    } finally {
      setScanning(false);
    }
  };

  const pick = async (d: Item) => {
    setBusyAddress(d.address);
    const ok = await connectAndSave(d);
    setBusyAddress(null);
    if (!ok) {
      Alert.alert(
        "Could not connect",
        "Make sure the printer is on and in range.",
      );
    }
  };

  const test = async () => {
    setTesting(true);
    try {
      await printSampleReceipt();
    } catch (e: any) {
      Alert.alert("Print failed", e?.message || "Unknown error");
    } finally {
      setTesting(false);
    }
  };

  const confirmForget = () =>
    Alert.alert("Forget printer?", saved?.name || "", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Forget",
        style: "destructive",
        onPress: () => void forgetPrinter(),
      },
    ]);

  const statusColor =
    status === "connected"
      ? C.herb
      : status === "connecting"
        ? C.amber
        : C.chili;
  const statusLabel =
    status === "connected"
      ? "Connected"
      : status === "connecting"
        ? "Connecting…"
        : saved
          ? "Disconnected · reconnecting automatically"
          : "No printer selected";

  const canTest = !!saved && !testing;

  // Fully unmount the native dialog when closed so it can never linger
  // on screen as an unresponsive "ghost" modal.
  if (!visible) return null;

  return (
    <Modal
      visible
      transparent
      animationType="slide"
      statusBarTranslucent
      onRequestClose={onClose}
      onDismiss={onClose}
    >
      <View style={s.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <View
          style={[
            s.sheet,
            {
              maxHeight: height * 0.9,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={s.handle} />

          <View style={s.headRow}>
            <View>
              <Text style={s.title}>Bluetooth Printer</Text>
              <Text style={s.subtitle}>Thermal receipt printing</Text>
            </View>
            <Pressable style={s.closeBtn} onPress={onClose} hitSlop={10}>
              <Text style={s.closeText}>✕</Text>
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingBottom: 8 }}
            keyboardShouldPersistTaps="handled"
          >
            {/* STATUS */}
            <View style={s.statusCard}>
              <View
                style={[s.statusIcon, { backgroundColor: statusColor + "22" }]}
              >
                <View style={[s.dot, { backgroundColor: statusColor }]} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={s.statusName} numberOfLines={1}>
                  {saved ? saved.name : "No printer saved"}
                </Text>
                <Text style={[s.statusText, { color: statusColor }]}>
                  {statusLabel}
                </Text>
              </View>
              {saved && (
                <Pressable onPress={confirmForget} hitSlop={8}>
                  <Text style={s.forget}>Forget</Text>
                </Pressable>
              )}
            </View>

            {/* PAPER SIZE */}
            <Text style={s.sectionTitle}>Paper size</Text>
            <View style={s.segment}>
              {([58, 80] as PaperMm[]).map((size) => {
                const active = paper === size;
                return (
                  <Pressable
                    key={size}
                    style={[s.segBtn, active && s.segBtnActive]}
                    onPress={() => {
                      setPaper(size);
                      void setPaperSize(size);
                    }}
                  >
                    <Text style={[s.segText, active && s.segTextActive]}>
                      {size === 58 ? "58 mm · 2 inch" : "80 mm · 3 inch"}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {/* AUTO CUT */}
            <View style={s.switchRow}>
              <View style={{ flex: 1 }}>
                <Text style={s.switchTitle}>Auto-cut paper</Text>
                <Text style={s.switchSub}>
                  Cut after every receipt (if supported)
                </Text>
              </View>
              <Switch
                value={cut}
                onValueChange={(v) => {
                  setCut(v);
                  void setAutoCut(v);
                }}
                trackColor={{ false: C.line, true: C.chili }}
                thumbColor={C.white}
              />
            </View>

            {/* TEST PRINT */}
            <Pressable
              style={[s.testBtn, !canTest && s.testBtnDisabled]}
              onPress={test}
              disabled={!canTest}
            >
              {testing ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={s.testText}>
                  🖨 Test Print{!saved ? " (select a printer first)" : ""}
                </Text>
              )}
            </Pressable>

            {/* DEVICES */}
            <View style={s.listHead}>
              <Text style={s.sectionTitleNoMargin}>Available devices</Text>
              <Pressable style={s.scanBtn} onPress={scan} disabled={scanning}>
                {scanning ? (
                  <ActivityIndicator size="small" color={C.chili} />
                ) : (
                  <Text style={s.scanText}>Scan</Text>
                )}
              </Pressable>
            </View>

            {devices.length === 0 ? (
              <Text style={s.empty}>
                No devices yet. Pair your printer in Android Bluetooth settings,
                then tap Scan.
              </Text>
            ) : (
              devices.map((item) => {
                const isSaved = saved?.address === item.address;
                return (
                  <Pressable
                    key={item.address}
                    style={[s.row, isSaved && s.rowSaved]}
                    onPress={() => pick(item)}
                  >
                    <View style={s.rowIcon}>
                      <Text style={{ fontSize: 18 }}>🖨</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={s.rowName} numberOfLines={1}>
                        {item.name || "Unknown device"}
                      </Text>
                      <Text style={s.rowAddr}>{item.address}</Text>
                    </View>
                    {busyAddress === item.address ? (
                      <ActivityIndicator color={C.chili} />
                    ) : isSaved ? (
                      <Text style={s.savedBadge}>Saved</Text>
                    ) : (
                      <Text style={s.connectText}>Connect</Text>
                    )}
                  </Pressable>
                );
              })
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: {
    flex: 1,
    backgroundColor: "rgba(18,16,14,0.6)",
    justifyContent: "flex-end",
  },
  sheet: {
    backgroundColor: C.white,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    paddingHorizontal: 18,
    paddingTop: 8,
    width: "100%",
    maxWidth: 600,
    alignSelf: "center",
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    backgroundColor: C.line,
    alignSelf: "center",
    marginBottom: 10,
  },
  headRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 14,
  },
  title: { fontSize: 21, fontWeight: "900", color: C.ink },
  subtitle: { fontSize: 12, color: C.stone, marginTop: 2 },
  closeBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: C.paperDim,
    alignItems: "center",
    justifyContent: "center",
  },
  closeText: { fontSize: 16, color: C.stone, fontWeight: "700" },

  statusCard: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: C.paper,
    borderWidth: 1,
    borderColor: C.line,
    borderRadius: 14,
    padding: 14,
  },
  statusIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  dot: { width: 12, height: 12, borderRadius: 6 },
  statusName: { fontSize: 15, fontWeight: "800", color: C.ink },
  statusText: { fontSize: 12, fontWeight: "600", marginTop: 2 },
  forget: { color: C.chili, fontWeight: "800", fontSize: 13 },

  sectionTitle: {
    fontSize: 12,
    fontWeight: "800",
    color: C.stone,
    textTransform: "uppercase",
    letterSpacing: 0.8,
    marginTop: 18,
    marginBottom: 8,
  },
  sectionTitleNoMargin: {
    fontSize: 12,
    fontWeight: "800",
    color: C.stone,
    textTransform: "uppercase",
    letterSpacing: 0.8,
  },

  segment: {
    flexDirection: "row",
    backgroundColor: C.paperDim,
    borderRadius: 12,
    padding: 4,
  },
  segBtn: {
    flex: 1,
    minHeight: 42,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  segBtnActive: { backgroundColor: C.chili },
  segText: { fontSize: 13, fontWeight: "800", color: C.stone },
  segTextActive: { color: "#fff" },

  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    marginTop: 14,
    paddingVertical: 4,
  },
  switchTitle: { fontSize: 14, fontWeight: "800", color: C.ink },
  switchSub: { fontSize: 11, color: C.stone, marginTop: 2 },

  testBtn: {
    marginTop: 12,
    minHeight: 50,
    borderRadius: 12,
    backgroundColor: C.herb,
    alignItems: "center",
    justifyContent: "center",
  },
  testBtnDisabled: { backgroundColor: C.line },
  testText: { color: "#fff", fontWeight: "900", fontSize: 15 },

  listHead: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 22,
    marginBottom: 10,
  },
  scanBtn: {
    minWidth: 64,
    height: 32,
    paddingHorizontal: 14,
    borderRadius: 16,
    backgroundColor: C.chiliSoft,
    alignItems: "center",
    justifyContent: "center",
  },
  scanText: { color: C.chili, fontWeight: "800", fontSize: 13 },

  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.line,
    backgroundColor: C.white,
    marginBottom: 8,
  },
  rowSaved: { borderColor: C.herb, backgroundColor: C.herbSoft },
  rowIcon: {
    width: 40,
    height: 40,
    borderRadius: 10,
    backgroundColor: C.paperDim,
    alignItems: "center",
    justifyContent: "center",
  },
  rowName: { fontSize: 15, fontWeight: "800", color: C.ink },
  rowAddr: { fontSize: 11, color: C.stone, marginTop: 2 },
  savedBadge: { color: C.herb, fontWeight: "900", fontSize: 12 },
  connectText: { color: C.chili, fontWeight: "800", fontSize: 12 },
  empty: {
    color: C.stone,
    textAlign: "center",
    paddingVertical: 18,
    lineHeight: 20,
    fontSize: 13,
  },
});
