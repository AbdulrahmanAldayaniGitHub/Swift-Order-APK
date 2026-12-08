// printerService.ts  (keep next to BluetoothPrinterModal.tsx)
import AsyncStorage from "@react-native-async-storage/async-storage";
import { Buffer } from "buffer";
import { PermissionsAndroid, Platform } from "react-native";
import RNBluetoothClassic, {
  BluetoothDevice,
} from "react-native-bluetooth-classic";

const KEY = "swiftorder_saved_printer";
const PAPER_KEY = "swiftorder_paper_mm";
const CUT_KEY = "swiftorder_auto_cut";

export type SavedPrinter = { address: string; name: string };
export type PrinterStatus = "connected" | "connecting" | "disconnected";
export type PaperMm = 58 | 80;

type Listener = (status: PrinterStatus, printer: SavedPrinter | null) => void;

let status: PrinterStatus = "disconnected";
let saved: SavedPrinter | null = null;
let paperMm: PaperMm = 58;
let autoCut = true;
let keepAliveTimer: ReturnType<typeof setInterval> | null = null;
let connecting: Promise<boolean> | null = null;
let disconnectSub: { remove: () => void } | null = null;
const listeners = new Set<Listener>();

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

function emit(next: PrinterStatus) {
  status = next;
  listeners.forEach((l) => l(status, saved));
}

export function subscribePrinter(l: Listener) {
  listeners.add(l);
  l(status, saved);
  return () => {
    listeners.delete(l);
  };
}

// --------------------------------------------------
// SETTINGS (persisted)
// --------------------------------------------------

export async function getPaperSize(): Promise<PaperMm> {
  try {
    const v = await AsyncStorage.getItem(PAPER_KEY);
    if (v === "58" || v === "80") paperMm = Number(v) as PaperMm;
  } catch {}
  return paperMm;
}

export async function setPaperSize(mm: PaperMm) {
  paperMm = mm;
  await AsyncStorage.setItem(PAPER_KEY, String(mm));
}

export async function getAutoCut(): Promise<boolean> {
  try {
    const v = await AsyncStorage.getItem(CUT_KEY);
    if (v === "0") autoCut = false;
    if (v === "1") autoCut = true;
  } catch {}
  return autoCut;
}

export async function setAutoCut(on: boolean) {
  autoCut = on;
  await AsyncStorage.setItem(CUT_KEY, on ? "1" : "0");
}

/** 58mm ≈ 32 characters per line, 80mm ≈ 48 */
export function getCharsPerLine(): number {
  return paperMm === 80 ? 48 : 32;
}

// --------------------------------------------------
// PERMISSIONS
// --------------------------------------------------

export async function requestBluetoothPermissions(): Promise<boolean> {
  if (Platform.OS !== "android") return true;

  if (Number(Platform.Version) >= 31) {
    const res = await PermissionsAndroid.requestMultiple([
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
      PermissionsAndroid.PERMISSIONS.BLUETOOTH_SCAN,
    ]);
    return Object.values(res).every(
      (v) => v === PermissionsAndroid.RESULTS.GRANTED,
    );
  }

  const res = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.ACCESS_FINE_LOCATION,
  );
  return res === PermissionsAndroid.RESULTS.GRANTED;
}

// --------------------------------------------------
// SAVED PRINTER
// --------------------------------------------------

export async function loadSavedPrinter(): Promise<SavedPrinter | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    saved = raw ? (JSON.parse(raw) as SavedPrinter) : null;
  } catch {
    saved = null;
  }
  return saved;
}

export async function savePrinter(p: SavedPrinter) {
  saved = p;
  await AsyncStorage.setItem(KEY, JSON.stringify(p));
}

export async function forgetPrinter() {
  stopKeepAlive();
  if (saved) {
    try {
      await RNBluetoothClassic.disconnectFromDevice(saved.address);
    } catch {}
  }
  saved = null;
  await AsyncStorage.removeItem(KEY);
  emit("disconnected");
}

export async function getPairedDevices(): Promise<BluetoothDevice[]> {
  return RNBluetoothClassic.getBondedDevices();
}

export async function scanDevices(): Promise<BluetoothDevice[]> {
  try {
    return await RNBluetoothClassic.startDiscovery();
  } finally {
    try {
      await RNBluetoothClassic.cancelDiscovery();
    } catch {}
  }
}

// --------------------------------------------------
// CONNECTION
// --------------------------------------------------

async function connectOnce(address: string): Promise<boolean> {
  try {
    if (await RNBluetoothClassic.isDeviceConnected(address)) return true;
  } catch {}

  try {
    await RNBluetoothClassic.cancelDiscovery();
  } catch {}

  const device = await RNBluetoothClassic.connectToDevice(address, {
    connectorType: "rfcomm",
    secureSocket: false,
    delimiter: "\n",
  });
  return !!device;
}

/** Connect to the saved printer with retries. Safe to call repeatedly. */
export function ensureConnected(retries = 3): Promise<boolean> {
  if (!saved) return Promise.resolve(false);
  if (connecting) return connecting;

  const target = saved;
  emit("connecting");

  connecting = (async () => {
    for (let i = 0; i < retries; i++) {
      try {
        if (await connectOnce(target.address)) {
          emit("connected");
          startKeepAlive();
          return true;
        }
      } catch (e) {
        console.warn(`Printer connect attempt ${i + 1} failed`, e);
      }
      await sleep(1200 * (i + 1));
    }
    emit("disconnected");
    return false;
  })().finally(() => {
    connecting = null;
  });

  return connecting;
}

export async function connectAndSave(device: {
  address: string;
  name?: string;
}): Promise<boolean> {
  await savePrinter({
    address: device.address,
    name: device.name || device.address,
  });
  return ensureConnected();
}

function startKeepAlive() {
  stopKeepAlive();
  keepAliveTimer = setInterval(async () => {
    if (!saved || connecting) return;
    try {
      const ok = await RNBluetoothClassic.isDeviceConnected(saved.address);
      if (!ok) {
        emit("disconnected");
        void ensureConnected();
      }
    } catch {
      emit("disconnected");
      void ensureConnected();
    }
  }, 15000);
}

function stopKeepAlive() {
  if (keepAliveTimer) clearInterval(keepAliveTimer);
  keepAliveTimer = null;
}

/** Call once at app start (Dashboard mount). */
export async function initPrinter() {
  await Promise.all([getPaperSize(), getAutoCut()]);
  await loadSavedPrinter();

  if (!disconnectSub) {
    try {
      disconnectSub = RNBluetoothClassic.onDeviceDisconnected((event: any) => {
        const address = event?.device?.address ?? event?.address;
        if (saved && address === saved.address) {
          emit("disconnected");
          setTimeout(() => void ensureConnected(), 1500);
        }
      });
    } catch (e) {
      console.warn("Could not subscribe to disconnect events", e);
    }
  }

  if (saved) void ensureConnected();
}

// --------------------------------------------------
// PRINTING
// --------------------------------------------------

const CHUNK = 480;

/** Send raw bytes (ESC/POS) in small chunks. Reconnects when needed. */
export async function printBytes(bytes: Uint8Array): Promise<void> {
  if (!saved) await loadSavedPrinter();
  const target = saved;
  if (!target) {
    throw new Error("No printer selected. Connect a Bluetooth printer first.");
  }

  let ok = false;
  try {
    ok = await RNBluetoothClassic.isDeviceConnected(target.address);
  } catch {}
  if (!ok) ok = await ensureConnected();
  if (!ok) throw new Error("Printer is not reachable. Check it is on.");

  for (let i = 0; i < bytes.length; i += CHUNK) {
    const chunk = Buffer.from(bytes.subarray(i, i + CHUNK));
    await RNBluetoothClassic.writeToDevice(target.address, chunk);
    await sleep(30);
  }
}

/** Print plain ASCII / ESC-POS text. */
export async function printText(text: string): Promise<void> {
  await printBytes(Uint8Array.from(Buffer.from(text, "latin1")));
}

const ESC = "\x1b";
const GS = "\x1d";

export async function printTest() {
  const line = "-".repeat(getCharsPerLine());
  const out =
    ESC +
    "@" +
    ESC +
    "a" +
    "\x01" +
    ESC +
    "E" +
    "\x01" +
    "SwiftOrder\n" +
    ESC +
    "E" +
    "\x00" +
    "Printer connected OK\n" +
    `Paper: ${paperMm}mm\n` +
    line +
    "\n\n\n\n" +
    (autoCut ? GS + "V" + "\x00" : "");
  await printText(out);
}
