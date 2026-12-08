import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  Image,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import {
  createDirectOrder,
  getAvailableMenuItems,
  getBusinessLogoBlob,
  getBusinessProfile,
  getCategories,
  getMenuItemImage,
  getTables,
} from "../apis/api";

import { Buffer } from "buffer";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
// All print files live in src/utils (same folder Dashboard.tsx imports from).
import BluetoothPrinterModal from "../utils/BluetoothPrinterModal";
import { printInvoice, printSampleReceipt } from "../utils/escposReceipt";
import {
  getAutoCut,
  getPaperSize,
  PaperMm,
  PrinterStatus,
  setAutoCut,
  setPaperSize,
  subscribePrinter,
} from "../utils/printerService";

type MenuItem = {
  id: string | number;
  name: string;
  price: number;
  taxRate?: number;
  imageUrl?: string;
  category?: { id: string | number; name?: string } | null;
};

type Category = {
  id: string | number;
  name: string;
};

type RestaurantTable = {
  id: string | number;
  tableName: string;
  capacity?: number;
  status?: string;
  active?: boolean;
};

type CartItem = {
  menuItem: MenuItem;
  quantity: number;
};

type InvoiceItem = {
  id: string | number;
  name: string;
  price: number;
  quantity: number;
  taxRate: number;
  taxAmount: number;
  subtotal: number;
  lineTotal: number;
};

type Invoice = {
  orderNumber: string;
  orderType: string;
  orderChannel: string;
  table: RestaurantTable | null;
  specialInstructions: string;
  createdAt: string;
  gstEnabled: boolean;
  taxInclusive: false;
  defaultTaxRate: number;
  subtotal: number;
  taxAmount: number;
  grossTotal: number;
  discountPercent: number;
  discountAmount: number;
  totalAmount: number;
  cashAmount: number;
  onlineAmount: number;
  paidAmount: number;
  balanceDue: number;
  paymentStatus: string;
  items: InvoiceItem[];
};

type BusinessProfile = {
  businessName?: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  state?: string;
  pinCode?: string;
  phone?: string;
  email?: string;
  gstin?: string;
  gstEnabled?: boolean;
  defaultTaxRate?: number;
  hasLogo?: boolean;
};

type PayMode = "CASH" | "ONLINE" | "SPLIT";
type PendingAction = "bill" | "print" | "done" | null;

const COLORS = {
  ink: "#1c1a17",
  paper: "#fbf9f4",
  background: "#f2ede1",
  chili: "#e4572e",
  chiliDark: "#c43f1a",
  herb: "#3f6b4f",
  herbDark: "#2d4f39",
  mustard: "#f2a93b",
  amber: "#d9a21b",
  stone: "#6b6459",
  stoneLight: "#a49c8d",
  line: "#ddd4c2",
  white: "#fffdf8",
  paleGreen: "#eaf3ee",
  paleRed: "#fdece6",
};

const toNumber = (value: unknown): number => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const roundMoney = (value: unknown): number =>
  Math.round((toNumber(value) + Number.EPSILON) * 100) / 100;

const cleanNumberInput = (raw: string): string => {
  if (raw === "" || Number(raw) < 0) return "";
  return raw.replace(/^0+(?=\d)/, "");
};

const formatCurrency = (value: unknown): string =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(toNumber(value));

const escapeHtml = (value: unknown): string =>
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

export default function DirectPOSView() {
  const insets = useSafeAreaInsets();

  // Modals are drawn edge-to-edge on Android, so add the status-bar inset.
  const modalTopPad = Platform.OS === "android" ? insets.top : 0;
  const modalBottomPad = Math.max(insets.bottom, 12);

  // ------------------------------------------------
  // DATA
  // ------------------------------------------------

  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [menuItemImages, setMenuItemImages] = useState<Record<string, string>>(
    {},
  );
  const [categories, setCategories] = useState<Category[]>([]);
  const [tables, setTables] = useState<RestaurantTable[]>([]);

  const [businessProfile, setBusinessProfile] =
    useState<BusinessProfile | null>(null);

  const [logoUrl, setLogoUrl] = useState<string | null>(null);

  const [loadingMenu, setLoadingMenu] = useState(true);
  const [loadingTables, setLoadingTables] = useState(true);
  const [loadingCategories, setLoadingCategories] = useState(true);

  // ------------------------------------------------
  // ORDER
  // ------------------------------------------------

  const [selectedCategory, setSelectedCategory] = useState<string | number>(
    "all",
  );

  const [cart, setCart] = useState<CartItem[]>([]);

  const [orderType, setOrderType] = useState<"TAKEAWAY" | "DINE_IN">(
    "TAKEAWAY",
  );

  const [orderChannel, setOrderChannel] = useState("POS");

  const [selectedTable, setSelectedTable] = useState<RestaurantTable | null>(
    null,
  );

  const [specialInstructions, setSpecialInstructions] = useState("");

  // ------------------------------------------------
  // DISCOUNTS AND PAYMENT
  // ------------------------------------------------

  const [discountPercent, setDiscountPercent] = useState("");
  const [discountAmountInput, setDiscountAmountInput] = useState("");

  const [cashAmount, setCashAmount] = useState("");
  const [onlineAmount, setOnlineAmount] = useState("");

  const [payMode, setPayMode] = useState<PayMode>("SPLIT");
  const [onlineTouched, setOnlineTouched] = useState(false);

  // ------------------------------------------------
  // INVOICE AND UI
  // ------------------------------------------------

  const [invoiceData, setInvoiceData] = useState<Invoice | null>(null);
  const [showInvoice, setShowInvoice] = useState(false);
  const [showCart, setShowCart] = useState(false);
  const [showEmptyPayConfirm, setShowEmptyPayConfirm] = useState(false);

  const [pendingAction, setPendingAction] = useState<PendingAction>(null);

  const [isProcessing, setIsProcessing] = useState(false);
  const [notice, setNotice] = useState("");

  // ------------------------------------------------
  // BLUETOOTH PRINTER + RECEIPT SETTINGS
  // ------------------------------------------------

  const [btOpen, setBtOpen] = useState(false);
  const [printerStatus, setPrinterStatus] =
    useState<PrinterStatus>("disconnected");
  const [printerName, setPrinterName] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);

  const [paperMm, setPaperMm] = useState<PaperMm>(58);
  const [autoCut, setAutoCutState] = useState(true);

  useEffect(() => {
    void getPaperSize().then(setPaperMm);
    void getAutoCut().then(setAutoCutState);

    return subscribePrinter((status, printer) => {
      setPrinterStatus(status);
      setPrinterName(printer?.name ?? null);
    });
  }, []);

  const handlePaperChange = (mm: PaperMm) => {
    setPaperMm(mm);
    void setPaperSize(mm);
  };

  const handleAutoCutChange = (value: boolean) => {
    setAutoCutState(value);
    void setAutoCut(value);
  };

  const gstEnabled = Boolean(businessProfile?.gstEnabled);

  const businessDefaultTaxRate = gstEnabled
    ? toNumber(businessProfile?.defaultTaxRate)
    : 0;

  // ------------------------------------------------
  // LOAD DATA
  // ------------------------------------------------

  const loadMenu = useCallback(async () => {
    try {
      setLoadingMenu(true);

      const data = await getAvailableMenuItems();
      const items: MenuItem[] = Array.isArray(data) ? data : [];

      setMenuItems(items);

      const imageResults = await Promise.all(
        items.map(async (item) => {
          try {
            const imageUri = await getMenuItemImage(item.id);

            return {
              id: String(item.id),
              uri: imageUri,
            };
          } catch (error) {
            console.warn(`Unable to load image for ${item.name}:`, error);

            return {
              id: String(item.id),
              uri: null,
            };
          }
        }),
      );

      const images: Record<string, string> = {};

      imageResults.forEach((result) => {
        if (result.uri) {
          images[result.id] = result.uri;
        }
      });

      setMenuItemImages(images);
    } catch (error) {
      console.error("Failed to load menu:", error);
      Alert.alert("Error", "Unable to load menu items.");
    } finally {
      setLoadingMenu(false);
    }
  }, []);

  const loadCategories = useCallback(async () => {
    try {
      setLoadingCategories(true);
      const data = await getCategories();
      setCategories(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Failed to load categories:", error);
    } finally {
      setLoadingCategories(false);
    }
  }, []);

  const loadTables = useCallback(async () => {
    try {
      setLoadingTables(true);
      const data = await getTables();
      setTables(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Failed to load tables:", error);
      setTables([]);
    } finally {
      setLoadingTables(false);
    }
  }, []);

  const loadBusinessProfile = useCallback(async () => {
    try {
      const data = await getBusinessProfile();

      if (!data) return;

      setBusinessProfile(data);

      if (data.hasLogo) {
        try {
          const response = await getBusinessLogoBlob();
          const imageData = response?.data ?? response;

          if (typeof imageData === "string") {
            setLogoUrl(
              imageData.startsWith("data:")
                ? imageData
                : `data:image/jpeg;base64,${imageData}`,
            );
          } else if (
            imageData instanceof ArrayBuffer ||
            ArrayBuffer.isView(imageData)
          ) {
            const bytes =
              imageData instanceof ArrayBuffer
                ? Buffer.from(imageData)
                : Buffer.from(
                    imageData.buffer,
                    imageData.byteOffset,
                    imageData.byteLength,
                  );

            const contentType =
              response?.headers?.["content-type"] || "image/jpeg";

            setLogoUrl(
              `data:${contentType};base64,${bytes.toString("base64")}`,
            );
          } else {
            console.warn("Unsupported business logo response:", imageData);
          }
        } catch (error) {
          console.warn("Could not load business logo:", error);
        }
      } else {
        setLogoUrl(null);
      }
    } catch (error) {
      console.error("Failed to load business profile:", error);
    }
  }, []);

  useEffect(() => {
    loadMenu();
    loadCategories();
    loadTables();
    loadBusinessProfile();
  }, [loadMenu, loadCategories, loadTables, loadBusinessProfile]);

  useEffect(() => {
    if (!notice) return;

    const timer = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(timer);
  }, [notice]);

  // ------------------------------------------------
  // GST CALCULATIONS
  // Direct POS GST is always extra.
  // ₹500 + 5% GST = ₹525
  // ------------------------------------------------

  const getItemTaxRate = (menuItem: MenuItem): number => {
    const itemRate = toNumber(menuItem?.taxRate);
    return itemRate > 0 ? itemRate : businessDefaultTaxRate;
  };

  const calculateLine = (menuItem: MenuItem, quantity: number) => {
    const price = roundMoney(menuItem?.price);
    const qty = Math.max(0, Math.floor(toNumber(quantity)));
    const subtotal = roundMoney(price * qty);

    if (!gstEnabled) {
      return {
        subtotal,
        taxRate: 0,
        taxAmount: 0,
        total: subtotal,
      };
    }

    const taxRate = roundMoney(getItemTaxRate(menuItem));

    if (taxRate <= 0) {
      return {
        subtotal,
        taxRate: 0,
        taxAmount: 0,
        total: subtotal,
      };
    }

    const taxAmount = roundMoney((subtotal * taxRate) / 100);

    return {
      subtotal,
      taxRate,
      taxAmount,
      total: roundMoney(subtotal + taxAmount),
    };
  };

  const totals = useMemo(() => {
    let subtotal = 0;
    let taxAmount = 0;
    let grossTotal = 0;

    cart.forEach((item) => {
      const line = calculateLine(item.menuItem, item.quantity);
      subtotal = roundMoney(subtotal + line.subtotal);
      taxAmount = roundMoney(taxAmount + line.taxAmount);
      grossTotal = roundMoney(grossTotal + line.total);
    });

    const percent = Math.max(0, Math.min(100, toNumber(discountPercent)));

    let amount = Math.max(0, toNumber(discountAmountInput));

    if (percent > 0) {
      amount = roundMoney((grossTotal * percent) / 100);
    }

    amount = Math.min(amount, grossTotal);

    return {
      subtotal,
      taxAmount,
      grossTotal,
      discountPercent: roundMoney(percent),
      discountAmount: roundMoney(amount),
      totalAmount: roundMoney(Math.max(0, grossTotal - amount)),
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    cart,
    discountPercent,
    discountAmountInput,
    gstEnabled,
    businessDefaultTaxRate,
  ]);

  // ------------------------------------------------
  // PAYMENT CALCULATIONS
  // ------------------------------------------------

  const getPayment = (totalAmount: number) => {
    if (payMode === "CASH") {
      return {
        cash: roundMoney(totalAmount),
        online: 0,
      };
    }

    if (payMode === "ONLINE") {
      return {
        cash: 0,
        online: roundMoney(totalAmount),
      };
    }

    const cash = roundMoney(Math.max(0, toNumber(cashAmount)));

    if (!onlineTouched) {
      return {
        cash,
        online: roundMoney(Math.max(0, totalAmount - cash)),
      };
    }

    return {
      cash,
      online: roundMoney(Math.max(0, toNumber(onlineAmount))),
    };
  };

  const currentPayment = getPayment(totals.totalAmount);

  const paymentPaid = roundMoney(currentPayment.cash + currentPayment.online);

  const paymentOverpaid = paymentPaid > totals.totalAmount;

  const balanceDue = roundMoney(Math.max(0, totals.totalAmount - paymentPaid));

  // ------------------------------------------------
  // MENU AND CART
  // ------------------------------------------------

  const filteredItems =
    selectedCategory === "all"
      ? menuItems
      : menuItems.filter(
          (item) =>
            item.category &&
            String(item.category.id) === String(selectedCategory),
        );

  const addToCart = (menuItem: MenuItem) => {
    setCart((previous) => {
      const existing = previous.find(
        (item) => String(item.menuItem.id) === String(menuItem.id),
      );

      if (existing) {
        return previous.map((item) =>
          String(item.menuItem.id) === String(menuItem.id)
            ? { ...item, quantity: item.quantity + 1 }
            : item,
        );
      }

      return [...previous, { menuItem, quantity: 1 }];
    });
  };

  const updateQuantity = (id: string | number, change: number) => {
    setCart((previous) =>
      previous
        .map((item) =>
          String(item.menuItem.id) === String(id)
            ? { ...item, quantity: item.quantity + change }
            : item,
        )
        .filter((item) => item.quantity > 0),
    );
  };

  const removeFromCart = (id: string | number) => {
    setCart((previous) =>
      previous.filter((item) => String(item.menuItem.id) !== String(id)),
    );
  };

  const totalItems = cart.reduce((total, item) => total + item.quantity, 0);

  // ------------------------------------------------
  // ORDER TYPE AND CHANNEL
  // ------------------------------------------------

  const handleOrderTypeChange = (type: "TAKEAWAY" | "DINE_IN") => {
    if (type === "DINE_IN" && orderChannel !== "POS") {
      Alert.alert(
        "Not available",
        "Swiggy and Zomato orders must be Takeaway.",
      );
      return;
    }

    setOrderType(type);

    if (type === "TAKEAWAY") {
      setSelectedTable(null);
    }
  };

  const handleOrderChannelChange = (channel: string) => {
    setOrderChannel(channel);

    if (channel !== "POS") {
      setOrderType("TAKEAWAY");
      setSelectedTable(null);
    }
  };

  const formatOrderChannel = (channel: string) => {
    if (channel === "SWIGGY") return "Swiggy";
    if (channel === "ZOMATO") return "Zomato";
    return "Direct POS";
  };

  const formatOrderType = (type: string) =>
    type === "DINE_IN" ? "🍽️ DINE IN" : "🥡 TAKEAWAY";

  const handleTableSelect = (table: RestaurantTable) => {
    if (table.status === "OCCUPIED") {
      Alert.alert(
        "Table occupied",
        `${table.tableName} is currently occupied.`,
      );
      return;
    }

    if (table.status === "OUT_OF_SERVICE") {
      Alert.alert("Table unavailable", `${table.tableName} is out of service.`);
      return;
    }

    setSelectedTable(table);
  };

  // ------------------------------------------------
  // PAYMENT MODE
  // ------------------------------------------------

  const handlePayMode = (mode: PayMode) => {
    if (mode === payMode && mode !== "SPLIT") {
      setCashAmount("");
      setOnlineAmount("");
      setOnlineTouched(false);
      setPayMode("SPLIT");
      return;
    }

    if (mode === "SPLIT") {
      setCashAmount("");
      setOnlineAmount("");
      setOnlineTouched(false);
    }

    setPayMode(mode);
  };

  // ------------------------------------------------
  // BUILD INVOICE
  // ------------------------------------------------

  const buildInvoice = (
    action: PendingAction = "bill",
    skipEmptyConfirm = false,
  ): Invoice | null => {
    if (cart.length === 0) {
      Alert.alert("Empty cart", "Please add at least one item.");
      return null;
    }

    if (orderType === "DINE_IN" && !selectedTable) {
      Alert.alert("Select table", "Please select a table for Dine In.");
      return null;
    }

    if (orderChannel !== "POS" && orderType !== "TAKEAWAY") {
      Alert.alert(
        "Invalid order type",
        "Swiggy and Zomato orders must be Takeaway.",
      );
      return null;
    }

    const payment = getPayment(totals.totalAmount);
    const paid = roundMoney(payment.cash + payment.online);

    if (paid > totals.totalAmount) {
      Alert.alert(
        "Payment error",
        "Cash + online amount cannot exceed the final bill amount.",
      );
      return null;
    }

    if (!skipEmptyConfirm && paid <= 0 && totals.totalAmount > 0) {
      setPendingAction(action);
      setShowEmptyPayConfirm(true);
      return null;
    }

    const invoiceItems: InvoiceItem[] = cart.map((item) => {
      const line = calculateLine(item.menuItem, item.quantity);

      return {
        id: item.menuItem.id,
        name: item.menuItem.name,
        price: roundMoney(item.menuItem.price),
        quantity: item.quantity,
        taxRate: line.taxRate,
        taxAmount: line.taxAmount,
        subtotal: line.subtotal,
        lineTotal: line.total,
      };
    });

    return {
      orderNumber: `POS-${Date.now()}`,
      orderType,
      orderChannel,
      table: selectedTable,
      specialInstructions,
      createdAt: new Date().toISOString(),

      gstEnabled,
      taxInclusive: false,
      defaultTaxRate: businessDefaultTaxRate,

      subtotal: totals.subtotal,
      taxAmount: totals.taxAmount,
      grossTotal: totals.grossTotal,
      discountPercent: totals.discountPercent,
      discountAmount: totals.discountAmount,
      totalAmount: totals.totalAmount,

      cashAmount: payment.cash,
      onlineAmount: payment.online,
      paidAmount: paid,
      balanceDue: roundMoney(totals.totalAmount - paid),

      paymentStatus:
        paid >= totals.totalAmount
          ? "PAID"
          : paid > 0
            ? "PARTIALLY_PAID"
            : "UNPAID",

      items: invoiceItems,
    };
  };

  // ------------------------------------------------
  // BACKEND ORDER PAYLOAD
  // Send original menu item price. Backend calculates GST.
  // ------------------------------------------------

  const buildOrderPayload = (invoice: Invoice) => ({
    orderNumber: invoice.orderNumber,
    orderType: invoice.orderType,
    orderChannel: invoice.orderChannel || "POS",

    tableId: invoice.orderType === "DINE_IN" ? invoice.table?.id : null,

    specialInstructions: invoice.specialInstructions || null,

    discountPercent: toNumber(invoice.discountPercent),
    discountAmount: toNumber(invoice.discountAmount),

    cashAmount: toNumber(invoice.cashAmount),
    onlineAmount: toNumber(invoice.onlineAmount),

    items: invoice.items.map((item) => ({
      menuItemId: item.id,
      quantity: item.quantity,
      price: item.price,
      specialInstructions: null,
      taxRate: item.taxRate,
    })),
  });

  // ------------------------------------------------
  // INVOICE PREVIEW
  // ------------------------------------------------

  const handleGenerateBill = (skipEmptyConfirm = false) => {
    const invoice = buildInvoice("bill", skipEmptyConfirm);

    if (!invoice) return false;

    setShowEmptyPayConfirm(false);
    setPendingAction(null);
    setInvoiceData(invoice);
    setShowInvoice(true);
    setShowCart(false);

    return true;
  };

  // ------------------------------------------------
  // RESET AFTER SUCCESSFUL SAVE
  // ------------------------------------------------

  const resetAfterSave = () => {
    setCart([]);
    setOrderType("TAKEAWAY");
    setOrderChannel("POS");
    setSelectedTable(null);

    setDiscountPercent("");
    setDiscountAmountInput("");

    setCashAmount("");
    setOnlineAmount("");
    setOnlineTouched(false);
    setPayMode("SPLIT");

    setSpecialInstructions("");

    setInvoiceData(null);
    setShowInvoice(false);
    setShowCart(false);
    setShowEmptyPayConfirm(false);
    setPendingAction(null);
  };

  // ------------------------------------------------
  // SAVE ORDER
  // ------------------------------------------------

  const showSaveError = (error: any) => {
    console.error("Direct POS order failed:", error);
    console.error("Server response:", error?.response?.data);

    const serverMessage = error?.response?.data;

    Alert.alert(
      "Order failed",
      typeof serverMessage === "string"
        ? serverMessage
        : serverMessage?.message || "Unable to save order.",
    );
  };

  const saveOrder = async (invoice: Invoice) => {
    await createDirectOrder(buildOrderPayload(invoice));
    await loadTables();
  };

  const handleDone = async (skipEmptyConfirm = false) => {
    if (isProcessing) return;

    const invoice = buildInvoice("done", skipEmptyConfirm);
    if (!invoice) return;

    setShowEmptyPayConfirm(false);
    setPendingAction(null);
    setIsProcessing(true);

    try {
      await saveOrder(invoice);
      resetAfterSave();
      setNotice(`Order ${invoice.orderNumber} saved successfully.`);
    } catch (error) {
      showSaveError(error);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleInvoiceDone = async () => {
    if (!invoiceData || isProcessing) return;

    setIsProcessing(true);

    try {
      await saveOrder(invoiceData);
      resetAfterSave();
      Alert.alert("Success", "Order saved successfully.");
    } catch (error) {
      showSaveError(error);
    } finally {
      setIsProcessing(false);
    }
  };

  // ------------------------------------------------
  // HTML RECEIPT (used for PDF and the system-print fallback)
  // ------------------------------------------------

  const buildReceiptHtml = (invoice: Invoice) => {
    const business = businessProfile || {};

    const address = [
      business.addressLine1,
      business.addressLine2,
      business.city,
      business.state,
      business.pinCode,
    ]
      .filter(Boolean)
      .join(", ");

    const itemRows = invoice.items
      .map(
        (item) => `
          <tr>
            <td>
              ${escapeHtml(item.name)}
              <br/>
              <small>${item.quantity} × ${escapeHtml(formatCurrency(item.price))}</small>
              ${
                invoice.gstEnabled && item.taxRate > 0
                  ? `<br/><small>GST ${item.taxRate}%: ${escapeHtml(formatCurrency(item.taxAmount))}</small>`
                  : ""
              }
            </td>
            <td class="right">${escapeHtml(formatCurrency(item.lineTotal))}</td>
          </tr>
        `,
      )
      .join("");

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1"/>
        <style>
- { box-sizing: border-box; }
          body {
            font-family: Arial, sans-serif;
            color: #111;
            width: 100%;
            margin: 0;
            padding: 12px;
            font-size: 12px;
          }
          .center { text-align: center; }
          .right { text-align: right; }
          h2 { font-size: 19px; margin: 4px 0; }
          p { margin: 4px 0; }
          hr { border: 0; border-top: 1px dashed #555; margin: 10px 0; }
          table { width: 100%; border-collapse: collapse; }
          td { padding: 6px 2px; vertical-align: top; }
          .total { font-size: 17px; font-weight: bold; }
          .small { font-size: 10px; }
          .bold { font-weight: bold; }
        </style>
      </head>
      <body>
        <div class="center">
          ${
            logoUrl
              ? `<img src="${escapeHtml(logoUrl)}" style="max-width:110px;max-height:65px;object-fit:contain;margin-bottom:5px"/>`
              : ""
          }
          <h2>${escapeHtml(business.businessName || "Restaurant POS")}</h2>
          ${address ? `<p>${escapeHtml(address)}</p>` : ""}
          ${business.phone ? `<p>Tel: ${escapeHtml(business.phone)}</p>` : ""}
          ${business.gstin ? `<p class="bold">GSTIN: ${escapeHtml(business.gstin)}</p>` : ""}
        </div>

        <hr/>

        <p><b>Order:</b> ${escapeHtml(invoice.orderNumber)}</p>
        <p><b>Type:</b> ${escapeHtml(invoice.orderType)}</p>
        <p><b>Channel:</b> ${escapeHtml(formatOrderChannel(invoice.orderChannel))}</p>
        ${
          invoice.table
            ? `<p><b>Table:</b> ${escapeHtml(invoice.table.tableName)}</p>`
            : ""
        }
        <p class="small">${escapeHtml(new Date(invoice.createdAt).toLocaleString("en-IN"))}</p>

        <hr/>

        <table>${itemRows}</table>

        <hr/>

        <table>
          <tr><td>Sub-total</td><td class="right">${escapeHtml(formatCurrency(invoice.subtotal))}</td></tr>
          ${
            invoice.gstEnabled
              ? `<tr><td>GST</td><td class="right">${escapeHtml(formatCurrency(invoice.taxAmount))}</td></tr>`
              : ""
          }
          ${
            invoice.discountAmount > 0
              ? `<tr><td>Discount</td><td class="right">-${escapeHtml(formatCurrency(invoice.discountAmount))}</td></tr>`
              : ""
          }
          <tr class="total"><td>TOTAL</td><td class="right">${escapeHtml(formatCurrency(invoice.totalAmount))}</td></tr>
        </table>

        <hr/>

        <table>
          <tr><td>Cash</td><td class="right">${escapeHtml(formatCurrency(invoice.cashAmount))}</td></tr>
          <tr><td>Online</td><td class="right">${escapeHtml(formatCurrency(invoice.onlineAmount))}</td></tr>
          <tr><td>Total Paid</td><td class="right">${escapeHtml(formatCurrency(invoice.paidAmount))}</td></tr>
          <tr class="bold"><td>Balance Due</td><td class="right">${escapeHtml(formatCurrency(invoice.balanceDue))}</td></tr>
        </table>

        <p class="right bold">${escapeHtml(invoice.paymentStatus)}</p>

        ${
          invoice.specialInstructions
            ? `<hr/><p><b>Notes:</b> ${escapeHtml(invoice.specialInstructions)}</p>`
            : ""
        }

        <hr/>
        <p class="center">Thank you for your purchase!</p>
      </body>
      </html>
    `;
  };

  // ------------------------------------------------
  // PRINT RECEIPT — Bluetooth thermal printer (ESC/POS)
  // ------------------------------------------------

  const printViaSystemDialog = async (invoice: Invoice) => {
    try {
      await Print.printAsync({ html: buildReceiptHtml(invoice) });
    } catch (error) {
      console.error("System print failed:", error);
      Alert.alert("Print error", "Unable to open the system print dialog.");
    }
  };

  const printReceipt = async (invoice: Invoice): Promise<boolean> => {
    try {
      await printInvoice(invoice, businessProfile || {}, logoUrl);
      return true;
    } catch (error: any) {
      console.error("Bluetooth print failed:", error);

      Alert.alert(
        "Print failed",
        error?.message || "Could not print the receipt.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Printer settings", onPress: () => setBtOpen(true) },
          {
            text: "System print",
            onPress: () => void printViaSystemDialog(invoice),
          },
        ],
      );

      return false;
    }
  };

  const handlePrint = async () => {
    if (!invoiceData) return;
    await printReceipt(invoiceData);
  };

  // ------------------------------------------------
  // SAVE AND PRINT
  // ------------------------------------------------

  const handleSaveAndPrint = async (skipEmptyConfirm = false) => {
    if (isProcessing) return;

    const invoice = buildInvoice("print", skipEmptyConfirm);
    if (!invoice) return;

    setShowEmptyPayConfirm(false);
    setPendingAction(null);
    setIsProcessing(true);

    try {
      await saveOrder(invoice);

      // Save first. A printer failure must not lose the saved order.
      resetAfterSave();

      const printed = await printReceipt(invoice);

      setNotice(
        printed
          ? `Order ${invoice.orderNumber} saved and printed.`
          : `Order ${invoice.orderNumber} saved. Printing was not completed.`,
      );
    } catch (error) {
      showSaveError(error);
    } finally {
      setIsProcessing(false);
    }
  };

  // ------------------------------------------------
  // EMPTY PAYMENT CONFIRMATION
  // ------------------------------------------------

  const handleConfirmUnpaid = () => {
    const action = pendingAction;

    setShowEmptyPayConfirm(false);
    setPendingAction(null);

    if (action === "print") {
      handleSaveAndPrint(true);
      return;
    }

    if (action === "done") {
      handleDone(true);
      return;
    }

    handleGenerateBill(true);
  };

  // ------------------------------------------------
  // PDF EXPORT
  // ------------------------------------------------

  const handleDownloadPDF = async () => {
    if (!invoiceData) return;

    try {
      const result = await Print.printToFileAsync({
        html: buildReceiptHtml(invoiceData),
      });

      const canShare = await Sharing.isAvailableAsync();

      if (canShare) {
        await Sharing.shareAsync(result.uri, {
          mimeType: "application/pdf",
          dialogTitle: `Invoice ${invoiceData.orderNumber}`,
          UTI: "com.adobe.pdf",
        });
      } else {
        await Share.share({
          message: `Invoice PDF: ${result.uri}`,
        });
      }
    } catch (error) {
      console.error("PDF generation failed:", error);
      Alert.alert("PDF error", "Failed to generate or share the invoice PDF.");
    }
  };

  // ------------------------------------------------
  // TEST PRINT (Bluetooth)
  // ------------------------------------------------

  const handleTestPrint = async () => {
    if (testing) return;
    setTesting(true);

    try {
      await printSampleReceipt();
    } catch (error: any) {
      Alert.alert("Print failed", error?.message || "Could not print.", [
        { text: "OK", style: "cancel" },
        { text: "Printer settings", onPress: () => setBtOpen(true) },
      ]);
    } finally {
      setTesting(false);
    }
  };

  // ------------------------------------------------
  // REUSABLE SMALL COMPONENTS
  // ------------------------------------------------

  const SectionTitle = ({
    title,
    subtitle,
  }: {
    title: string;
    subtitle?: string;
  }) => (
    <View style={styles.sectionHeading}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}
    </View>
  );

  const ActionButton = ({
    label,
    onPress,
    variant = "primary",
    disabled = false,
  }: {
    label: string;
    onPress: () => void;
    variant?: "primary" | "secondary" | "green" | "danger";
    disabled?: boolean;
  }) => (
    <TouchableOpacity
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.actionButton,
        variant === "primary" && styles.primaryButton,
        variant === "secondary" && styles.secondaryButton,
        variant === "green" && styles.greenButton,
        variant === "danger" && styles.dangerButton,
        disabled && styles.disabledButton,
      ]}
      activeOpacity={0.8}
    >
      <Text
        style={[
          styles.actionButtonText,
          variant === "secondary" && styles.secondaryButtonText,
          variant === "danger" && styles.dangerButtonText,
        ]}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );

  const printerDotColor =
    printerStatus === "connected"
      ? COLORS.herb
      : printerStatus === "connecting"
        ? COLORS.amber
        : COLORS.chili;

  const printerStatusText = !printerName
    ? "No printer selected"
    : printerStatus === "connected"
      ? "Connected"
      : printerStatus === "connecting"
        ? "Connecting…"
        : "Disconnected · reconnecting automatically";

  // ------------------------------------------------
  // CART CONTENT
  // ------------------------------------------------

  const renderCartContent = () => (
    <>
      {cart.length === 0 ? (
        <View style={styles.emptyCart}>
          <Text style={styles.emptyCartIcon}>🛒</Text>
          <Text style={styles.emptyCartTitle}>Cart is empty</Text>
          <Text style={styles.mutedText}>Add menu items to continue.</Text>
        </View>
      ) : (
        cart.map((item) => {
          const line = calculateLine(item.menuItem, item.quantity);

          return (
            <View key={String(item.menuItem.id)} style={styles.cartLine}>
              <View style={styles.cartLineTop}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.cartItemName}>{item.menuItem.name}</Text>
                  <Text style={styles.mutedText}>
                    {formatCurrency(item.menuItem.price)} each
                  </Text>
                  {gstEnabled && line.taxRate > 0 ? (
                    <Text style={styles.mutedText}>
                      GST {line.taxRate}% + {formatCurrency(line.taxAmount)}
                    </Text>
                  ) : null}
                </View>

                <TouchableOpacity
                  onPress={() => removeFromCart(item.menuItem.id)}
                  style={styles.removeButton}
                >
                  <Text style={styles.removeButtonText}>Remove</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.cartLineBottom}>
                <View style={styles.quantityControls}>
                  <TouchableOpacity
                    style={styles.quantityButton}
                    onPress={() => updateQuantity(item.menuItem.id, -1)}
                  >
                    <Text style={styles.quantityButtonText}>−</Text>
                  </TouchableOpacity>

                  <Text style={styles.quantityText}>{item.quantity}</Text>

                  <TouchableOpacity
                    style={styles.quantityButton}
                    onPress={() => updateQuantity(item.menuItem.id, 1)}
                  >
                    <Text style={styles.quantityButtonText}>+</Text>
                  </TouchableOpacity>
                </View>

                <Text style={styles.cartLineTotal}>
                  {formatCurrency(line.total)}
                </Text>
              </View>
            </View>
          );
        })
      )}

      <View style={styles.notesContainer}>
        <Text style={styles.fieldLabel}>Order Notes</Text>
        <TextInput
          value={specialInstructions}
          onChangeText={setSpecialInstructions}
          style={[styles.input, styles.notesInput]}
          multiline
          maxLength={500}
          placeholder="e.g. Less spicy, extra sauce, no onion..."
          placeholderTextColor={COLORS.stoneLight}
        />
        <Text style={styles.characterCount}>
          {specialInstructions.length}/500
        </Text>
      </View>

      <View style={styles.divider} />

      <View style={styles.rowBetween}>
        <Text style={styles.mutedText}>
          {totalItems} item{totalItems !== 1 ? "s" : ""}
        </Text>
      </View>

      {/* DISCOUNT */}

      <View style={styles.paymentPanel}>
        <Text style={styles.panelTitle}>Discount</Text>

        <View style={styles.twoColumns}>
          <View style={styles.flexOne}>
            <Text style={styles.fieldLabel}>Discount (%)</Text>
            <TextInput
              style={styles.input}
              keyboardType="decimal-pad"
              value={discountPercent}
              onChangeText={(value) => {
                const cleaned = cleanNumberInput(value);
                setDiscountPercent(Number(cleaned) > 100 ? "100" : cleaned);
              }}
              placeholder="0"
              placeholderTextColor={COLORS.stoneLight}
            />
          </View>

          <View style={styles.flexOne}>
            <Text style={styles.fieldLabel}>Fixed Discount (₹)</Text>
            <TextInput
              style={styles.input}
              keyboardType="decimal-pad"
              value={
                Number(discountPercent) > 0
                  ? String(totals.discountAmount)
                  : discountAmountInput
              }
              onChangeText={(value) => {
                setDiscountPercent("");
                setDiscountAmountInput(cleanNumberInput(value));
              }}
              placeholder="0.00"
              placeholderTextColor={COLORS.stoneLight}
            />
          </View>
        </View>
      </View>

      {/* TOTALS */}

      <View style={styles.totalRows}>
        <View style={styles.rowBetween}>
          <Text style={styles.summaryLabel}>Sub-total</Text>
          <Text style={styles.summaryValue}>
            {formatCurrency(totals.subtotal)}
          </Text>
        </View>

        {gstEnabled && totals.taxAmount > 0 ? (
          <View style={[styles.rowBetween, styles.rowGap]}>
            <Text style={styles.summaryLabel}>GST</Text>
            <Text style={styles.summaryValue}>
              {formatCurrency(totals.taxAmount)}
            </Text>
          </View>
        ) : null}

        {totals.discountAmount > 0 ? (
          <View style={[styles.rowBetween, styles.rowGap]}>
            <Text style={styles.discountText}>
              Discount
              {totals.discountPercent > 0
                ? ` (${totals.discountPercent}%)`
                : ""}
            </Text>
            <Text style={styles.discountText}>
              -{formatCurrency(totals.discountAmount)}
            </Text>
          </View>
        ) : null}

        <View style={[styles.rowBetween, { marginTop: 12 }]}>
          <Text style={styles.grandTotalLabel}>Total</Text>
          <Text style={styles.grandTotalValue}>
            {formatCurrency(totals.totalAmount)}
          </Text>
        </View>
      </View>

      {/* PAYMENT */}

      <View style={styles.paymentPanel}>
        <Text style={styles.panelTitle}>Payment</Text>

        <View style={styles.paymentModes}>
          {(
            [
              ["CASH", "Full Cash"],
              ["ONLINE", "Full Online"],
              ["SPLIT", "Split"],
            ] as [PayMode, string][]
          ).map(([mode, label]) => (
            <TouchableOpacity
              key={mode}
              style={[
                styles.paymentModeButton,
                payMode === mode && styles.paymentModeActive,
              ]}
              onPress={() => handlePayMode(mode)}
            >
              <Text
                style={[
                  styles.paymentModeText,
                  payMode === mode && styles.paymentModeTextActive,
                ]}
              >
                {label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {payMode === "SPLIT" ? (
          <View style={styles.twoColumns}>
            <View style={styles.flexOne}>
              <Text style={styles.fieldLabel}>Cash Amount (₹)</Text>
              <TextInput
                style={styles.input}
                keyboardType="decimal-pad"
                value={cashAmount}
                onChangeText={(value) => setCashAmount(cleanNumberInput(value))}
                placeholder="0.00"
                placeholderTextColor={COLORS.stoneLight}
              />
            </View>

            <View style={styles.flexOne}>
              <Text style={styles.fieldLabel}>Online Amount (₹)</Text>
              <TextInput
                style={styles.input}
                keyboardType="decimal-pad"
                value={
                  onlineTouched
                    ? onlineAmount
                    : String(currentPayment.online || "")
                }
                onChangeText={(value) => {
                  setOnlineTouched(true);
                  setOnlineAmount(cleanNumberInput(value));
                }}
                placeholder="0.00"
                placeholderTextColor={COLORS.stoneLight}
              />
            </View>
          </View>
        ) : (
          <View style={styles.rowBetween}>
            <Text style={styles.summaryLabel}>
              {payMode === "CASH" ? "Cash" : "Online"}
            </Text>
            <Text style={styles.summaryValue}>
              {formatCurrency(totals.totalAmount)}
            </Text>
          </View>
        )}

        {payMode === "SPLIT" && !onlineTouched ? (
          <Text style={styles.hintText}>
            Online fills the remaining balance automatically.
          </Text>
        ) : null}

        <View style={styles.divider} />

        <View style={styles.rowBetween}>
          <Text style={styles.summaryLabel}>Paid</Text>
          <Text style={styles.summaryValue}>{formatCurrency(paymentPaid)}</Text>
        </View>

        <View style={[styles.rowBetween, styles.rowGap]}>
          <Text style={styles.summaryLabel}>Balance Due</Text>
          <Text style={styles.summaryValue}>{formatCurrency(balanceDue)}</Text>
        </View>

        {paymentOverpaid ? (
          <Text style={styles.errorText}>
            Cash + online cannot be greater than the final bill.
          </Text>
        ) : null}
      </View>

      {/* ORDER ACTIONS */}

      <View style={[styles.twoColumns, { marginTop: 16 }]}>
        <View style={styles.flexOne}>
          <ActionButton
            label={isProcessing ? "Saving..." : "✓ Done"}
            onPress={() => handleDone()}
            disabled={cart.length === 0 || isProcessing || paymentOverpaid}
          />
        </View>

        <View style={styles.flexOne}>
          <ActionButton
            label={isProcessing ? "Saving..." : "🖨 Save & Print"}
            variant="green"
            onPress={() => handleSaveAndPrint()}
            disabled={cart.length === 0 || isProcessing || paymentOverpaid}
          />
        </View>
      </View>

      <View style={{ marginTop: 10 }}>
        <ActionButton
          label="🧾 Preview Bill"
          variant="secondary"
          onPress={() => handleGenerateBill()}
          disabled={cart.length === 0 || isProcessing || paymentOverpaid}
        />
      </View>
    </>
  );

  // ------------------------------------------------
  // INVOICE MODAL
  // ------------------------------------------------

  const renderInvoice = () => {
    if (!invoiceData) return null;

    const invoice = invoiceData;
    const business = businessProfile || {};

    return (
      <Modal
        visible={showInvoice}
        animationType="slide"
        presentationStyle="pageSheet"
        statusBarTranslucent
        navigationBarTranslucent
        onRequestClose={() => setShowInvoice(false)}
      >
        <View style={styles.modalScreen}>
          <View style={[styles.modalHeader, { paddingTop: 15 + modalTopPad }]}>
            <Text style={styles.modalTitle}>Invoice Preview</Text>
            <TouchableOpacity
              onPress={() => setShowInvoice(false)}
              hitSlop={10}
            >
              <Text style={styles.closeText}>Close</Text>
            </TouchableOpacity>
          </View>

          <ScrollView contentContainerStyle={styles.invoiceScroll}>
            <View style={styles.receipt}>
              <View style={styles.receiptCenter}>
                {logoUrl ? (
                  <Image
                    source={{ uri: logoUrl }}
                    style={styles.receiptLogo}
                    resizeMode="contain"
                  />
                ) : null}

                <Text style={styles.receiptBusinessName}>
                  {business.businessName || "Restaurant POS"}
                </Text>

                {business.addressLine1 ? (
                  <Text style={styles.receiptMuted}>
                    {business.addressLine1}
                  </Text>
                ) : null}

                {[business.city, business.state, business.pinCode].filter(
                  Boolean,
                ).length > 0 ? (
                  <Text style={styles.receiptMuted}>
                    {[business.city, business.state, business.pinCode]
                      .filter(Boolean)
                      .join(", ")}
                  </Text>
                ) : null}

                {business.phone ? (
                  <Text style={styles.receiptMuted}>Tel: {business.phone}</Text>
                ) : null}

                {business.gstin ? (
                  <Text style={styles.receiptBold}>
                    GSTIN: {business.gstin}
                  </Text>
                ) : null}
              </View>

              <View style={styles.receiptDivider} />

              <ReceiptRow label="Order" value={invoice.orderNumber} />
              <ReceiptRow
                label="Type"
                value={formatOrderType(invoice.orderType)}
              />
              <ReceiptRow
                label="Channel"
                value={formatOrderChannel(invoice.orderChannel)}
              />

              {invoice.table ? (
                <ReceiptRow label="Table" value={invoice.table.tableName} />
              ) : null}

              <ReceiptRow
                label="Date"
                value={new Date(invoice.createdAt).toLocaleString("en-IN")}
              />

              <View style={styles.receiptDivider} />

              {invoice.items.map((item) => (
                <View key={String(item.id)} style={styles.receiptItem}>
                  <ReceiptRow
                    label={`${item.name} × ${item.quantity}`}
                    value={formatCurrency(item.subtotal)}
                  />

                  {invoice.gstEnabled && item.taxRate > 0 ? (
                    <ReceiptRow
                      label={`GST ${item.taxRate}%`}
                      value={formatCurrency(item.taxAmount)}
                      muted
                    />
                  ) : null}

                  <ReceiptRow
                    label="Item Total"
                    value={formatCurrency(item.lineTotal)}
                    bold
                  />
                </View>
              ))}

              <View style={styles.receiptDivider} />

              <ReceiptRow
                label="Sub-total"
                value={formatCurrency(invoice.subtotal)}
              />

              {invoice.gstEnabled && invoice.taxAmount > 0 ? (
                <ReceiptRow
                  label="GST"
                  value={formatCurrency(invoice.taxAmount)}
                />
              ) : null}

              {invoice.discountAmount > 0 ? (
                <ReceiptRow
                  label="Discount"
                  value={`-${formatCurrency(invoice.discountAmount)}`}
                />
              ) : null}

              <View style={styles.receiptTotal}>
                <Text style={styles.receiptTotalLabel}>TOTAL</Text>
                <Text style={styles.receiptTotalValue}>
                  {formatCurrency(invoice.totalAmount)}
                </Text>
              </View>

              <View style={styles.receiptDivider} />

              <ReceiptRow
                label="Cash"
                value={formatCurrency(invoice.cashAmount)}
              />
              <ReceiptRow
                label="Online"
                value={formatCurrency(invoice.onlineAmount)}
              />
              <ReceiptRow
                label="Total Paid"
                value={formatCurrency(invoice.paidAmount)}
              />
              <ReceiptRow
                label="Balance Due"
                value={formatCurrency(invoice.balanceDue)}
                bold
              />

              <Text style={styles.receiptStatus}>{invoice.paymentStatus}</Text>

              {invoice.specialInstructions ? (
                <>
                  <View style={styles.receiptDivider} />
                  <Text style={styles.receiptNote}>
                    Notes: {invoice.specialInstructions}
                  </Text>
                </>
              ) : null}

              <Text style={styles.receiptThankYou}>
                Thank you for your purchase!
              </Text>
            </View>
          </ScrollView>

          <View style={styles.invoiceActions}>
            <View style={styles.flexOne}>
              <ActionButton
                label="Back"
                variant="secondary"
                onPress={() => setShowInvoice(false)}
              />
            </View>
            <View style={styles.flexOne}>
              <ActionButton
                label="🖨 Print"
                variant="green"
                onPress={handlePrint}
              />
            </View>
            <View style={styles.flexOne}>
              <ActionButton
                label="PDF"
                variant="secondary"
                onPress={handleDownloadPDF}
              />
            </View>
          </View>

          <View
            style={{
              paddingHorizontal: 16,
              paddingTop: 10,
              paddingBottom: modalBottomPad + 6,
            }}
          >
            <ActionButton
              label={isProcessing ? "Saving Order..." : "✓ Done & Save Order"}
              onPress={handleInvoiceDone}
              disabled={isProcessing}
            />
            <Text style={styles.modalHint}>
              This order will be saved directly to Order History.
            </Text>
          </View>
        </View>
      </Modal>
    );
  };

  // ------------------------------------------------
  // MAIN SCREEN
  // ------------------------------------------------

  return (
    <KeyboardAvoidingView
      style={styles.screen}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={styles.screen}>
        <ScrollView
          style={styles.mainScroll}
          contentContainerStyle={styles.mainContent}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {notice ? (
            <View style={styles.notice}>
              <Text style={styles.noticeText}>{notice}</Text>
            </View>
          ) : null}

          {/* HEADER */}
          <View style={styles.header}>
            <View style={{ flex: 1 }}>
              <View style={styles.titleLine}>
                <Text style={styles.pageTitle}>Direct POS</Text>
                <Text style={styles.directBadge}>DIRECT</Text>
              </View>

              <Text style={styles.pageSubtitle}>
                Fast billing without the kitchen queue
              </Text>

              {gstEnabled ? (
                <Text style={styles.gstNote}>
                  GST Enabled • GST added on top • Default GST{" "}
                  {businessDefaultTaxRate}%
                </Text>
              ) : null}
            </View>

            <TouchableOpacity
              style={styles.cartToggle}
              onPress={() => setShowCart(true)}
            >
              <Text style={styles.cartToggleText}>
                🛒 View Cart ({totalItems})
              </Text>
            </TouchableOpacity>
          </View>

          {/* ORDER TYPE */}

          <View style={styles.panel}>
            <SectionTitle
              title="Order Type"
              subtitle="Select how this customer is ordering"
            />

            <View style={styles.twoColumns}>
              <TouchableOpacity
                style={[
                  styles.typeCard,
                  orderType === "TAKEAWAY" && styles.typeCardHerb,
                ]}
                onPress={() => handleOrderTypeChange("TAKEAWAY")}
              >
                <Text style={styles.typeIcon}>🥡</Text>
                <Text style={styles.typeTitle}>Takeaway</Text>
                <Text style={styles.typeSubtitle}>
                  Customer takes the order
                </Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[
                  styles.typeCard,
                  orderType === "DINE_IN" && styles.typeCardChili,
                  orderChannel !== "POS" && styles.disabledCard,
                ]}
                disabled={orderChannel !== "POS"}
                onPress={() => handleOrderTypeChange("DINE_IN")}
              >
                <Text style={styles.typeIcon}>🍽️</Text>
                <Text style={styles.typeTitle}>Dine In</Text>
                <Text style={styles.typeSubtitle}>
                  Customer eats at restaurant
                </Text>
              </TouchableOpacity>
            </View>
          </View>

          {/* ORDER CHANNEL */}

          <View style={styles.panel}>
            <SectionTitle
              title="Order Channel"
              subtitle="Record where this order came from"
            />

            <View style={styles.threeColumns}>
              {[
                {
                  value: "POS",
                  label: "Direct POS",
                  detail: "Walk-in / counter",
                },
                {
                  value: "SWIGGY",
                  label: "Swiggy",
                  detail: "Marketplace order",
                },
                {
                  value: "ZOMATO",
                  label: "Zomato",
                  detail: "Marketplace order",
                },
              ].map((channel) => (
                <TouchableOpacity
                  key={channel.value}
                  style={[
                    styles.channelCard,
                    orderChannel === channel.value && styles.typeCardChili,
                  ]}
                  onPress={() => handleOrderChannelChange(channel.value)}
                >
                  <Text style={styles.channelTitle}>{channel.label}</Text>
                  <Text style={styles.typeSubtitle}>{channel.detail}</Text>
                </TouchableOpacity>
              ))}
            </View>
          </View>

          {/* TABLE SELECTION */}

          {orderType === "DINE_IN" ? (
            <View style={styles.panel}>
              <View style={styles.rowBetween}>
                <SectionTitle
                  title="Select Table"
                  subtitle="Choose an available table"
                />

                {selectedTable ? (
                  <TouchableOpacity onPress={() => setSelectedTable(null)}>
                    <Text style={styles.clearText}>Clear</Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              {loadingTables ? (
                <ActivityIndicator color={COLORS.chili} />
              ) : tables.filter((table) => table.active !== false).length ===
                0 ? (
                <Text style={styles.emptyMessage}>
                  No restaurant tables found.
                </Text>
              ) : (
                <View style={styles.tableGrid}>
                  {tables
                    .filter((table) => table.active !== false)
                    .map((table) => {
                      const selected =
                        String(selectedTable?.id) === String(table.id);

                      const occupied = table.status === "OCCUPIED";
                      const unavailable = table.status === "OUT_OF_SERVICE";

                      return (
                        <TouchableOpacity
                          key={String(table.id)}
                          disabled={occupied || unavailable}
                          onPress={() => handleTableSelect(table)}
                          style={[
                            styles.tableCard,
                            selected && styles.selectedTableCard,
                            occupied && styles.occupiedTableCard,
                            unavailable && styles.unavailableTableCard,
                          ]}
                        >
                          <Text style={styles.tableName}>
                            {table.tableName || `Table ${table.id}`}
                          </Text>
                          <Text style={styles.typeSubtitle}>
                            Capacity: {table.capacity || "-"}
                          </Text>
                          <Text style={styles.tableStatus}>
                            {selected
                              ? "Selected"
                              : occupied
                                ? "Occupied"
                                : unavailable
                                  ? "Out of Service"
                                  : "Available"}
                          </Text>
                        </TouchableOpacity>
                      );
                    })}
                </View>
              )}

              {!selectedTable ? (
                <Text style={styles.errorText}>Please select a table.</Text>
              ) : (
                <View style={styles.selectedTableBanner}>
                  <Text style={styles.selectedTableLabel}>SELECTED TABLE</Text>
                  <Text style={styles.selectedTableName}>
                    🍽️ {selectedTable.tableName}
                  </Text>
                  <Text style={styles.selectedTableLabel}>
                    Capacity: {selectedTable.capacity}
                  </Text>
                </View>
              )}
            </View>
          ) : null}

          {/* CATEGORY FILTER */}

          <View style={styles.categoryHeading}>
            <Text style={styles.sectionTitle}>Menu Categories</Text>
            {loadingCategories ? (
              <ActivityIndicator size="small" color={COLORS.chili} />
            ) : null}
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            style={styles.categoryScroll}
            contentContainerStyle={styles.categoryContent}
          >
            <TouchableOpacity
              onPress={() => setSelectedCategory("all")}
              style={[
                styles.categoryPill,
                selectedCategory === "all" && styles.categoryPillActive,
              ]}
            >
              <Text
                style={[
                  styles.categoryPillText,
                  selectedCategory === "all" && styles.categoryPillTextActive,
                ]}
              >
                All Items
              </Text>
            </TouchableOpacity>

            {categories.map((category) => {
              const active = String(selectedCategory) === String(category.id);

              return (
                <TouchableOpacity
                  key={String(category.id)}
                  onPress={() => setSelectedCategory(category.id)}
                  style={[
                    styles.categoryPill,
                    active && styles.categoryPillActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.categoryPillText,
                      active && styles.categoryPillTextActive,
                    ]}
                  >
                    {category.name}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>

          {/* MENU ITEMS */}

          {loadingMenu ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="large" color={COLORS.chili} />
              <Text style={styles.mutedText}>Loading menu...</Text>
            </View>
          ) : filteredItems.length === 0 ? (
            <View style={styles.loadingBox}>
              <Text style={styles.emptyMessage}>No menu items available.</Text>
            </View>
          ) : (
            <View style={styles.menuGrid}>
              {filteredItems.map((item) => (
                <TouchableOpacity
                  key={String(item.id)}
                  style={styles.menuCard}
                  onPress={() => addToCart(item)}
                  activeOpacity={0.8}
                >
                  {menuItemImages[String(item.id)] ? (
                    <Image
                      source={{
                        uri: menuItemImages[String(item.id)],
                      }}
                      style={styles.menuImage}
                      resizeMode="cover"
                      onError={() => {
                        setMenuItemImages((previous) => {
                          const updated = { ...previous };
                          delete updated[String(item.id)];
                          return updated;
                        });
                      }}
                    />
                  ) : (
                    <View style={styles.noImage}>
                      <Text style={styles.noImageIcon}>🍽️</Text>
                    </View>
                  )}

                  <View style={styles.menuCardContent}>
                    <Text style={styles.menuItemName} numberOfLines={2}>
                      {item.name}
                    </Text>

                    <View style={styles.rowBetween}>
                      <Text style={styles.menuPrice}>
                        {formatCurrency(item.price)}
                      </Text>
                      <Text style={styles.addIcon}>＋</Text>
                    </View>

                    {gstEnabled ? (
                      <Text style={styles.menuTax}>
                        GST {getItemTaxRate(item)}% extra
                      </Text>
                    ) : null}
                  </View>
                </TouchableOpacity>
              ))}
            </View>
          )}

          {/* PRINTER AND RECEIPT SETTINGS */}

          <Text style={styles.footer}>SwiftOrder · Direct Billing</Text>
        </ScrollView>

        {/* CART MODAL */}

        <Modal
          visible={showCart}
          animationType="slide"
          presentationStyle="pageSheet"
          statusBarTranslucent
          navigationBarTranslucent
          onRequestClose={() => setShowCart(false)}
        >
          <View style={styles.modalScreen}>
            <View
              style={[styles.modalHeader, { paddingTop: 15 + modalTopPad }]}
            >
              <View>
                <Text style={styles.modalTitle}>Direct Bill</Text>
                <Text style={styles.mutedText}>
                  {formatOrderType(orderType)} ·{" "}
                  {formatOrderChannel(orderChannel)}
                </Text>
              </View>

              <TouchableOpacity onPress={() => setShowCart(false)} hitSlop={10}>
                <Text style={styles.closeText}>Close</Text>
              </TouchableOpacity>
            </View>

            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={[
                styles.cartModalContent,
                { paddingBottom: 40 + modalBottomPad },
              ]}
              keyboardShouldPersistTaps="handled"
            >
              {renderCartContent()}
            </ScrollView>
          </View>
        </Modal>

        {/* EMPTY PAYMENT CONFIRMATION */}

        <Modal
          visible={showEmptyPayConfirm}
          transparent
          animationType="fade"
          statusBarTranslucent
          onRequestClose={() => {
            setShowEmptyPayConfirm(false);
            setPendingAction(null);
          }}
        >
          <View style={styles.confirmOverlay}>
            <View style={styles.confirmCard}>
              <Text style={styles.confirmIcon}>⚠️</Text>
              <Text style={styles.confirmTitle}>Payment is empty</Text>

              <Text style={styles.confirmText}>
                No cash or online amount has been entered. Are you sure this
                bill of{" "}
                <Text style={{ fontWeight: "900" }}>
                  {formatCurrency(totals.totalAmount)}
                </Text>{" "}
                was not paid? It will be saved as UNPAID.
              </Text>

              <View style={styles.twoColumns}>
                <View style={styles.flexOne}>
                  <ActionButton
                    label="Enter payment"
                    variant="secondary"
                    onPress={() => {
                      setShowEmptyPayConfirm(false);
                      setPendingAction(null);
                    }}
                  />
                </View>

                <View style={styles.flexOne}>
                  <ActionButton
                    label="Yes, unpaid"
                    onPress={handleConfirmUnpaid}
                  />
                </View>
              </View>
            </View>
          </View>
        </Modal>

        {renderInvoice()}

        {/* BLUETOOTH PRINTER */}
        <BluetoothPrinterModal
          visible={btOpen}
          onClose={() => setBtOpen(false)}
        />
      </View>
    </KeyboardAvoidingView>
  );
}

// --------------------------------------------------
// RECEIPT ROW
// --------------------------------------------------

function ReceiptRow({
  label,
  value,
  bold = false,
  muted = false,
}: {
  label: string;
  value: string;
  bold?: boolean;
  muted?: boolean;
}) {
  return (
    <View style={styles.receiptRow}>
      <Text
        style={[
          styles.receiptRowText,
          bold && styles.receiptBold,
          muted && styles.receiptMuted,
        ]}
      >
        {label}
      </Text>
      <Text
        style={[
          styles.receiptRowText,
          styles.receiptRight,
          bold && styles.receiptBold,
          muted && styles.receiptMuted,
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

// --------------------------------------------------
// STYLES
// --------------------------------------------------

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  mainScroll: {
    flex: 1,
  },
  mainContent: {
    padding: 15,
    paddingBottom: 40,
  },
  notice: {
    backgroundColor: COLORS.paleGreen,
    borderColor: "#bfe0cd",
    borderWidth: 1,
    padding: 11,
    borderRadius: 8,
    marginBottom: 14,
  },
  noticeText: {
    color: COLORS.herbDark,
    fontSize: 12,
    fontWeight: "700",
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 19,
    gap: 8,
  },
  titleLine: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  pageTitle: {
    color: COLORS.ink,
    fontSize: 29,
    fontWeight: "900",
  },
  directBadge: {
    backgroundColor: COLORS.mustard,
    color: "#633806",
    fontSize: 10,
    fontWeight: "900",
    paddingHorizontal: 10,
    paddingVertical: 5,
    overflow: "hidden",
    borderRadius: 20,
  },
  pageSubtitle: {
    color: COLORS.stone,
    fontSize: 12,
    marginTop: 4,
  },
  gstNote: {
    color: COLORS.herbDark,
    fontSize: 10,
    fontWeight: "800",
    marginTop: 7,
  },
  cartToggle: {
    backgroundColor: COLORS.chili,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 10,
  },
  cartToggleText: {
    color: COLORS.white,
    fontWeight: "800",
    fontSize: 13,
  },
  panel: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.line,
    borderWidth: 1,
    borderRadius: 14,
    padding: 16,
    marginBottom: 15,
  },
  sectionHeading: {
    flex: 1,
    marginBottom: 12,
  },
  sectionTitle: {
    color: COLORS.ink,
    fontSize: 16,
    fontWeight: "900",
  },
  sectionSubtitle: {
    color: COLORS.stoneLight,
    fontSize: 11,
    marginTop: 4,
  },
  twoColumns: {
    flexDirection: "row",
    gap: 10,
  },
  threeColumns: {
    flexDirection: "row",
    gap: 8,
  },
  flexOne: {
    flex: 1,
  },
  typeCard: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: COLORS.line,
    borderRadius: 12,
    padding: 12,
    backgroundColor: COLORS.paper,
  },
  typeCardHerb: {
    borderColor: COLORS.herb,
    backgroundColor: COLORS.paleGreen,
  },
  typeCardChili: {
    borderColor: COLORS.chili,
    backgroundColor: COLORS.paleRed,
  },
  disabledCard: {
    opacity: 0.4,
  },
  typeIcon: {
    fontSize: 24,
    marginBottom: 7,
  },
  typeTitle: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: "800",
  },
  typeSubtitle: {
    color: COLORS.stone,
    fontSize: 10,
    marginTop: 4,
    lineHeight: 15,
  },
  channelCard: {
    flex: 1,
    minHeight: 73,
    justifyContent: "center",
    borderWidth: 1.5,
    borderColor: COLORS.line,
    borderRadius: 11,
    padding: 9,
    backgroundColor: COLORS.paper,
  },
  channelTitle: {
    color: COLORS.ink,
    fontSize: 12,
    fontWeight: "900",
  },
  tableGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 9,
  },
  tableCard: {
    width: "48%",
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: COLORS.line,
    padding: 12,
    backgroundColor: COLORS.paper,
  },
  selectedTableCard: {
    borderColor: COLORS.chili,
    backgroundColor: COLORS.paleRed,
  },
  occupiedTableCard: {
    borderColor: "#f0ccc4",
    backgroundColor: "#fdf4f1",
    opacity: 0.65,
  },
  unavailableTableCard: {
    backgroundColor: COLORS.background,
    opacity: 0.6,
  },
  tableName: {
    color: COLORS.ink,
    fontWeight: "900",
    fontSize: 13,
  },
  tableStatus: {
    color: COLORS.stone,
    fontSize: 10,
    fontWeight: "800",
    marginTop: 9,
  },
  selectedTableBanner: {
    backgroundColor: COLORS.paleRed,
    borderColor: COLORS.chili,
    borderWidth: 1,
    borderRadius: 12,
    padding: 13,
    marginTop: 13,
  },
  selectedTableLabel: {
    color: COLORS.chiliDark,
    fontSize: 10,
    fontWeight: "800",
  },
  selectedTableName: {
    color: COLORS.chiliDark,
    fontSize: 18,
    fontWeight: "900",
    marginVertical: 4,
  },
  clearText: {
    color: COLORS.chili,
    fontSize: 12,
    fontWeight: "800",
  },
  emptyMessage: {
    color: COLORS.stoneLight,
    fontSize: 12,
    textAlign: "center",
    padding: 16,
  },
  categoryHeading: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  categoryScroll: {
    flexGrow: 0,
    marginBottom: 15,
  },
  categoryContent: {
    gap: 8,
    paddingRight: 10,
  },
  categoryPill: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.line,
    borderWidth: 1,
    borderRadius: 30,
    paddingHorizontal: 16,
    paddingVertical: 10,
  },
  categoryPillActive: {
    backgroundColor: COLORS.ink,
    borderColor: COLORS.ink,
  },
  categoryPillText: {
    color: COLORS.stone,
    fontSize: 12,
    fontWeight: "700",
  },
  categoryPillTextActive: {
    color: COLORS.white,
  },
  menuGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    justifyContent: "space-between",
    gap: 10,
  },
  menuCard: {
    width: "48.3%",
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 13,
    overflow: "hidden",
    marginBottom: 3,
  },
  menuImage: {
    width: "100%",
    height: 105,
    backgroundColor: COLORS.background,
  },
  noImage: {
    width: "100%",
    height: 105,
    backgroundColor: COLORS.background,
    alignItems: "center",
    justifyContent: "center",
  },
  noImageIcon: {
    fontSize: 32,
    opacity: 0.6,
  },
  menuCardContent: {
    padding: 11,
  },
  menuItemName: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: "800",
    minHeight: 36,
  },
  menuPrice: {
    color: COLORS.herbDark,
    fontWeight: "900",
    fontSize: 13,
  },
  addIcon: {
    color: COLORS.white,
    backgroundColor: COLORS.chili,
    borderRadius: 20,
    overflow: "hidden",
    paddingHorizontal: 8,
    paddingVertical: 2,
    fontSize: 17,
    fontWeight: "900",
  },
  menuTax: {
    color: COLORS.stoneLight,
    fontSize: 9,
    marginTop: 5,
  },
  loadingBox: {
    padding: 35,
    alignItems: "center",
    gap: 10,
  },
  emptyCart: {
    alignItems: "center",
    paddingVertical: 25,
  },
  emptyCartIcon: {
    fontSize: 35,
    opacity: 0.5,
  },
  emptyCartTitle: {
    color: COLORS.ink,
    fontSize: 15,
    fontWeight: "900",
    marginTop: 7,
  },
  mutedText: {
    color: COLORS.stoneLight,
    fontSize: 11,
    marginTop: 4,
  },
  cartLine: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.line,
    borderWidth: 1,
    borderRadius: 12,
    padding: 12,
    marginBottom: 10,
  },
  cartLineTop: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
  },
  cartItemName: {
    color: COLORS.ink,
    fontSize: 14,
    fontWeight: "800",
  },
  removeButton: {
    backgroundColor: COLORS.paleRed,
    borderRadius: 7,
    paddingHorizontal: 10,
    paddingVertical: 7,
    alignSelf: "flex-start",
  },
  removeButtonText: {
    color: COLORS.chiliDark,
    fontSize: 11,
    fontWeight: "800",
  },
  cartLineBottom: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 12,
  },
  quantityControls: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  quantityButton: {
    width: 36,
    height: 36,
    backgroundColor: COLORS.paper,
    borderColor: COLORS.line,
    borderWidth: 1,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  quantityButtonText: {
    color: COLORS.ink,
    fontSize: 20,
    fontWeight: "800",
  },
  quantityText: {
    color: COLORS.ink,
    fontWeight: "900",
    fontSize: 15,
    minWidth: 18,
    textAlign: "center",
  },
  cartLineTotal: {
    color: COLORS.herbDark,
    fontSize: 15,
    fontWeight: "900",
  },
  notesContainer: {
    marginTop: 13,
  },
  fieldLabel: {
    color: COLORS.stone,
    fontSize: 12,
    fontWeight: "800",
    marginBottom: 6,
  },
  input: {
    backgroundColor: COLORS.paper,
    borderColor: COLORS.line,
    borderWidth: 1,
    borderRadius: 10,
    color: COLORS.ink,
    fontSize: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
    minHeight: 46,
  },
  notesInput: {
    minHeight: 80,
    textAlignVertical: "top",
  },
  characterCount: {
    color: COLORS.stoneLight,
    textAlign: "right",
    fontSize: 10,
    marginTop: 4,
  },
  divider: {
    borderTopWidth: 1,
    borderColor: COLORS.line,
    borderStyle: "dashed",
    marginVertical: 13,
  },
  rowBetween: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
  },
  rowGap: {
    marginTop: 8,
  },
  totalRows: {
    marginTop: 18,
    paddingHorizontal: 4,
  },
  paymentPanel: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.line,
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    marginTop: 14,
  },
  panelTitle: {
    color: COLORS.ink,
    fontSize: 14,
    fontWeight: "900",
    marginBottom: 12,
  },
  summaryLabel: {
    color: COLORS.stone,
    fontSize: 13,
  },
  summaryValue: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: "700",
  },
  discountText: {
    color: COLORS.herbDark,
    fontSize: 13,
    fontWeight: "700",
  },
  grandTotalLabel: {
    color: COLORS.ink,
    fontSize: 18,
    fontWeight: "900",
  },
  grandTotalValue: {
    color: COLORS.herbDark,
    fontSize: 22,
    fontWeight: "900",
  },
  paymentModes: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 14,
  },
  paymentModeButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.paper,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  paymentModeActive: {
    backgroundColor: COLORS.herb,
    borderColor: COLORS.herb,
  },
  paymentModeText: {
    color: COLORS.stone,
    fontSize: 12,
    fontWeight: "800",
  },
  paymentModeTextActive: {
    color: COLORS.white,
  },
  hintText: {
    color: COLORS.stone,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 10,
  },
  errorText: {
    color: COLORS.chiliDark,
    fontSize: 11,
    fontWeight: "700",
    marginTop: 9,
  },
  actionButton: {
    minHeight: 48,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: 9,
    paddingVertical: 10,
  },
  primaryButton: {
    backgroundColor: COLORS.chili,
  },
  secondaryButton: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  greenButton: {
    backgroundColor: COLORS.herb,
  },
  dangerButton: {
    backgroundColor: COLORS.paleRed,
  },
  actionButtonText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: "900",
    textAlign: "center",
  },
  secondaryButtonText: {
    color: COLORS.ink,
  },
  dangerButtonText: {
    color: COLORS.chiliDark,
  },
  disabledButton: {
    opacity: 0.45,
  },
  printerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    backgroundColor: COLORS.paper,
    borderColor: COLORS.line,
    borderWidth: 1,
    borderRadius: 12,
    padding: 13,
  },
  printerDot: {
    width: 11,
    height: 11,
    borderRadius: 6,
  },
  printerName: {
    color: COLORS.ink,
    fontSize: 14,
    fontWeight: "800",
  },
  printerStatus: {
    fontSize: 11,
    fontWeight: "700",
    marginTop: 2,
  },
  manageText: {
    color: COLORS.chili,
    fontSize: 13,
    fontWeight: "900",
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginVertical: 16,
  },
  paperButton: {
    flex: 1,
    borderWidth: 1.5,
    borderColor: COLORS.line,
    backgroundColor: COLORS.paper,
    borderRadius: 10,
    padding: 13,
    alignItems: "center",
  },
  paperButtonActive: {
    borderColor: COLORS.chili,
    backgroundColor: COLORS.paleRed,
  },
  paperButtonText: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: "800",
  },
  footer: {
    color: COLORS.stoneLight,
    textAlign: "center",
    fontSize: 10,
    marginTop: 25,
  },
  modalScreen: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  modalHeader: {
    backgroundColor: COLORS.white,
    borderBottomWidth: 1,
    borderColor: COLORS.line,
    paddingHorizontal: 16,
    paddingBottom: 14,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  modalTitle: {
    color: COLORS.ink,
    fontSize: 20,
    fontWeight: "900",
  },
  closeText: {
    color: COLORS.chili,
    fontSize: 14,
    fontWeight: "800",
  },
  cartModalContent: {
    padding: 15,
    paddingBottom: 45,
  },
  invoiceScroll: {
    padding: 14,
    paddingBottom: 25,
  },
  receipt: {
    backgroundColor: COLORS.white,
    borderRadius: 10,
    padding: 17,
    borderWidth: 1,
    borderColor: COLORS.line,
  },
  receiptCenter: {
    alignItems: "center",
    marginBottom: 13,
  },
  receiptLogo: {
    width: 105,
    height: 60,
    marginBottom: 5,
  },
  receiptBusinessName: {
    color: COLORS.ink,
    fontSize: 19,
    fontWeight: "900",
    textAlign: "center",
  },
  receiptMuted: {
    color: COLORS.stone,
    fontSize: 10,
    marginTop: 3,
    textAlign: "center",
  },
  receiptBold: {
    color: COLORS.ink,
    fontSize: 10,
    fontWeight: "900",
    marginTop: 4,
  },
  receiptDivider: {
    borderTopWidth: 1,
    borderStyle: "dashed",
    borderColor: COLORS.line,
    marginVertical: 10,
  },
  receiptRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "flex-start",
    gap: 8,
    marginVertical: 3,
  },
  receiptRowText: {
    color: COLORS.ink,
    fontSize: 11,
    flex: 1,
  },
  receiptRight: {
    textAlign: "right",
  },
  receiptItem: {
    marginBottom: 9,
  },
  receiptTotal: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginTop: 12,
  },
  receiptTotalLabel: {
    color: COLORS.ink,
    fontSize: 17,
    fontWeight: "900",
  },
  receiptTotalValue: {
    color: COLORS.herbDark,
    fontSize: 19,
    fontWeight: "900",
  },
  receiptStatus: {
    color: COLORS.stone,
    fontSize: 10,
    textAlign: "right",
    marginTop: 5,
    fontWeight: "800",
  },
  receiptNote: {
    color: COLORS.ink,
    fontSize: 11,
  },
  receiptThankYou: {
    color: COLORS.stone,
    fontSize: 12,
    textAlign: "center",
    marginTop: 19,
  },
  invoiceActions: {
    flexDirection: "row",
    gap: 8,
    paddingHorizontal: 14,
    paddingTop: 10,
  },
  modalHint: {
    color: COLORS.stone,
    fontSize: 10,
    textAlign: "center",
    marginTop: 8,
  },
  confirmOverlay: {
    flex: 1,
    backgroundColor: "rgba(28,26,23,0.6)",
    justifyContent: "center",
    padding: 20,
  },
  confirmCard: {
    backgroundColor: COLORS.white,
    borderColor: COLORS.line,
    borderWidth: 1,
    borderRadius: 14,
    padding: 19,
  },
  confirmIcon: {
    textAlign: "center",
    fontSize: 30,
    marginBottom: 9,
  },
  confirmTitle: {
    color: COLORS.ink,
    fontSize: 21,
    fontWeight: "900",
    textAlign: "center",
  },
  confirmText: {
    color: COLORS.stone,
    fontSize: 12,
    lineHeight: 19,
    textAlign: "center",
    marginTop: 10,
    marginBottom: 18,
  },
});

// import { useCallback, useEffect, useMemo, useState } from "react";
// import {
//   ActivityIndicator,
//   Alert,
//   Image,
//   KeyboardAvoidingView,
//   Modal,
//   Platform,
//   ScrollView,
//   Share,
//   StyleSheet,
//   Text,
//   TextInput,
//   TouchableOpacity,
//   View,
// } from "react-native";
// import { useSafeAreaInsets } from "react-native-safe-area-context";

// import {
//   createDirectOrder,
//   getAvailableMenuItems,
//   getBusinessLogoBlob,
//   getBusinessProfile,
//   getCategories,
//   getMenuItemImage,
//   getTables,
// } from "../apis/api";

// import { Buffer } from "buffer";
// import * as Print from "expo-print";
// import * as Sharing from "expo-sharing";
// // All print files live in src/utils (same folder Dashboard.tsx imports from).
// import BluetoothPrinterModal from "../utils/BluetoothPrinterModal";
// import { printInvoice, printSampleReceipt } from "../utils/escposReceipt";
// import {
//   getAutoCut,
//   getPaperSize,
//   PaperMm,
//   PrinterStatus,
//   setAutoCut,
//   setPaperSize,
//   subscribePrinter,
// } from "../utils/printerService";

// type MenuItem = {
//   id: string | number;
//   name: string;
//   price: number;
//   taxRate?: number;
//   imageUrl?: string;
//   category?: { id: string | number; name?: string } | null;
// };

// type Category = {
//   id: string | number;
//   name: string;
// };

// type RestaurantTable = {
//   id: string | number;
//   tableName: string;
//   capacity?: number;
//   status?: string;
//   active?: boolean;
// };

// type CartItem = {
//   menuItem: MenuItem;
//   quantity: number;
// };

// type InvoiceItem = {
//   id: string | number;
//   name: string;
//   price: number;
//   quantity: number;
//   taxRate: number;
//   taxAmount: number;
//   subtotal: number;
//   lineTotal: number;
// };

// type Invoice = {
//   orderNumber: string;
//   orderType: string;
//   orderChannel: string;
//   table: RestaurantTable | null;
//   specialInstructions: string;
//   createdAt: string;
//   gstEnabled: boolean;
//   taxInclusive: false;
//   defaultTaxRate: number;
//   subtotal: number;
//   taxAmount: number;
//   grossTotal: number;
//   discountPercent: number;
//   discountAmount: number;
//   totalAmount: number;
//   cashAmount: number;
//   onlineAmount: number;
//   paidAmount: number;
//   balanceDue: number;
//   paymentStatus: string;
//   items: InvoiceItem[];
// };

// type BusinessProfile = {
//   businessName?: string;
//   addressLine1?: string;
//   addressLine2?: string;
//   city?: string;
//   state?: string;
//   pinCode?: string;
//   phone?: string;
//   email?: string;
//   gstin?: string;
//   gstEnabled?: boolean;
//   defaultTaxRate?: number;
//   hasLogo?: boolean;
// };

// type PayMode = "CASH" | "ONLINE" | "SPLIT";
// type PendingAction = "bill" | "print" | "done" | null;

// const COLORS = {
//   ink: "#1c1a17",
//   paper: "#fbf9f4",
//   background: "#f2ede1",
//   chili: "#e4572e",
//   chiliDark: "#c43f1a",
//   herb: "#3f6b4f",
//   herbDark: "#2d4f39",
//   mustard: "#f2a93b",
//   amber: "#d9a21b",
//   stone: "#6b6459",
//   stoneLight: "#a49c8d",
//   line: "#ddd4c2",
//   white: "#fffdf8",
//   paleGreen: "#eaf3ee",
//   paleRed: "#fdece6",
// };

// const toNumber = (value: unknown): number => {
//   const number = Number(value);
//   return Number.isFinite(number) ? number : 0;
// };

// const roundMoney = (value: unknown): number =>
//   Math.round((toNumber(value) + Number.EPSILON) * 100) / 100;

// const cleanNumberInput = (raw: string): string => {
//   if (raw === "" || Number(raw) < 0) return "";
//   return raw.replace(/^0+(?=\d)/, "");
// };

// const formatCurrency = (value: unknown): string =>
//   new Intl.NumberFormat("en-IN", {
//     style: "currency",
//     currency: "INR",
//     minimumFractionDigits: 2,
//     maximumFractionDigits: 2,
//   }).format(toNumber(value));

// const escapeHtml = (value: unknown): string =>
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

// export default function DirectPOSView() {
//   const insets = useSafeAreaInsets();

//   // Modals are drawn edge-to-edge on Android, so add the status-bar inset.
//   const modalTopPad = Platform.OS === "android" ? insets.top : 0;
//   const modalBottomPad = Math.max(insets.bottom, 12);

//   // ------------------------------------------------
//   // DATA
//   // ------------------------------------------------

//   const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
//   const [menuItemImages, setMenuItemImages] = useState<Record<string, string>>(
//     {},
//   );
//   const [categories, setCategories] = useState<Category[]>([]);
//   const [tables, setTables] = useState<RestaurantTable[]>([]);

//   const [businessProfile, setBusinessProfile] =
//     useState<BusinessProfile | null>(null);

//   const [logoUrl, setLogoUrl] = useState<string | null>(null);

//   const [loadingMenu, setLoadingMenu] = useState(true);
//   const [loadingTables, setLoadingTables] = useState(true);
//   const [loadingCategories, setLoadingCategories] = useState(true);

//   // ------------------------------------------------
//   // ORDER
//   // ------------------------------------------------

//   const [selectedCategory, setSelectedCategory] = useState<string | number>(
//     "all",
//   );

//   const [cart, setCart] = useState<CartItem[]>([]);

//   const [orderType, setOrderType] = useState<"TAKEAWAY" | "DINE_IN">(
//     "TAKEAWAY",
//   );

//   const [orderChannel, setOrderChannel] = useState("POS");

//   const [selectedTable, setSelectedTable] = useState<RestaurantTable | null>(
//     null,
//   );

//   const [specialInstructions, setSpecialInstructions] = useState("");

//   // ------------------------------------------------
//   // DISCOUNTS AND PAYMENT
//   // ------------------------------------------------

//   const [discountPercent, setDiscountPercent] = useState("");
//   const [discountAmountInput, setDiscountAmountInput] = useState("");

//   const [cashAmount, setCashAmount] = useState("");
//   const [onlineAmount, setOnlineAmount] = useState("");

//   const [payMode, setPayMode] = useState<PayMode>("SPLIT");
//   const [onlineTouched, setOnlineTouched] = useState(false);

//   // ------------------------------------------------
//   // INVOICE AND UI
//   // ------------------------------------------------

//   const [invoiceData, setInvoiceData] = useState<Invoice | null>(null);
//   const [showInvoice, setShowInvoice] = useState(false);
//   const [showCart, setShowCart] = useState(false);
//   const [showEmptyPayConfirm, setShowEmptyPayConfirm] = useState(false);

//   const [pendingAction, setPendingAction] = useState<PendingAction>(null);

//   const [isProcessing, setIsProcessing] = useState(false);
//   const [notice, setNotice] = useState("");

//   // ------------------------------------------------
//   // BLUETOOTH PRINTER + RECEIPT SETTINGS
//   // ------------------------------------------------

//   const [btOpen, setBtOpen] = useState(false);
//   const [printerStatus, setPrinterStatus] =
//     useState<PrinterStatus>("disconnected");
//   const [printerName, setPrinterName] = useState<string | null>(null);
//   const [testing, setTesting] = useState(false);

//   const [paperMm, setPaperMm] = useState<PaperMm>(58);
//   const [autoCut, setAutoCutState] = useState(true);

//   useEffect(() => {
//     void getPaperSize().then(setPaperMm);
//     void getAutoCut().then(setAutoCutState);

//     return subscribePrinter((status, printer) => {
//       setPrinterStatus(status);
//       setPrinterName(printer?.name ?? null);
//     });
//   }, []);

//   const handlePaperChange = (mm: PaperMm) => {
//     setPaperMm(mm);
//     void setPaperSize(mm);
//   };

//   const handleAutoCutChange = (value: boolean) => {
//     setAutoCutState(value);
//     void setAutoCut(value);
//   };

//   const gstEnabled = Boolean(businessProfile?.gstEnabled);

//   const businessDefaultTaxRate = gstEnabled
//     ? toNumber(businessProfile?.defaultTaxRate)
//     : 0;

//   // ------------------------------------------------
//   // LOAD DATA
//   // ------------------------------------------------

//   const loadMenu = useCallback(async () => {
//     try {
//       setLoadingMenu(true);

//       const data = await getAvailableMenuItems();
//       const items: MenuItem[] = Array.isArray(data) ? data : [];

//       setMenuItems(items);

//       const imageResults = await Promise.all(
//         items.map(async (item) => {
//           try {
//             const imageUri = await getMenuItemImage(item.id);

//             return {
//               id: String(item.id),
//               uri: imageUri,
//             };
//           } catch (error) {
//             console.warn(`Unable to load image for ${item.name}:`, error);

//             return {
//               id: String(item.id),
//               uri: null,
//             };
//           }
//         }),
//       );

//       const images: Record<string, string> = {};

//       imageResults.forEach((result) => {
//         if (result.uri) {
//           images[result.id] = result.uri;
//         }
//       });

//       setMenuItemImages(images);
//     } catch (error) {
//       console.error("Failed to load menu:", error);
//       Alert.alert("Error", "Unable to load menu items.");
//     } finally {
//       setLoadingMenu(false);
//     }
//   }, []);

//   const loadCategories = useCallback(async () => {
//     try {
//       setLoadingCategories(true);
//       const data = await getCategories();
//       setCategories(Array.isArray(data) ? data : []);
//     } catch (error) {
//       console.error("Failed to load categories:", error);
//     } finally {
//       setLoadingCategories(false);
//     }
//   }, []);

//   const loadTables = useCallback(async () => {
//     try {
//       setLoadingTables(true);
//       const data = await getTables();
//       setTables(Array.isArray(data) ? data : []);
//     } catch (error) {
//       console.error("Failed to load tables:", error);
//       setTables([]);
//     } finally {
//       setLoadingTables(false);
//     }
//   }, []);

//   const loadBusinessProfile = useCallback(async () => {
//     try {
//       const data = await getBusinessProfile();

//       if (!data) return;

//       setBusinessProfile(data);

//       if (data.hasLogo) {
//         try {
//           const response = await getBusinessLogoBlob();
//           const imageData = response?.data ?? response;

//           if (typeof imageData === "string") {
//             setLogoUrl(
//               imageData.startsWith("data:")
//                 ? imageData
//                 : `data:image/jpeg;base64,${imageData}`,
//             );
//           } else if (
//             imageData instanceof ArrayBuffer ||
//             ArrayBuffer.isView(imageData)
//           ) {
//             const bytes =
//               imageData instanceof ArrayBuffer
//                 ? Buffer.from(imageData)
//                 : Buffer.from(
//                     imageData.buffer,
//                     imageData.byteOffset,
//                     imageData.byteLength,
//                   );

//             const contentType =
//               response?.headers?.["content-type"] || "image/jpeg";

//             setLogoUrl(
//               `data:${contentType};base64,${bytes.toString("base64")}`,
//             );
//           } else {
//             console.warn("Unsupported business logo response:", imageData);
//           }
//         } catch (error) {
//           console.warn("Could not load business logo:", error);
//         }
//       } else {
//         setLogoUrl(null);
//       }
//     } catch (error) {
//       console.error("Failed to load business profile:", error);
//     }
//   }, []);

//   useEffect(() => {
//     loadMenu();
//     loadCategories();
//     loadTables();
//     loadBusinessProfile();
//   }, [loadMenu, loadCategories, loadTables, loadBusinessProfile]);

//   useEffect(() => {
//     if (!notice) return;

//     const timer = setTimeout(() => setNotice(""), 4000);
//     return () => clearTimeout(timer);
//   }, [notice]);

//   // ------------------------------------------------
//   // GST CALCULATIONS
//   // Direct POS GST is always extra.
//   // ₹500 + 5% GST = ₹525
//   // ------------------------------------------------

//   const getItemTaxRate = (menuItem: MenuItem): number => {
//     const itemRate = toNumber(menuItem?.taxRate);
//     return itemRate > 0 ? itemRate : businessDefaultTaxRate;
//   };

//   const calculateLine = (menuItem: MenuItem, quantity: number) => {
//     const price = roundMoney(menuItem?.price);
//     const qty = Math.max(0, Math.floor(toNumber(quantity)));
//     const subtotal = roundMoney(price * qty);

//     if (!gstEnabled) {
//       return {
//         subtotal,
//         taxRate: 0,
//         taxAmount: 0,
//         total: subtotal,
//       };
//     }

//     const taxRate = roundMoney(getItemTaxRate(menuItem));

//     if (taxRate <= 0) {
//       return {
//         subtotal,
//         taxRate: 0,
//         taxAmount: 0,
//         total: subtotal,
//       };
//     }

//     const taxAmount = roundMoney((subtotal * taxRate) / 100);

//     return {
//       subtotal,
//       taxRate,
//       taxAmount,
//       total: roundMoney(subtotal + taxAmount),
//     };
//   };

//   const totals = useMemo(() => {
//     let subtotal = 0;
//     let taxAmount = 0;
//     let grossTotal = 0;

//     cart.forEach((item) => {
//       const line = calculateLine(item.menuItem, item.quantity);
//       subtotal = roundMoney(subtotal + line.subtotal);
//       taxAmount = roundMoney(taxAmount + line.taxAmount);
//       grossTotal = roundMoney(grossTotal + line.total);
//     });

//     const percent = Math.max(0, Math.min(100, toNumber(discountPercent)));

//     let amount = Math.max(0, toNumber(discountAmountInput));

//     if (percent > 0) {
//       amount = roundMoney((grossTotal * percent) / 100);
//     }

//     amount = Math.min(amount, grossTotal);

//     return {
//       subtotal,
//       taxAmount,
//       grossTotal,
//       discountPercent: roundMoney(percent),
//       discountAmount: roundMoney(amount),
//       totalAmount: roundMoney(Math.max(0, grossTotal - amount)),
//     };
//     // eslint-disable-next-line react-hooks/exhaustive-deps
//   }, [
//     cart,
//     discountPercent,
//     discountAmountInput,
//     gstEnabled,
//     businessDefaultTaxRate,
//   ]);

//   // ------------------------------------------------
//   // PAYMENT CALCULATIONS
//   // ------------------------------------------------

//   const getPayment = (totalAmount: number) => {
//     if (payMode === "CASH") {
//       return {
//         cash: roundMoney(totalAmount),
//         online: 0,
//       };
//     }

//     if (payMode === "ONLINE") {
//       return {
//         cash: 0,
//         online: roundMoney(totalAmount),
//       };
//     }

//     const cash = roundMoney(Math.max(0, toNumber(cashAmount)));

//     if (!onlineTouched) {
//       return {
//         cash,
//         online: roundMoney(Math.max(0, totalAmount - cash)),
//       };
//     }

//     return {
//       cash,
//       online: roundMoney(Math.max(0, toNumber(onlineAmount))),
//     };
//   };

//   const currentPayment = getPayment(totals.totalAmount);

//   const paymentPaid = roundMoney(currentPayment.cash + currentPayment.online);

//   const paymentOverpaid = paymentPaid > totals.totalAmount;

//   const balanceDue = roundMoney(Math.max(0, totals.totalAmount - paymentPaid));

//   // ------------------------------------------------
//   // MENU AND CART
//   // ------------------------------------------------

//   const filteredItems =
//     selectedCategory === "all"
//       ? menuItems
//       : menuItems.filter(
//           (item) =>
//             item.category &&
//             String(item.category.id) === String(selectedCategory),
//         );

//   const addToCart = (menuItem: MenuItem) => {
//     setCart((previous) => {
//       const existing = previous.find(
//         (item) => String(item.menuItem.id) === String(menuItem.id),
//       );

//       if (existing) {
//         return previous.map((item) =>
//           String(item.menuItem.id) === String(menuItem.id)
//             ? { ...item, quantity: item.quantity + 1 }
//             : item,
//         );
//       }

//       return [...previous, { menuItem, quantity: 1 }];
//     });
//   };

//   const updateQuantity = (id: string | number, change: number) => {
//     setCart((previous) =>
//       previous
//         .map((item) =>
//           String(item.menuItem.id) === String(id)
//             ? { ...item, quantity: item.quantity + change }
//             : item,
//         )
//         .filter((item) => item.quantity > 0),
//     );
//   };

//   const removeFromCart = (id: string | number) => {
//     setCart((previous) =>
//       previous.filter((item) => String(item.menuItem.id) !== String(id)),
//     );
//   };

//   const totalItems = cart.reduce((total, item) => total + item.quantity, 0);

//   // ------------------------------------------------
//   // ORDER TYPE AND CHANNEL
//   // ------------------------------------------------

//   const handleOrderTypeChange = (type: "TAKEAWAY" | "DINE_IN") => {
//     if (type === "DINE_IN" && orderChannel !== "POS") {
//       Alert.alert(
//         "Not available",
//         "Swiggy and Zomato orders must be Takeaway.",
//       );
//       return;
//     }

//     setOrderType(type);

//     if (type === "TAKEAWAY") {
//       setSelectedTable(null);
//     }
//   };

//   const handleOrderChannelChange = (channel: string) => {
//     setOrderChannel(channel);

//     if (channel !== "POS") {
//       setOrderType("TAKEAWAY");
//       setSelectedTable(null);
//     }
//   };

//   const formatOrderChannel = (channel: string) => {
//     if (channel === "SWIGGY") return "Swiggy";
//     if (channel === "ZOMATO") return "Zomato";
//     return "Direct POS";
//   };

//   const formatOrderType = (type: string) =>
//     type === "DINE_IN" ? "🍽️ DINE IN" : "🥡 TAKEAWAY";

//   const handleTableSelect = (table: RestaurantTable) => {
//     if (table.status === "OCCUPIED") {
//       Alert.alert(
//         "Table occupied",
//         `${table.tableName} is currently occupied.`,
//       );
//       return;
//     }

//     if (table.status === "OUT_OF_SERVICE") {
//       Alert.alert("Table unavailable", `${table.tableName} is out of service.`);
//       return;
//     }

//     setSelectedTable(table);
//   };

//   // ------------------------------------------------
//   // PAYMENT MODE
//   // ------------------------------------------------

//   const handlePayMode = (mode: PayMode) => {
//     if (mode === payMode && mode !== "SPLIT") {
//       setCashAmount("");
//       setOnlineAmount("");
//       setOnlineTouched(false);
//       setPayMode("SPLIT");
//       return;
//     }

//     if (mode === "SPLIT") {
//       setCashAmount("");
//       setOnlineAmount("");
//       setOnlineTouched(false);
//     }

//     setPayMode(mode);
//   };

//   // ------------------------------------------------
//   // BUILD INVOICE
//   // ------------------------------------------------

//   const buildInvoice = (
//     action: PendingAction = "bill",
//     skipEmptyConfirm = false,
//   ): Invoice | null => {
//     if (cart.length === 0) {
//       Alert.alert("Empty cart", "Please add at least one item.");
//       return null;
//     }

//     if (orderType === "DINE_IN" && !selectedTable) {
//       Alert.alert("Select table", "Please select a table for Dine In.");
//       return null;
//     }

//     if (orderChannel !== "POS" && orderType !== "TAKEAWAY") {
//       Alert.alert(
//         "Invalid order type",
//         "Swiggy and Zomato orders must be Takeaway.",
//       );
//       return null;
//     }

//     const payment = getPayment(totals.totalAmount);
//     const paid = roundMoney(payment.cash + payment.online);

//     if (paid > totals.totalAmount) {
//       Alert.alert(
//         "Payment error",
//         "Cash + online amount cannot exceed the final bill amount.",
//       );
//       return null;
//     }

//     if (!skipEmptyConfirm && paid <= 0 && totals.totalAmount > 0) {
//       setPendingAction(action);
//       setShowEmptyPayConfirm(true);
//       return null;
//     }

//     const invoiceItems: InvoiceItem[] = cart.map((item) => {
//       const line = calculateLine(item.menuItem, item.quantity);

//       return {
//         id: item.menuItem.id,
//         name: item.menuItem.name,
//         price: roundMoney(item.menuItem.price),
//         quantity: item.quantity,
//         taxRate: line.taxRate,
//         taxAmount: line.taxAmount,
//         subtotal: line.subtotal,
//         lineTotal: line.total,
//       };
//     });

//     return {
//       orderNumber: `POS-${Date.now()}`,
//       orderType,
//       orderChannel,
//       table: selectedTable,
//       specialInstructions,
//       createdAt: new Date().toISOString(),

//       gstEnabled,
//       taxInclusive: false,
//       defaultTaxRate: businessDefaultTaxRate,

//       subtotal: totals.subtotal,
//       taxAmount: totals.taxAmount,
//       grossTotal: totals.grossTotal,
//       discountPercent: totals.discountPercent,
//       discountAmount: totals.discountAmount,
//       totalAmount: totals.totalAmount,

//       cashAmount: payment.cash,
//       onlineAmount: payment.online,
//       paidAmount: paid,
//       balanceDue: roundMoney(totals.totalAmount - paid),

//       paymentStatus:
//         paid >= totals.totalAmount
//           ? "PAID"
//           : paid > 0
//             ? "PARTIALLY_PAID"
//             : "UNPAID",

//       items: invoiceItems,
//     };
//   };

//   // ------------------------------------------------
//   // BACKEND ORDER PAYLOAD
//   // Send original menu item price. Backend calculates GST.
//   // ------------------------------------------------

//   const buildOrderPayload = (invoice: Invoice) => ({
//     orderNumber: invoice.orderNumber,
//     orderType: invoice.orderType,
//     orderChannel: invoice.orderChannel || "POS",

//     tableId: invoice.orderType === "DINE_IN" ? invoice.table?.id : null,

//     specialInstructions: invoice.specialInstructions || null,

//     discountPercent: toNumber(invoice.discountPercent),
//     discountAmount: toNumber(invoice.discountAmount),

//     cashAmount: toNumber(invoice.cashAmount),
//     onlineAmount: toNumber(invoice.onlineAmount),

//     items: invoice.items.map((item) => ({
//       menuItemId: item.id,
//       quantity: item.quantity,
//       price: item.price,
//       specialInstructions: null,
//       taxRate: item.taxRate,
//     })),
//   });

//   // ------------------------------------------------
//   // INVOICE PREVIEW
//   // ------------------------------------------------

//   const handleGenerateBill = (skipEmptyConfirm = false) => {
//     const invoice = buildInvoice("bill", skipEmptyConfirm);

//     if (!invoice) return false;

//     setShowEmptyPayConfirm(false);
//     setPendingAction(null);
//     setInvoiceData(invoice);
//     setShowInvoice(true);
//     setShowCart(false);

//     return true;
//   };

//   // ------------------------------------------------
//   // RESET AFTER SUCCESSFUL SAVE
//   // ------------------------------------------------

//   const resetAfterSave = () => {
//     setCart([]);
//     setOrderType("TAKEAWAY");
//     setOrderChannel("POS");
//     setSelectedTable(null);

//     setDiscountPercent("");
//     setDiscountAmountInput("");

//     setCashAmount("");
//     setOnlineAmount("");
//     setOnlineTouched(false);
//     setPayMode("SPLIT");

//     setSpecialInstructions("");

//     setInvoiceData(null);
//     setShowInvoice(false);
//     setShowCart(false);
//     setShowEmptyPayConfirm(false);
//     setPendingAction(null);
//   };

//   // ------------------------------------------------
//   // SAVE ORDER
//   // ------------------------------------------------

//   const showSaveError = (error: any) => {
//     console.error("Direct POS order failed:", error);
//     console.error("Server response:", error?.response?.data);

//     const serverMessage = error?.response?.data;

//     Alert.alert(
//       "Order failed",
//       typeof serverMessage === "string"
//         ? serverMessage
//         : serverMessage?.message || "Unable to save order.",
//     );
//   };

//   const saveOrder = async (invoice: Invoice) => {
//     await createDirectOrder(buildOrderPayload(invoice));
//     await loadTables();
//   };

//   const handleDone = async (skipEmptyConfirm = false) => {
//     if (isProcessing) return;

//     const invoice = buildInvoice("done", skipEmptyConfirm);
//     if (!invoice) return;

//     setShowEmptyPayConfirm(false);
//     setPendingAction(null);
//     setIsProcessing(true);

//     try {
//       await saveOrder(invoice);
//       resetAfterSave();
//       setNotice(`Order ${invoice.orderNumber} saved successfully.`);
//     } catch (error) {
//       showSaveError(error);
//     } finally {
//       setIsProcessing(false);
//     }
//   };

//   const handleInvoiceDone = async () => {
//     if (!invoiceData || isProcessing) return;

//     setIsProcessing(true);

//     try {
//       await saveOrder(invoiceData);
//       resetAfterSave();
//       Alert.alert("Success", "Order saved successfully.");
//     } catch (error) {
//       showSaveError(error);
//     } finally {
//       setIsProcessing(false);
//     }
//   };

//   // ------------------------------------------------
//   // HTML RECEIPT (used for PDF and the system-print fallback)
//   // ------------------------------------------------

//   const buildReceiptHtml = (invoice: Invoice) => {
//     const business = businessProfile || {};

//     const address = [
//       business.addressLine1,
//       business.addressLine2,
//       business.city,
//       business.state,
//       business.pinCode,
//     ]
//       .filter(Boolean)
//       .join(", ");

//     const itemRows = invoice.items
//       .map(
//         (item) => `
//           <tr>
//             <td>
//               ${escapeHtml(item.name)}
//               <br/>
//               <small>${item.quantity} × ${escapeHtml(formatCurrency(item.price))}</small>
//               ${
//                 invoice.gstEnabled && item.taxRate > 0
//                   ? `<br/><small>GST ${item.taxRate}%: ${escapeHtml(formatCurrency(item.taxAmount))}</small>`
//                   : ""
//               }
//             </td>
//             <td class="right">${escapeHtml(formatCurrency(item.lineTotal))}</td>
//           </tr>
//         `,
//       )
//       .join("");

//     return `
//       <!DOCTYPE html>
//       <html>
//       <head>
//         <meta name="viewport" content="width=device-width, initial-scale=1"/>
//         <style>
// - { box-sizing: border-box; }
//           body {
//             font-family: Arial, sans-serif;
//             color: #111;
//             width: 100%;
//             margin: 0;
//             padding: 12px;
//             font-size: 12px;
//           }
//           .center { text-align: center; }
//           .right { text-align: right; }
//           h2 { font-size: 19px; margin: 4px 0; }
//           p { margin: 4px 0; }
//           hr { border: 0; border-top: 1px dashed #555; margin: 10px 0; }
//           table { width: 100%; border-collapse: collapse; }
//           td { padding: 6px 2px; vertical-align: top; }
//           .total { font-size: 17px; font-weight: bold; }
//           .small { font-size: 10px; }
//           .bold { font-weight: bold; }
//         </style>
//       </head>
//       <body>
//         <div class="center">
//           ${
//             logoUrl
//               ? `<img src="${escapeHtml(logoUrl)}" style="max-width:110px;max-height:65px;object-fit:contain;margin-bottom:5px"/>`
//               : ""
//           }
//           <h2>${escapeHtml(business.businessName || "Restaurant POS")}</h2>
//           ${address ? `<p>${escapeHtml(address)}</p>` : ""}
//           ${business.phone ? `<p>Tel: ${escapeHtml(business.phone)}</p>` : ""}
//           ${business.gstin ? `<p class="bold">GSTIN: ${escapeHtml(business.gstin)}</p>` : ""}
//         </div>

//         <hr/>

//         <p><b>Order:</b> ${escapeHtml(invoice.orderNumber)}</p>
//         <p><b>Type:</b> ${escapeHtml(invoice.orderType)}</p>
//         <p><b>Channel:</b> ${escapeHtml(formatOrderChannel(invoice.orderChannel))}</p>
//         ${
//           invoice.table
//             ? `<p><b>Table:</b> ${escapeHtml(invoice.table.tableName)}</p>`
//             : ""
//         }
//         <p class="small">${escapeHtml(new Date(invoice.createdAt).toLocaleString("en-IN"))}</p>

//         <hr/>

//         <table>${itemRows}</table>

//         <hr/>

//         <table>
//           <tr><td>Sub-total</td><td class="right">${escapeHtml(formatCurrency(invoice.subtotal))}</td></tr>
//           ${
//             invoice.gstEnabled
//               ? `<tr><td>GST</td><td class="right">${escapeHtml(formatCurrency(invoice.taxAmount))}</td></tr>`
//               : ""
//           }
//           ${
//             invoice.discountAmount > 0
//               ? `<tr><td>Discount</td><td class="right">-${escapeHtml(formatCurrency(invoice.discountAmount))}</td></tr>`
//               : ""
//           }
//           <tr class="total"><td>TOTAL</td><td class="right">${escapeHtml(formatCurrency(invoice.totalAmount))}</td></tr>
//         </table>

//         <hr/>

//         <table>
//           <tr><td>Cash</td><td class="right">${escapeHtml(formatCurrency(invoice.cashAmount))}</td></tr>
//           <tr><td>Online</td><td class="right">${escapeHtml(formatCurrency(invoice.onlineAmount))}</td></tr>
//           <tr><td>Total Paid</td><td class="right">${escapeHtml(formatCurrency(invoice.paidAmount))}</td></tr>
//           <tr class="bold"><td>Balance Due</td><td class="right">${escapeHtml(formatCurrency(invoice.balanceDue))}</td></tr>
//         </table>

//         <p class="right bold">${escapeHtml(invoice.paymentStatus)}</p>

//         ${
//           invoice.specialInstructions
//             ? `<hr/><p><b>Notes:</b> ${escapeHtml(invoice.specialInstructions)}</p>`
//             : ""
//         }

//         <hr/>
//         <p class="center">Thank you for your purchase!</p>
//       </body>
//       </html>
//     `;
//   };

//   // ------------------------------------------------
//   // PRINT RECEIPT — Bluetooth thermal printer (ESC/POS)
//   // ------------------------------------------------

//   const printViaSystemDialog = async (invoice: Invoice) => {
//     try {
//       await Print.printAsync({ html: buildReceiptHtml(invoice) });
//     } catch (error) {
//       console.error("System print failed:", error);
//       Alert.alert("Print error", "Unable to open the system print dialog.");
//     }
//   };

//   const printReceipt = async (invoice: Invoice): Promise<boolean> => {
//     try {
//       await printInvoice(invoice, businessProfile || {}, logoUrl);
//       return true;
//     } catch (error: any) {
//       console.error("Bluetooth print failed:", error);

//       Alert.alert(
//         "Print failed",
//         error?.message || "Could not print the receipt.",
//         [
//           { text: "Cancel", style: "cancel" },
//           { text: "Printer settings", onPress: () => setBtOpen(true) },
//           {
//             text: "System print",
//             onPress: () => void printViaSystemDialog(invoice),
//           },
//         ],
//       );

//       return false;
//     }
//   };

//   const handlePrint = async () => {
//     if (!invoiceData) return;
//     await printReceipt(invoiceData);
//   };

//   // ------------------------------------------------
//   // SAVE AND PRINT
//   // ------------------------------------------------

//   const handleSaveAndPrint = async (skipEmptyConfirm = false) => {
//     if (isProcessing) return;

//     const invoice = buildInvoice("print", skipEmptyConfirm);
//     if (!invoice) return;

//     setShowEmptyPayConfirm(false);
//     setPendingAction(null);
//     setIsProcessing(true);

//     try {
//       await saveOrder(invoice);

//       // Save first. A printer failure must not lose the saved order.
//       resetAfterSave();

//       const printed = await printReceipt(invoice);

//       setNotice(
//         printed
//           ? `Order ${invoice.orderNumber} saved and printed.`
//           : `Order ${invoice.orderNumber} saved. Printing was not completed.`,
//       );
//     } catch (error) {
//       showSaveError(error);
//     } finally {
//       setIsProcessing(false);
//     }
//   };

//   // ------------------------------------------------
//   // EMPTY PAYMENT CONFIRMATION
//   // ------------------------------------------------

//   const handleConfirmUnpaid = () => {
//     const action = pendingAction;

//     setShowEmptyPayConfirm(false);
//     setPendingAction(null);

//     if (action === "print") {
//       handleSaveAndPrint(true);
//       return;
//     }

//     if (action === "done") {
//       handleDone(true);
//       return;
//     }

//     handleGenerateBill(true);
//   };

//   // ------------------------------------------------
//   // PDF EXPORT
//   // ------------------------------------------------

//   const handleDownloadPDF = async () => {
//     if (!invoiceData) return;

//     try {
//       const result = await Print.printToFileAsync({
//         html: buildReceiptHtml(invoiceData),
//       });

//       const canShare = await Sharing.isAvailableAsync();

//       if (canShare) {
//         await Sharing.shareAsync(result.uri, {
//           mimeType: "application/pdf",
//           dialogTitle: `Invoice ${invoiceData.orderNumber}`,
//           UTI: "com.adobe.pdf",
//         });
//       } else {
//         await Share.share({
//           message: `Invoice PDF: ${result.uri}`,
//         });
//       }
//     } catch (error) {
//       console.error("PDF generation failed:", error);
//       Alert.alert("PDF error", "Failed to generate or share the invoice PDF.");
//     }
//   };

//   // ------------------------------------------------
//   // TEST PRINT (Bluetooth)
//   // ------------------------------------------------

//   const handleTestPrint = async () => {
//     if (testing) return;
//     setTesting(true);

//     try {
//       await printSampleReceipt();
//     } catch (error: any) {
//       Alert.alert("Print failed", error?.message || "Could not print.", [
//         { text: "OK", style: "cancel" },
//         { text: "Printer settings", onPress: () => setBtOpen(true) },
//       ]);
//     } finally {
//       setTesting(false);
//     }
//   };

//   // ------------------------------------------------
//   // REUSABLE SMALL COMPONENTS
//   // ------------------------------------------------

//   const SectionTitle = ({
//     title,
//     subtitle,
//   }: {
//     title: string;
//     subtitle?: string;
//   }) => (
//     <View style={styles.sectionHeading}>
//       <Text style={styles.sectionTitle}>{title}</Text>
//       {subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}
//     </View>
//   );

//   const ActionButton = ({
//     label,
//     onPress,
//     variant = "primary",
//     disabled = false,
//   }: {
//     label: string;
//     onPress: () => void;
//     variant?: "primary" | "secondary" | "green" | "danger";
//     disabled?: boolean;
//   }) => (
//     <TouchableOpacity
//       onPress={onPress}
//       disabled={disabled}
//       style={[
//         styles.actionButton,
//         variant === "primary" && styles.primaryButton,
//         variant === "secondary" && styles.secondaryButton,
//         variant === "green" && styles.greenButton,
//         variant === "danger" && styles.dangerButton,
//         disabled && styles.disabledButton,
//       ]}
//       activeOpacity={0.8}
//     >
//       <Text
//         style={[
//           styles.actionButtonText,
//           variant === "secondary" && styles.secondaryButtonText,
//           variant === "danger" && styles.dangerButtonText,
//         ]}
//       >
//         {label}
//       </Text>
//     </TouchableOpacity>
//   );

//   const printerDotColor =
//     printerStatus === "connected"
//       ? COLORS.herb
//       : printerStatus === "connecting"
//         ? COLORS.amber
//         : COLORS.chili;

//   const printerStatusText = !printerName
//     ? "No printer selected"
//     : printerStatus === "connected"
//       ? "Connected"
//       : printerStatus === "connecting"
//         ? "Connecting…"
//         : "Disconnected · reconnecting automatically";

//   // ------------------------------------------------
//   // CART CONTENT
//   // ------------------------------------------------

//   const renderCartContent = () => (
//     <>
//       {cart.length === 0 ? (
//         <View style={styles.emptyCart}>
//           <Text style={styles.emptyCartIcon}>🛒</Text>
//           <Text style={styles.emptyCartTitle}>Cart is empty</Text>
//           <Text style={styles.mutedText}>Add menu items to continue.</Text>
//         </View>
//       ) : (
//         cart.map((item) => {
//           const line = calculateLine(item.menuItem, item.quantity);

//           return (
//             <View key={String(item.menuItem.id)} style={styles.cartLine}>
//               <View style={styles.cartLineTop}>
//                 <View style={{ flex: 1 }}>
//                   <Text style={styles.cartItemName}>{item.menuItem.name}</Text>
//                   <Text style={styles.mutedText}>
//                     {formatCurrency(item.menuItem.price)} each
//                   </Text>
//                   {gstEnabled && line.taxRate > 0 ? (
//                     <Text style={styles.mutedText}>
//                       GST {line.taxRate}% + {formatCurrency(line.taxAmount)}
//                     </Text>
//                   ) : null}
//                 </View>

//                 <TouchableOpacity
//                   onPress={() => removeFromCart(item.menuItem.id)}
//                   style={styles.removeButton}
//                 >
//                   <Text style={styles.removeButtonText}>Remove</Text>
//                 </TouchableOpacity>
//               </View>

//               <View style={styles.cartLineBottom}>
//                 <View style={styles.quantityControls}>
//                   <TouchableOpacity
//                     style={styles.quantityButton}
//                     onPress={() => updateQuantity(item.menuItem.id, -1)}
//                   >
//                     <Text style={styles.quantityButtonText}>−</Text>
//                   </TouchableOpacity>

//                   <Text style={styles.quantityText}>{item.quantity}</Text>

//                   <TouchableOpacity
//                     style={styles.quantityButton}
//                     onPress={() => updateQuantity(item.menuItem.id, 1)}
//                   >
//                     <Text style={styles.quantityButtonText}>+</Text>
//                   </TouchableOpacity>
//                 </View>

//                 <Text style={styles.cartLineTotal}>
//                   {formatCurrency(line.total)}
//                 </Text>
//               </View>
//             </View>
//           );
//         })
//       )}

//       <View style={styles.notesContainer}>
//         <Text style={styles.fieldLabel}>Order Notes</Text>
//         <TextInput
//           value={specialInstructions}
//           onChangeText={setSpecialInstructions}
//           style={[styles.input, styles.notesInput]}
//           multiline
//           maxLength={500}
//           placeholder="e.g. Less spicy, extra sauce, no onion..."
//           placeholderTextColor={COLORS.stoneLight}
//         />
//         <Text style={styles.characterCount}>
//           {specialInstructions.length}/500
//         </Text>
//       </View>

//       <View style={styles.divider} />

//       <View style={styles.rowBetween}>
//         <Text style={styles.mutedText}>
//           {totalItems} item{totalItems !== 1 ? "s" : ""}
//         </Text>
//       </View>

//       {/* DISCOUNT */}

//       <View style={styles.paymentPanel}>
//         <Text style={styles.panelTitle}>Discount</Text>

//         <View style={styles.twoColumns}>
//           <View style={styles.flexOne}>
//             <Text style={styles.fieldLabel}>Discount (%)</Text>
//             <TextInput
//               style={styles.input}
//               keyboardType="decimal-pad"
//               value={discountPercent}
//               onChangeText={(value) => {
//                 const cleaned = cleanNumberInput(value);
//                 setDiscountPercent(Number(cleaned) > 100 ? "100" : cleaned);
//               }}
//               placeholder="0"
//               placeholderTextColor={COLORS.stoneLight}
//             />
//           </View>

//           <View style={styles.flexOne}>
//             <Text style={styles.fieldLabel}>Fixed Discount (₹)</Text>
//             <TextInput
//               style={styles.input}
//               keyboardType="decimal-pad"
//               value={
//                 Number(discountPercent) > 0
//                   ? String(totals.discountAmount)
//                   : discountAmountInput
//               }
//               onChangeText={(value) => {
//                 setDiscountPercent("");
//                 setDiscountAmountInput(cleanNumberInput(value));
//               }}
//               placeholder="0.00"
//               placeholderTextColor={COLORS.stoneLight}
//             />
//           </View>
//         </View>
//       </View>

//       {/* TOTALS */}

//       <View style={styles.totalRows}>
//         <View style={styles.rowBetween}>
//           <Text style={styles.summaryLabel}>Sub-total</Text>
//           <Text style={styles.summaryValue}>
//             {formatCurrency(totals.subtotal)}
//           </Text>
//         </View>

//         {gstEnabled && totals.taxAmount > 0 ? (
//           <View style={[styles.rowBetween, styles.rowGap]}>
//             <Text style={styles.summaryLabel}>GST</Text>
//             <Text style={styles.summaryValue}>
//               {formatCurrency(totals.taxAmount)}
//             </Text>
//           </View>
//         ) : null}

//         {totals.discountAmount > 0 ? (
//           <View style={[styles.rowBetween, styles.rowGap]}>
//             <Text style={styles.discountText}>
//               Discount
//               {totals.discountPercent > 0
//                 ? ` (${totals.discountPercent}%)`
//                 : ""}
//             </Text>
//             <Text style={styles.discountText}>
//               -{formatCurrency(totals.discountAmount)}
//             </Text>
//           </View>
//         ) : null}

//         <View style={[styles.rowBetween, { marginTop: 12 }]}>
//           <Text style={styles.grandTotalLabel}>Total</Text>
//           <Text style={styles.grandTotalValue}>
//             {formatCurrency(totals.totalAmount)}
//           </Text>
//         </View>
//       </View>

//       {/* PAYMENT */}

//       <View style={styles.paymentPanel}>
//         <Text style={styles.panelTitle}>Payment</Text>

//         <View style={styles.paymentModes}>
//           {(
//             [
//               ["CASH", "Full Cash"],
//               ["ONLINE", "Full Online"],
//               ["SPLIT", "Split"],
//             ] as [PayMode, string][]
//           ).map(([mode, label]) => (
//             <TouchableOpacity
//               key={mode}
//               style={[
//                 styles.paymentModeButton,
//                 payMode === mode && styles.paymentModeActive,
//               ]}
//               onPress={() => handlePayMode(mode)}
//             >
//               <Text
//                 style={[
//                   styles.paymentModeText,
//                   payMode === mode && styles.paymentModeTextActive,
//                 ]}
//               >
//                 {label}
//               </Text>
//             </TouchableOpacity>
//           ))}
//         </View>

//         {payMode === "SPLIT" ? (
//           <View style={styles.twoColumns}>
//             <View style={styles.flexOne}>
//               <Text style={styles.fieldLabel}>Cash Amount (₹)</Text>
//               <TextInput
//                 style={styles.input}
//                 keyboardType="decimal-pad"
//                 value={cashAmount}
//                 onChangeText={(value) => setCashAmount(cleanNumberInput(value))}
//                 placeholder="0.00"
//                 placeholderTextColor={COLORS.stoneLight}
//               />
//             </View>

//             <View style={styles.flexOne}>
//               <Text style={styles.fieldLabel}>Online Amount (₹)</Text>
//               <TextInput
//                 style={styles.input}
//                 keyboardType="decimal-pad"
//                 value={
//                   onlineTouched
//                     ? onlineAmount
//                     : String(currentPayment.online || "")
//                 }
//                 onChangeText={(value) => {
//                   setOnlineTouched(true);
//                   setOnlineAmount(cleanNumberInput(value));
//                 }}
//                 placeholder="0.00"
//                 placeholderTextColor={COLORS.stoneLight}
//               />
//             </View>
//           </View>
//         ) : (
//           <View style={styles.rowBetween}>
//             <Text style={styles.summaryLabel}>
//               {payMode === "CASH" ? "Cash" : "Online"}
//             </Text>
//             <Text style={styles.summaryValue}>
//               {formatCurrency(totals.totalAmount)}
//             </Text>
//           </View>
//         )}

//         {payMode === "SPLIT" && !onlineTouched ? (
//           <Text style={styles.hintText}>
//             Online fills the remaining balance automatically.
//           </Text>
//         ) : null}

//         <View style={styles.divider} />

//         <View style={styles.rowBetween}>
//           <Text style={styles.summaryLabel}>Paid</Text>
//           <Text style={styles.summaryValue}>{formatCurrency(paymentPaid)}</Text>
//         </View>

//         <View style={[styles.rowBetween, styles.rowGap]}>
//           <Text style={styles.summaryLabel}>Balance Due</Text>
//           <Text style={styles.summaryValue}>{formatCurrency(balanceDue)}</Text>
//         </View>

//         {paymentOverpaid ? (
//           <Text style={styles.errorText}>
//             Cash + online cannot be greater than the final bill.
//           </Text>
//         ) : null}
//       </View>

//       {/* ORDER ACTIONS */}

//       <View style={[styles.twoColumns, { marginTop: 16 }]}>
//         <View style={styles.flexOne}>
//           <ActionButton
//             label={isProcessing ? "Saving..." : "✓ Done"}
//             onPress={() => handleDone()}
//             disabled={cart.length === 0 || isProcessing || paymentOverpaid}
//           />
//         </View>

//         <View style={styles.flexOne}>
//           <ActionButton
//             label={isProcessing ? "Saving..." : "🖨 Save & Print"}
//             variant="green"
//             onPress={() => handleSaveAndPrint()}
//             disabled={cart.length === 0 || isProcessing || paymentOverpaid}
//           />
//         </View>
//       </View>

//       <View style={{ marginTop: 10 }}>
//         <ActionButton
//           label="🧾 Preview Bill"
//           variant="secondary"
//           onPress={() => handleGenerateBill()}
//           disabled={cart.length === 0 || isProcessing || paymentOverpaid}
//         />
//       </View>
//     </>
//   );

//   // ------------------------------------------------
//   // INVOICE MODAL
//   // ------------------------------------------------

//   const renderInvoice = () => {
//     if (!invoiceData) return null;

//     const invoice = invoiceData;
//     const business = businessProfile || {};

//     return (
//       <Modal
//         visible={showInvoice}
//         animationType="slide"
//         presentationStyle="pageSheet"
//         statusBarTranslucent
//         navigationBarTranslucent
//         onRequestClose={() => setShowInvoice(false)}
//       >
//         <View style={styles.modalScreen}>
//           <View style={[styles.modalHeader, { paddingTop: 15 + modalTopPad }]}>
//             <Text style={styles.modalTitle}>Invoice Preview</Text>
//             <TouchableOpacity
//               onPress={() => setShowInvoice(false)}
//               hitSlop={10}
//             >
//               <Text style={styles.closeText}>Close</Text>
//             </TouchableOpacity>
//           </View>

//           <ScrollView contentContainerStyle={styles.invoiceScroll}>
//             <View style={styles.receipt}>
//               <View style={styles.receiptCenter}>
//                 {logoUrl ? (
//                   <Image
//                     source={{ uri: logoUrl }}
//                     style={styles.receiptLogo}
//                     resizeMode="contain"
//                   />
//                 ) : null}

//                 <Text style={styles.receiptBusinessName}>
//                   {business.businessName || "Restaurant POS"}
//                 </Text>

//                 {business.addressLine1 ? (
//                   <Text style={styles.receiptMuted}>
//                     {business.addressLine1}
//                   </Text>
//                 ) : null}

//                 {[business.city, business.state, business.pinCode].filter(
//                   Boolean,
//                 ).length > 0 ? (
//                   <Text style={styles.receiptMuted}>
//                     {[business.city, business.state, business.pinCode]
//                       .filter(Boolean)
//                       .join(", ")}
//                   </Text>
//                 ) : null}

//                 {business.phone ? (
//                   <Text style={styles.receiptMuted}>Tel: {business.phone}</Text>
//                 ) : null}

//                 {business.gstin ? (
//                   <Text style={styles.receiptBold}>
//                     GSTIN: {business.gstin}
//                   </Text>
//                 ) : null}
//               </View>

//               <View style={styles.receiptDivider} />

//               <ReceiptRow label="Order" value={invoice.orderNumber} />
//               <ReceiptRow
//                 label="Type"
//                 value={formatOrderType(invoice.orderType)}
//               />
//               <ReceiptRow
//                 label="Channel"
//                 value={formatOrderChannel(invoice.orderChannel)}
//               />

//               {invoice.table ? (
//                 <ReceiptRow label="Table" value={invoice.table.tableName} />
//               ) : null}

//               <ReceiptRow
//                 label="Date"
//                 value={new Date(invoice.createdAt).toLocaleString("en-IN")}
//               />

//               <View style={styles.receiptDivider} />

//               {invoice.items.map((item) => (
//                 <View key={String(item.id)} style={styles.receiptItem}>
//                   <ReceiptRow
//                     label={`${item.name} × ${item.quantity}`}
//                     value={formatCurrency(item.subtotal)}
//                   />

//                   {invoice.gstEnabled && item.taxRate > 0 ? (
//                     <ReceiptRow
//                       label={`GST ${item.taxRate}%`}
//                       value={formatCurrency(item.taxAmount)}
//                       muted
//                     />
//                   ) : null}

//                   <ReceiptRow
//                     label="Item Total"
//                     value={formatCurrency(item.lineTotal)}
//                     bold
//                   />
//                 </View>
//               ))}

//               <View style={styles.receiptDivider} />

//               <ReceiptRow
//                 label="Sub-total"
//                 value={formatCurrency(invoice.subtotal)}
//               />

//               {invoice.gstEnabled && invoice.taxAmount > 0 ? (
//                 <ReceiptRow
//                   label="GST"
//                   value={formatCurrency(invoice.taxAmount)}
//                 />
//               ) : null}

//               {invoice.discountAmount > 0 ? (
//                 <ReceiptRow
//                   label="Discount"
//                   value={`-${formatCurrency(invoice.discountAmount)}`}
//                 />
//               ) : null}

//               <View style={styles.receiptTotal}>
//                 <Text style={styles.receiptTotalLabel}>TOTAL</Text>
//                 <Text style={styles.receiptTotalValue}>
//                   {formatCurrency(invoice.totalAmount)}
//                 </Text>
//               </View>

//               <View style={styles.receiptDivider} />

//               <ReceiptRow
//                 label="Cash"
//                 value={formatCurrency(invoice.cashAmount)}
//               />
//               <ReceiptRow
//                 label="Online"
//                 value={formatCurrency(invoice.onlineAmount)}
//               />
//               <ReceiptRow
//                 label="Total Paid"
//                 value={formatCurrency(invoice.paidAmount)}
//               />
//               <ReceiptRow
//                 label="Balance Due"
//                 value={formatCurrency(invoice.balanceDue)}
//                 bold
//               />

//               <Text style={styles.receiptStatus}>{invoice.paymentStatus}</Text>

//               {invoice.specialInstructions ? (
//                 <>
//                   <View style={styles.receiptDivider} />
//                   <Text style={styles.receiptNote}>
//                     Notes: {invoice.specialInstructions}
//                   </Text>
//                 </>
//               ) : null}

//               <Text style={styles.receiptThankYou}>
//                 Thank you for your purchase!
//               </Text>
//             </View>
//           </ScrollView>

//           <View style={styles.invoiceActions}>
//             <View style={styles.flexOne}>
//               <ActionButton
//                 label="Back"
//                 variant="secondary"
//                 onPress={() => setShowInvoice(false)}
//               />
//             </View>
//             <View style={styles.flexOne}>
//               <ActionButton
//                 label="🖨 Print"
//                 variant="green"
//                 onPress={handlePrint}
//               />
//             </View>
//             <View style={styles.flexOne}>
//               <ActionButton
//                 label="PDF"
//                 variant="secondary"
//                 onPress={handleDownloadPDF}
//               />
//             </View>
//           </View>

//           <View
//             style={{
//               paddingHorizontal: 16,
//               paddingTop: 10,
//               paddingBottom: modalBottomPad + 6,
//             }}
//           >
//             <ActionButton
//               label={isProcessing ? "Saving Order..." : "✓ Done & Save Order"}
//               onPress={handleInvoiceDone}
//               disabled={isProcessing}
//             />
//             <Text style={styles.modalHint}>
//               This order will be saved directly to Order History.
//             </Text>
//           </View>
//         </View>
//       </Modal>
//     );
//   };

//   // ------------------------------------------------
//   // MAIN SCREEN
//   // ------------------------------------------------

//   return (
//     <KeyboardAvoidingView
//       style={styles.screen}
//       behavior={Platform.OS === "ios" ? "padding" : undefined}
//     >
//       <View style={styles.screen}>
//         <ScrollView
//           style={styles.mainScroll}
//           contentContainerStyle={styles.mainContent}
//           keyboardShouldPersistTaps="handled"
//           showsVerticalScrollIndicator={false}
//         >
//           {notice ? (
//             <View style={styles.notice}>
//               <Text style={styles.noticeText}>{notice}</Text>
//             </View>
//           ) : null}

//           {/* HEADER */}
//           {/*
//           <View style={styles.header}>
//             <View style={{ flex: 1 }}>
//               <View style={styles.titleLine}>
//                 <Text style={styles.pageTitle}>Direct POS</Text>
//                 <Text style={styles.directBadge}>DIRECT</Text>
//               </View>

//               <Text style={styles.pageSubtitle}>
//                 Fast billing without the kitchen queue
//               </Text>

//               {gstEnabled ? (
//                 <Text style={styles.gstNote}>
//                   GST Enabled • GST added on top • Default GST{" "}
//                   {businessDefaultTaxRate}%
//                 </Text>
//               ) : null}
//             </View>

//             <TouchableOpacity
//               style={styles.cartToggle}
//               onPress={() => setShowCart(true)}
//             >
//               <Text style={styles.cartToggleText}>🛒 Cart ({cart.length})</Text>
//             </TouchableOpacity>
//           </View>

//           <View style={[styles.panel, { marginTop: 22 }]}>
//             <SectionTitle
//               title="Receipt Settings"
//               subtitle="Bluetooth thermal printer"
//             />

//             <TouchableOpacity
//               style={styles.printerRow}
//               activeOpacity={0.8}
//               onPress={() => setBtOpen(true)}
//             >
//               <View
//                 style={[
//                   styles.printerDot,
//                   { backgroundColor: printerDotColor },
//                 ]}
//               />
//               <View style={{ flex: 1 }}>
//                 <Text style={styles.printerName} numberOfLines={1}>
//                   {printerName || "No printer saved"}
//                 </Text>
//                 <Text
//                   style={[styles.printerStatus, { color: printerDotColor }]}
//                 >
//                   {printerStatusText}
//                 </Text>
//               </View>
//               <Text style={styles.manageText}>
//                 {printerName ? "Change" : "Connect"}
//               </Text>
//             </TouchableOpacity>

//             <Text style={[styles.fieldLabel, { marginTop: 16 }]}>
//               Paper Size
//             </Text>

//             <View style={styles.twoColumns}>
//               <TouchableOpacity
//                 style={[
//                   styles.paperButton,
//                   paperMm === 58 && styles.paperButtonActive,
//                 ]}
//                 onPress={() => handlePaperChange(58)}
//               >
//                 <Text style={styles.paperButtonText}>58mm</Text>
//               </TouchableOpacity>

//               <TouchableOpacity
//                 style={[
//                   styles.paperButton,
//                   paperMm === 80 && styles.paperButtonActive,
//                 ]}
//                 onPress={() => handlePaperChange(80)}
//               >
//                 <Text style={styles.paperButtonText}>80mm</Text>
//               </TouchableOpacity>
//             </View>

//             <View style={styles.switchRow}>
//               <View style={{ flex: 1 }}>
//                 <Text style={styles.typeTitle}>Auto-cut</Text>
//                 <Text style={styles.typeSubtitle}>
//                   Cut paper after each receipt (if supported)
//                 </Text>
//               </View>
//               <Switch
//                 value={autoCut}
//                 onValueChange={handleAutoCutChange}
//                 trackColor={{
//                   false: COLORS.line,
//                   true: COLORS.chili,
//                 }}
//                 thumbColor={COLORS.white}
//               />
//             </View>

//             <ActionButton
//               label={testing ? "Printing..." : "🖨 Test Print"}
//               variant="secondary"
//               onPress={handleTestPrint}
//               disabled={testing}
//             />
//           </View>

//           {/* ORDER TYPE */}

//           <View style={styles.panel}>
//             <SectionTitle
//               title="Order Type"
//               subtitle="Select how this customer is ordering"
//             />

//             <View style={styles.twoColumns}>
//               <TouchableOpacity
//                 style={[
//                   styles.typeCard,
//                   orderType === "TAKEAWAY" && styles.typeCardHerb,
//                 ]}
//                 onPress={() => handleOrderTypeChange("TAKEAWAY")}
//               >
//                 <Text style={styles.typeIcon}>🥡</Text>
//                 <Text style={styles.typeTitle}>Takeaway</Text>
//                 <Text style={styles.typeSubtitle}>
//                   Customer takes the order
//                 </Text>
//               </TouchableOpacity>

//               <TouchableOpacity
//                 style={[
//                   styles.typeCard,
//                   orderType === "DINE_IN" && styles.typeCardChili,
//                   orderChannel !== "POS" && styles.disabledCard,
//                 ]}
//                 disabled={orderChannel !== "POS"}
//                 onPress={() => handleOrderTypeChange("DINE_IN")}
//               >
//                 <Text style={styles.typeIcon}>🍽️</Text>
//                 <Text style={styles.typeTitle}>Dine In</Text>
//                 <Text style={styles.typeSubtitle}>
//                   Customer eats at restaurant
//                 </Text>
//               </TouchableOpacity>
//             </View>
//           </View>

//           {/* ORDER CHANNEL */}

//           <View style={styles.panel}>
//             <SectionTitle
//               title="Order Channel"
//               subtitle="Record where this order came from"
//             />

//             <View style={styles.threeColumns}>
//               {[
//                 {
//                   value: "POS",
//                   label: "Direct POS",
//                   detail: "Walk-in / counter",
//                 },
//                 {
//                   value: "SWIGGY",
//                   label: "Swiggy",
//                   detail: "Marketplace order",
//                 },
//                 {
//                   value: "ZOMATO",
//                   label: "Zomato",
//                   detail: "Marketplace order",
//                 },
//               ].map((channel) => (
//                 <TouchableOpacity
//                   key={channel.value}
//                   style={[
//                     styles.channelCard,
//                     orderChannel === channel.value && styles.typeCardChili,
//                   ]}
//                   onPress={() => handleOrderChannelChange(channel.value)}
//                 >
//                   <Text style={styles.channelTitle}>{channel.label}</Text>
//                   <Text style={styles.typeSubtitle}>{channel.detail}</Text>
//                 </TouchableOpacity>
//               ))}
//             </View>
//           </View>

//           {/* TABLE SELECTION */}

//           {orderType === "DINE_IN" ? (
//             <View style={styles.panel}>
//               <View style={styles.rowBetween}>
//                 <SectionTitle
//                   title="Select Table"
//                   subtitle="Choose an available table"
//                 />

//                 {selectedTable ? (
//                   <TouchableOpacity onPress={() => setSelectedTable(null)}>
//                     <Text style={styles.clearText}>Clear</Text>
//                   </TouchableOpacity>
//                 ) : null}
//               </View>

//               {loadingTables ? (
//                 <ActivityIndicator color={COLORS.chili} />
//               ) : tables.filter((table) => table.active !== false).length ===
//                 0 ? (
//                 <Text style={styles.emptyMessage}>
//                   No restaurant tables found.
//                 </Text>
//               ) : (
//                 <View style={styles.tableGrid}>
//                   {tables
//                     .filter((table) => table.active !== false)
//                     .map((table) => {
//                       const selected =
//                         String(selectedTable?.id) === String(table.id);

//                       const occupied = table.status === "OCCUPIED";
//                       const unavailable = table.status === "OUT_OF_SERVICE";

//                       return (
//                         <TouchableOpacity
//                           key={String(table.id)}
//                           disabled={occupied || unavailable}
//                           onPress={() => handleTableSelect(table)}
//                           style={[
//                             styles.tableCard,
//                             selected && styles.selectedTableCard,
//                             occupied && styles.occupiedTableCard,
//                             unavailable && styles.unavailableTableCard,
//                           ]}
//                         >
//                           <Text style={styles.tableName}>
//                             {table.tableName || `Table ${table.id}`}
//                           </Text>
//                           <Text style={styles.typeSubtitle}>
//                             Capacity: {table.capacity || "-"}
//                           </Text>
//                           <Text style={styles.tableStatus}>
//                             {selected
//                               ? "Selected"
//                               : occupied
//                                 ? "Occupied"
//                                 : unavailable
//                                   ? "Out of Service"
//                                   : "Available"}
//                           </Text>
//                         </TouchableOpacity>
//                       );
//                     })}
//                 </View>
//               )}

//               {!selectedTable ? (
//                 <Text style={styles.errorText}>Please select a table.</Text>
//               ) : (
//                 <View style={styles.selectedTableBanner}>
//                   <Text style={styles.selectedTableLabel}>SELECTED TABLE</Text>
//                   <Text style={styles.selectedTableName}>
//                     🍽️ {selectedTable.tableName}
//                   </Text>
//                   <Text style={styles.selectedTableLabel}>
//                     Capacity: {selectedTable.capacity}
//                   </Text>
//                 </View>
//               )}
//             </View>
//           ) : null}

//           {/* CATEGORY FILTER */}

//           <View style={styles.categoryHeading}>
//             <Text style={styles.sectionTitle}>Menu Categories</Text>
//             {loadingCategories ? (
//               <ActivityIndicator size="small" color={COLORS.chili} />
//             ) : null}
//           </View>

//           <ScrollView
//             horizontal
//             showsHorizontalScrollIndicator={false}
//             style={styles.categoryScroll}
//             contentContainerStyle={styles.categoryContent}
//           >
//             <TouchableOpacity
//               onPress={() => setSelectedCategory("all")}
//               style={[
//                 styles.categoryPill,
//                 selectedCategory === "all" && styles.categoryPillActive,
//               ]}
//             >
//               <Text
//                 style={[
//                   styles.categoryPillText,
//                   selectedCategory === "all" && styles.categoryPillTextActive,
//                 ]}
//               >
//                 All Items
//               </Text>
//             </TouchableOpacity>

//             {categories.map((category) => {
//               const active = String(selectedCategory) === String(category.id);

//               return (
//                 <TouchableOpacity
//                   key={String(category.id)}
//                   onPress={() => setSelectedCategory(category.id)}
//                   style={[
//                     styles.categoryPill,
//                     active && styles.categoryPillActive,
//                   ]}
//                 >
//                   <Text
//                     style={[
//                       styles.categoryPillText,
//                       active && styles.categoryPillTextActive,
//                     ]}
//                   >
//                     {category.name}
//                   </Text>
//                 </TouchableOpacity>
//               );
//             })}
//           </ScrollView>

//           {/* MENU ITEMS */}

//           {loadingMenu ? (
//             <View style={styles.loadingBox}>
//               <ActivityIndicator size="large" color={COLORS.chili} />
//               <Text style={styles.mutedText}>Loading menu...</Text>
//             </View>
//           ) : filteredItems.length === 0 ? (
//             <View style={styles.loadingBox}>
//               <Text style={styles.emptyMessage}>No menu items available.</Text>
//             </View>
//           ) : (
//             <View style={styles.menuGrid}>
//               {filteredItems.map((item) => (
//                 <TouchableOpacity
//                   key={String(item.id)}
//                   style={styles.menuCard}
//                   onPress={() => addToCart(item)}
//                   activeOpacity={0.8}
//                 >
//                   {menuItemImages[String(item.id)] ? (
//                     <Image
//                       source={{
//                         uri: menuItemImages[String(item.id)],
//                       }}
//                       style={styles.menuImage}
//                       resizeMode="cover"
//                       onError={() => {
//                         setMenuItemImages((previous) => {
//                           const updated = { ...previous };
//                           delete updated[String(item.id)];
//                           return updated;
//                         });
//                       }}
//                     />
//                   ) : (
//                     <View style={styles.noImage}>
//                       <Text style={styles.noImageIcon}>🍽️</Text>
//                     </View>
//                   )}

//                   <View style={styles.menuCardContent}>
//                     <Text style={styles.menuItemName} numberOfLines={2}>
//                       {item.name}
//                     </Text>

//                     <View style={styles.rowBetween}>
//                       <Text style={styles.menuPrice}>
//                         {formatCurrency(item.price)}
//                       </Text>
//                       <Text style={styles.addIcon}>＋</Text>
//                     </View>

//                     {gstEnabled ? (
//                       <Text style={styles.menuTax}>
//                         GST {getItemTaxRate(item)}% extra
//                       </Text>
//                     ) : null}
//                   </View>
//                 </TouchableOpacity>
//               ))}
//             </View>
//           )}

//           {/* PRINTER AND RECEIPT SETTINGS */}

//           <Text style={styles.footer}>SwiftOrder · Direct Billing</Text>
//         </ScrollView>

//         {/* CART MODAL */}

//         <Modal
//           visible={showCart}
//           animationType="slide"
//           presentationStyle="pageSheet"
//           statusBarTranslucent
//           navigationBarTranslucent
//           onRequestClose={() => setShowCart(false)}
//         >
//           <View style={styles.modalScreen}>
//             <View
//               style={[styles.modalHeader, { paddingTop: 15 + modalTopPad }]}
//             >
//               <View>
//                 <Text style={styles.modalTitle}>Direct Bill</Text>
//                 <Text style={styles.mutedText}>
//                   {formatOrderType(orderType)} ·{" "}
//                   {formatOrderChannel(orderChannel)}
//                 </Text>
//               </View>

//               <TouchableOpacity onPress={() => setShowCart(false)} hitSlop={10}>
//                 <Text style={styles.closeText}>Close</Text>
//               </TouchableOpacity>
//             </View>

//             <ScrollView
//               style={{ flex: 1 }}
//               contentContainerStyle={[
//                 styles.cartModalContent,
//                 { paddingBottom: 40 + modalBottomPad },
//               ]}
//               keyboardShouldPersistTaps="handled"
//             >
//               {renderCartContent()}
//             </ScrollView>
//           </View>
//         </Modal>

//         {/* EMPTY PAYMENT CONFIRMATION */}

//         <Modal
//           visible={showEmptyPayConfirm}
//           transparent
//           animationType="fade"
//           statusBarTranslucent
//           onRequestClose={() => {
//             setShowEmptyPayConfirm(false);
//             setPendingAction(null);
//           }}
//         >
//           <View style={styles.confirmOverlay}>
//             <View style={styles.confirmCard}>
//               <Text style={styles.confirmIcon}>⚠️</Text>
//               <Text style={styles.confirmTitle}>Payment is empty</Text>

//               <Text style={styles.confirmText}>
//                 No cash or online amount has been entered. Are you sure this
//                 bill of{" "}
//                 <Text style={{ fontWeight: "900" }}>
//                   {formatCurrency(totals.totalAmount)}
//                 </Text>{" "}
//                 was not paid? It will be saved as UNPAID.
//               </Text>

//               <View style={styles.twoColumns}>
//                 <View style={styles.flexOne}>
//                   <ActionButton
//                     label="Enter payment"
//                     variant="secondary"
//                     onPress={() => {
//                       setShowEmptyPayConfirm(false);
//                       setPendingAction(null);
//                     }}
//                   />
//                 </View>

//                 <View style={styles.flexOne}>
//                   <ActionButton
//                     label="Yes, unpaid"
//                     onPress={handleConfirmUnpaid}
//                   />
//                 </View>
//               </View>
//             </View>
//           </View>
//         </Modal>

//         {renderInvoice()}

//         {/* BLUETOOTH PRINTER */}
//         <BluetoothPrinterModal
//           visible={btOpen}
//           onClose={() => setBtOpen(false)}
//         />
//       </View>
//     </KeyboardAvoidingView>
//   );
// }

// // --------------------------------------------------
// // RECEIPT ROW
// // --------------------------------------------------

// function ReceiptRow({
//   label,
//   value,
//   bold = false,
//   muted = false,
// }: {
//   label: string;
//   value: string;
//   bold?: boolean;
//   muted?: boolean;
// }) {
//   return (
//     <View style={styles.receiptRow}>
//       <Text
//         style={[
//           styles.receiptRowText,
//           bold && styles.receiptBold,
//           muted && styles.receiptMuted,
//         ]}
//       >
//         {label}
//       </Text>
//       <Text
//         style={[
//           styles.receiptRowText,
//           styles.receiptRight,
//           bold && styles.receiptBold,
//           muted && styles.receiptMuted,
//         ]}
//       >
//         {value}
//       </Text>
//     </View>
//   );
// }

// // --------------------------------------------------
// // STYLES
// // --------------------------------------------------

// const styles = StyleSheet.create({
//   screen: {
//     flex: 1,
//     backgroundColor: COLORS.background,
//   },
//   mainScroll: {
//     flex: 1,
//   },
//   mainContent: {
//     padding: 15,
//     paddingBottom: 40,
//   },
//   notice: {
//     backgroundColor: COLORS.paleGreen,
//     borderColor: "#bfe0cd",
//     borderWidth: 1,
//     padding: 11,
//     borderRadius: 8,
//     marginBottom: 14,
//   },
//   noticeText: {
//     color: COLORS.herbDark,
//     fontSize: 12,
//     fontWeight: "700",
//   },
//   header: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     marginBottom: 19,
//     gap: 8,
//   },
//   titleLine: {
//     flexDirection: "row",
//     alignItems: "center",
//     flexWrap: "wrap",
//     gap: 8,
//   },
//   pageTitle: {
//     color: COLORS.ink,
//     fontSize: 29,
//     fontWeight: "900",
//   },
//   directBadge: {
//     backgroundColor: COLORS.mustard,
//     color: "#633806",
//     fontSize: 10,
//     fontWeight: "900",
//     paddingHorizontal: 10,
//     paddingVertical: 5,
//     overflow: "hidden",
//     borderRadius: 20,
//   },
//   pageSubtitle: {
//     color: COLORS.stone,
//     fontSize: 12,
//     marginTop: 4,
//   },
//   gstNote: {
//     color: COLORS.herbDark,
//     fontSize: 10,
//     fontWeight: "800",
//     marginTop: 7,
//   },
//   cartToggle: {
//     backgroundColor: COLORS.chili,
//     paddingHorizontal: 14,
//     paddingVertical: 12,
//     borderRadius: 10,
//   },
//   cartToggleText: {
//     color: COLORS.white,
//     fontWeight: "800",
//     fontSize: 13,
//   },
//   panel: {
//     backgroundColor: COLORS.white,
//     borderColor: COLORS.line,
//     borderWidth: 1,
//     borderRadius: 14,
//     padding: 16,
//     marginBottom: 15,
//   },
//   sectionHeading: {
//     flex: 1,
//     marginBottom: 12,
//   },
//   sectionTitle: {
//     color: COLORS.ink,
//     fontSize: 16,
//     fontWeight: "900",
//   },
//   sectionSubtitle: {
//     color: COLORS.stoneLight,
//     fontSize: 11,
//     marginTop: 4,
//   },
//   twoColumns: {
//     flexDirection: "row",
//     gap: 10,
//   },
//   threeColumns: {
//     flexDirection: "row",
//     gap: 8,
//   },
//   flexOne: {
//     flex: 1,
//   },
//   typeCard: {
//     flex: 1,
//     borderWidth: 1.5,
//     borderColor: COLORS.line,
//     borderRadius: 12,
//     padding: 12,
//     backgroundColor: COLORS.paper,
//   },
//   typeCardHerb: {
//     borderColor: COLORS.herb,
//     backgroundColor: COLORS.paleGreen,
//   },
//   typeCardChili: {
//     borderColor: COLORS.chili,
//     backgroundColor: COLORS.paleRed,
//   },
//   disabledCard: {
//     opacity: 0.4,
//   },
//   typeIcon: {
//     fontSize: 24,
//     marginBottom: 7,
//   },
//   typeTitle: {
//     color: COLORS.ink,
//     fontSize: 13,
//     fontWeight: "800",
//   },
//   typeSubtitle: {
//     color: COLORS.stone,
//     fontSize: 10,
//     marginTop: 4,
//     lineHeight: 15,
//   },
//   channelCard: {
//     flex: 1,
//     minHeight: 73,
//     justifyContent: "center",
//     borderWidth: 1.5,
//     borderColor: COLORS.line,
//     borderRadius: 11,
//     padding: 9,
//     backgroundColor: COLORS.paper,
//   },
//   channelTitle: {
//     color: COLORS.ink,
//     fontSize: 12,
//     fontWeight: "900",
//   },
//   tableGrid: {
//     flexDirection: "row",
//     flexWrap: "wrap",
//     gap: 9,
//   },
//   tableCard: {
//     width: "48%",
//     borderRadius: 12,
//     borderWidth: 1.5,
//     borderColor: COLORS.line,
//     padding: 12,
//     backgroundColor: COLORS.paper,
//   },
//   selectedTableCard: {
//     borderColor: COLORS.chili,
//     backgroundColor: COLORS.paleRed,
//   },
//   occupiedTableCard: {
//     borderColor: "#f0ccc4",
//     backgroundColor: "#fdf4f1",
//     opacity: 0.65,
//   },
//   unavailableTableCard: {
//     backgroundColor: COLORS.background,
//     opacity: 0.6,
//   },
//   tableName: {
//     color: COLORS.ink,
//     fontWeight: "900",
//     fontSize: 13,
//   },
//   tableStatus: {
//     color: COLORS.stone,
//     fontSize: 10,
//     fontWeight: "800",
//     marginTop: 9,
//   },
//   selectedTableBanner: {
//     backgroundColor: COLORS.paleRed,
//     borderColor: COLORS.chili,
//     borderWidth: 1,
//     borderRadius: 12,
//     padding: 13,
//     marginTop: 13,
//   },
//   selectedTableLabel: {
//     color: COLORS.chiliDark,
//     fontSize: 10,
//     fontWeight: "800",
//   },
//   selectedTableName: {
//     color: COLORS.chiliDark,
//     fontSize: 18,
//     fontWeight: "900",
//     marginVertical: 4,
//   },
//   clearText: {
//     color: COLORS.chili,
//     fontSize: 12,
//     fontWeight: "800",
//   },
//   emptyMessage: {
//     color: COLORS.stoneLight,
//     fontSize: 12,
//     textAlign: "center",
//     padding: 16,
//   },
//   categoryHeading: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     alignItems: "center",
//     marginBottom: 10,
//   },
//   categoryScroll: {
//     flexGrow: 0,
//     marginBottom: 15,
//   },
//   categoryContent: {
//     gap: 8,
//     paddingRight: 10,
//   },
//   categoryPill: {
//     backgroundColor: COLORS.white,
//     borderColor: COLORS.line,
//     borderWidth: 1,
//     borderRadius: 30,
//     paddingHorizontal: 16,
//     paddingVertical: 10,
//   },
//   categoryPillActive: {
//     backgroundColor: COLORS.ink,
//     borderColor: COLORS.ink,
//   },
//   categoryPillText: {
//     color: COLORS.stone,
//     fontSize: 12,
//     fontWeight: "700",
//   },
//   categoryPillTextActive: {
//     color: COLORS.white,
//   },
//   menuGrid: {
//     flexDirection: "row",
//     flexWrap: "wrap",
//     justifyContent: "space-between",
//     gap: 10,
//   },
//   menuCard: {
//     width: "48.3%",
//     backgroundColor: COLORS.white,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     borderRadius: 13,
//     overflow: "hidden",
//     marginBottom: 3,
//   },
//   menuImage: {
//     width: "100%",
//     height: 105,
//     backgroundColor: COLORS.background,
//   },
//   noImage: {
//     width: "100%",
//     height: 105,
//     backgroundColor: COLORS.background,
//     alignItems: "center",
//     justifyContent: "center",
//   },
//   noImageIcon: {
//     fontSize: 32,
//     opacity: 0.6,
//   },
//   menuCardContent: {
//     padding: 11,
//   },
//   menuItemName: {
//     color: COLORS.ink,
//     fontSize: 13,
//     fontWeight: "800",
//     minHeight: 36,
//   },
//   menuPrice: {
//     color: COLORS.herbDark,
//     fontWeight: "900",
//     fontSize: 13,
//   },
//   addIcon: {
//     color: COLORS.white,
//     backgroundColor: COLORS.chili,
//     borderRadius: 20,
//     overflow: "hidden",
//     paddingHorizontal: 8,
//     paddingVertical: 2,
//     fontSize: 17,
//     fontWeight: "900",
//   },
//   menuTax: {
//     color: COLORS.stoneLight,
//     fontSize: 9,
//     marginTop: 5,
//   },
//   loadingBox: {
//     padding: 35,
//     alignItems: "center",
//     gap: 10,
//   },
//   emptyCart: {
//     alignItems: "center",
//     paddingVertical: 25,
//   },
//   emptyCartIcon: {
//     fontSize: 35,
//     opacity: 0.5,
//   },
//   emptyCartTitle: {
//     color: COLORS.ink,
//     fontSize: 15,
//     fontWeight: "900",
//     marginTop: 7,
//   },
//   mutedText: {
//     color: COLORS.stoneLight,
//     fontSize: 11,
//     marginTop: 4,
//   },
//   cartLine: {
//     backgroundColor: COLORS.white,
//     borderColor: COLORS.line,
//     borderWidth: 1,
//     borderRadius: 12,
//     padding: 12,
//     marginBottom: 10,
//   },
//   cartLineTop: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     gap: 8,
//   },
//   cartItemName: {
//     color: COLORS.ink,
//     fontSize: 14,
//     fontWeight: "800",
//   },
//   removeButton: {
//     backgroundColor: COLORS.paleRed,
//     borderRadius: 7,
//     paddingHorizontal: 10,
//     paddingVertical: 7,
//     alignSelf: "flex-start",
//   },
//   removeButtonText: {
//     color: COLORS.chiliDark,
//     fontSize: 11,
//     fontWeight: "800",
//   },
//   cartLineBottom: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     marginTop: 12,
//   },
//   quantityControls: {
//     flexDirection: "row",
//     alignItems: "center",
//     gap: 12,
//   },
//   quantityButton: {
//     width: 36,
//     height: 36,
//     backgroundColor: COLORS.paper,
//     borderColor: COLORS.line,
//     borderWidth: 1,
//     borderRadius: 8,
//     alignItems: "center",
//     justifyContent: "center",
//   },
//   quantityButtonText: {
//     color: COLORS.ink,
//     fontSize: 20,
//     fontWeight: "800",
//   },
//   quantityText: {
//     color: COLORS.ink,
//     fontWeight: "900",
//     fontSize: 15,
//     minWidth: 18,
//     textAlign: "center",
//   },
//   cartLineTotal: {
//     color: COLORS.herbDark,
//     fontSize: 15,
//     fontWeight: "900",
//   },
//   notesContainer: {
//     marginTop: 13,
//   },
//   fieldLabel: {
//     color: COLORS.stone,
//     fontSize: 12,
//     fontWeight: "800",
//     marginBottom: 6,
//   },
//   input: {
//     backgroundColor: COLORS.paper,
//     borderColor: COLORS.line,
//     borderWidth: 1,
//     borderRadius: 10,
//     color: COLORS.ink,
//     fontSize: 14,
//     paddingHorizontal: 12,
//     paddingVertical: 10,
//     minHeight: 46,
//   },
//   notesInput: {
//     minHeight: 80,
//     textAlignVertical: "top",
//   },
//   characterCount: {
//     color: COLORS.stoneLight,
//     textAlign: "right",
//     fontSize: 10,
//     marginTop: 4,
//   },
//   divider: {
//     borderTopWidth: 1,
//     borderColor: COLORS.line,
//     borderStyle: "dashed",
//     marginVertical: 13,
//   },
//   rowBetween: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     alignItems: "center",
//     gap: 8,
//   },
//   rowGap: {
//     marginTop: 8,
//   },
//   totalRows: {
//     marginTop: 18,
//     paddingHorizontal: 4,
//   },
//   paymentPanel: {
//     backgroundColor: COLORS.white,
//     borderColor: COLORS.line,
//     borderWidth: 1,
//     borderRadius: 12,
//     padding: 14,
//     marginTop: 14,
//   },
//   panelTitle: {
//     color: COLORS.ink,
//     fontSize: 14,
//     fontWeight: "900",
//     marginBottom: 12,
//   },
//   summaryLabel: {
//     color: COLORS.stone,
//     fontSize: 13,
//   },
//   summaryValue: {
//     color: COLORS.ink,
//     fontSize: 13,
//     fontWeight: "700",
//   },
//   discountText: {
//     color: COLORS.herbDark,
//     fontSize: 13,
//     fontWeight: "700",
//   },
//   grandTotalLabel: {
//     color: COLORS.ink,
//     fontSize: 18,
//     fontWeight: "900",
//   },
//   grandTotalValue: {
//     color: COLORS.herbDark,
//     fontSize: 22,
//     fontWeight: "900",
//   },
//   paymentModes: {
//     flexDirection: "row",
//     gap: 8,
//     marginBottom: 14,
//   },
//   paymentModeButton: {
//     flex: 1,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     backgroundColor: COLORS.paper,
//     borderRadius: 10,
//     paddingVertical: 12,
//     alignItems: "center",
//   },
//   paymentModeActive: {
//     backgroundColor: COLORS.herb,
//     borderColor: COLORS.herb,
//   },
//   paymentModeText: {
//     color: COLORS.stone,
//     fontSize: 12,
//     fontWeight: "800",
//   },
//   paymentModeTextActive: {
//     color: COLORS.white,
//   },
//   hintText: {
//     color: COLORS.stone,
//     fontSize: 11,
//     lineHeight: 16,
//     marginTop: 10,
//   },
//   errorText: {
//     color: COLORS.chiliDark,
//     fontSize: 11,
//     fontWeight: "700",
//     marginTop: 9,
//   },
//   actionButton: {
//     minHeight: 48,
//     borderRadius: 10,
//     alignItems: "center",
//     justifyContent: "center",
//     paddingHorizontal: 9,
//     paddingVertical: 10,
//   },
//   primaryButton: {
//     backgroundColor: COLORS.chili,
//   },
//   secondaryButton: {
//     backgroundColor: COLORS.white,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//   },
//   greenButton: {
//     backgroundColor: COLORS.herb,
//   },
//   dangerButton: {
//     backgroundColor: COLORS.paleRed,
//   },
//   actionButtonText: {
//     color: COLORS.white,
//     fontSize: 13,
//     fontWeight: "900",
//     textAlign: "center",
//   },
//   secondaryButtonText: {
//     color: COLORS.ink,
//   },
//   dangerButtonText: {
//     color: COLORS.chiliDark,
//   },
//   disabledButton: {
//     opacity: 0.45,
//   },
//   printerRow: {
//     flexDirection: "row",
//     alignItems: "center",
//     gap: 12,
//     backgroundColor: COLORS.paper,
//     borderColor: COLORS.line,
//     borderWidth: 1,
//     borderRadius: 12,
//     padding: 13,
//   },
//   printerDot: {
//     width: 11,
//     height: 11,
//     borderRadius: 6,
//   },
//   printerName: {
//     color: COLORS.ink,
//     fontSize: 14,
//     fontWeight: "800",
//   },
//   printerStatus: {
//     fontSize: 11,
//     fontWeight: "700",
//     marginTop: 2,
//   },
//   manageText: {
//     color: COLORS.chili,
//     fontSize: 13,
//     fontWeight: "900",
//   },
//   switchRow: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     marginVertical: 16,
//   },
//   paperButton: {
//     flex: 1,
//     borderWidth: 1.5,
//     borderColor: COLORS.line,
//     backgroundColor: COLORS.paper,
//     borderRadius: 10,
//     padding: 13,
//     alignItems: "center",
//   },
//   paperButtonActive: {
//     borderColor: COLORS.chili,
//     backgroundColor: COLORS.paleRed,
//   },
//   paperButtonText: {
//     color: COLORS.ink,
//     fontSize: 13,
//     fontWeight: "800",
//   },
//   footer: {
//     color: COLORS.stoneLight,
//     textAlign: "center",
//     fontSize: 10,
//     marginTop: 25,
//   },
//   modalScreen: {
//     flex: 1,
//     backgroundColor: COLORS.background,
//   },
//   modalHeader: {
//     backgroundColor: COLORS.white,
//     borderBottomWidth: 1,
//     borderColor: COLORS.line,
//     paddingHorizontal: 16,
//     paddingBottom: 14,
//     flexDirection: "row",
//     justifyContent: "space-between",
//     alignItems: "center",
//   },
//   modalTitle: {
//     color: COLORS.ink,
//     fontSize: 20,
//     fontWeight: "900",
//   },
//   closeText: {
//     color: COLORS.chili,
//     fontSize: 14,
//     fontWeight: "800",
//   },
//   cartModalContent: {
//     padding: 15,
//     paddingBottom: 45,
//   },
//   invoiceScroll: {
//     padding: 14,
//     paddingBottom: 25,
//   },
//   receipt: {
//     backgroundColor: COLORS.white,
//     borderRadius: 10,
//     padding: 17,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//   },
//   receiptCenter: {
//     alignItems: "center",
//     marginBottom: 13,
//   },
//   receiptLogo: {
//     width: 105,
//     height: 60,
//     marginBottom: 5,
//   },
//   receiptBusinessName: {
//     color: COLORS.ink,
//     fontSize: 19,
//     fontWeight: "900",
//     textAlign: "center",
//   },
//   receiptMuted: {
//     color: COLORS.stone,
//     fontSize: 10,
//     marginTop: 3,
//     textAlign: "center",
//   },
//   receiptBold: {
//     color: COLORS.ink,
//     fontSize: 10,
//     fontWeight: "900",
//     marginTop: 4,
//   },
//   receiptDivider: {
//     borderTopWidth: 1,
//     borderStyle: "dashed",
//     borderColor: COLORS.line,
//     marginVertical: 10,
//   },
//   receiptRow: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     alignItems: "flex-start",
//     gap: 8,
//     marginVertical: 3,
//   },
//   receiptRowText: {
//     color: COLORS.ink,
//     fontSize: 11,
//     flex: 1,
//   },
//   receiptRight: {
//     textAlign: "right",
//   },
//   receiptItem: {
//     marginBottom: 9,
//   },
//   receiptTotal: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     alignItems: "center",
//     marginTop: 12,
//   },
//   receiptTotalLabel: {
//     color: COLORS.ink,
//     fontSize: 17,
//     fontWeight: "900",
//   },
//   receiptTotalValue: {
//     color: COLORS.herbDark,
//     fontSize: 19,
//     fontWeight: "900",
//   },
//   receiptStatus: {
//     color: COLORS.stone,
//     fontSize: 10,
//     textAlign: "right",
//     marginTop: 5,
//     fontWeight: "800",
//   },
//   receiptNote: {
//     color: COLORS.ink,
//     fontSize: 11,
//   },
//   receiptThankYou: {
//     color: COLORS.stone,
//     fontSize: 12,
//     textAlign: "center",
//     marginTop: 19,
//   },
//   invoiceActions: {
//     flexDirection: "row",
//     gap: 8,
//     paddingHorizontal: 14,
//     paddingTop: 10,
//   },
//   modalHint: {
//     color: COLORS.stone,
//     fontSize: 10,
//     textAlign: "center",
//     marginTop: 8,
//   },
//   confirmOverlay: {
//     flex: 1,
//     backgroundColor: "rgba(28,26,23,0.6)",
//     justifyContent: "center",
//     padding: 20,
//   },
//   confirmCard: {
//     backgroundColor: COLORS.white,
//     borderColor: COLORS.line,
//     borderWidth: 1,
//     borderRadius: 14,
//     padding: 19,
//   },
//   confirmIcon: {
//     textAlign: "center",
//     fontSize: 30,
//     marginBottom: 9,
//   },
//   confirmTitle: {
//     color: COLORS.ink,
//     fontSize: 21,
//     fontWeight: "900",
//     textAlign: "center",
//   },
//   confirmText: {
//     color: COLORS.stone,
//     fontSize: 12,
//     lineHeight: 19,
//     textAlign: "center",
//     marginTop: 10,
//     marginBottom: 18,
//   },
// });

// import { useCallback, useEffect, useMemo, useState } from "react";
// import {
//   ActivityIndicator,
//   Alert,
//   Image,
//   KeyboardAvoidingView,
//   Modal,
//   Platform,
//   ScrollView,
//   Share,
//   StyleSheet,
//   Text,
//   TextInput,
//   TouchableOpacity,
//   View
// } from "react-native";
// import { useSafeAreaInsets } from "react-native-safe-area-context";

// import {
//   createDirectOrder,
//   getAvailableMenuItems,
//   getBusinessLogoBlob,
//   getBusinessProfile,
//   getCategories,
//   getTables,
// } from "../apis/api";

// import { Buffer } from "buffer";
// import * as Print from "expo-print";
// import * as Sharing from "expo-sharing";
// // All print files live in src/utils (same folder Dashboard.tsx imports from).
// import BluetoothPrinterModal from "../utils/BluetoothPrinterModal";
// import { printInvoice, printSampleReceipt } from "../utils/escposReceipt";
// import {
//   getAutoCut,
//   getPaperSize,
//   PaperMm,
//   PrinterStatus,
//   setAutoCut,
//   setPaperSize,
//   subscribePrinter,
// } from "../utils/printerService";

// type MenuItem = {
//   id: string | number;
//   name: string;
//   price: number;
//   taxRate?: number;
//   imageUrl?: string;
//   category?: { id: string | number; name?: string } | null;
// };

// type Category = {
//   id: string | number;
//   name: string;
// };

// type RestaurantTable = {
//   id: string | number;
//   tableName: string;
//   capacity?: number;
//   status?: string;
//   active?: boolean;
// };

// type CartItem = {
//   menuItem: MenuItem;
//   quantity: number;
// };

// type InvoiceItem = {
//   id: string | number;
//   name: string;
//   price: number;
//   quantity: number;
//   taxRate: number;
//   taxAmount: number;
//   subtotal: number;
//   lineTotal: number;
// };

// type Invoice = {
//   orderNumber: string;
//   orderType: string;
//   orderChannel: string;
//   table: RestaurantTable | null;
//   specialInstructions: string;
//   createdAt: string;
//   gstEnabled: boolean;
//   taxInclusive: false;
//   defaultTaxRate: number;
//   subtotal: number;
//   taxAmount: number;
//   grossTotal: number;
//   discountPercent: number;
//   discountAmount: number;
//   totalAmount: number;
//   cashAmount: number;
//   onlineAmount: number;
//   paidAmount: number;
//   balanceDue: number;
//   paymentStatus: string;
//   items: InvoiceItem[];
// };

// type BusinessProfile = {
//   businessName?: string;
//   addressLine1?: string;
//   addressLine2?: string;
//   city?: string;
//   state?: string;
//   pinCode?: string;
//   phone?: string;
//   email?: string;
//   gstin?: string;
//   gstEnabled?: boolean;
//   defaultTaxRate?: number;
//   hasLogo?: boolean;
// };

// type PayMode = "CASH" | "ONLINE" | "SPLIT";
// type PendingAction = "bill" | "print" | "done" | null;

// const COLORS = {
//   ink: "#1c1a17",
//   paper: "#fbf9f4",
//   background: "#f2ede1",
//   chili: "#e4572e",
//   chiliDark: "#c43f1a",
//   herb: "#3f6b4f",
//   herbDark: "#2d4f39",
//   mustard: "#f2a93b",
//   amber: "#d9a21b",
//   stone: "#6b6459",
//   stoneLight: "#a49c8d",
//   line: "#ddd4c2",
//   white: "#fffdf8",
//   paleGreen: "#eaf3ee",
//   paleRed: "#fdece6",
// };

// const toNumber = (value: unknown): number => {
//   const number = Number(value);
//   return Number.isFinite(number) ? number : 0;
// };

// const roundMoney = (value: unknown): number =>
//   Math.round((toNumber(value) + Number.EPSILON) * 100) / 100;

// const cleanNumberInput = (raw: string): string => {
//   if (raw === "" || Number(raw) < 0) return "";
//   return raw.replace(/^0+(?=\d)/, "");
// };

// const formatCurrency = (value: unknown): string =>
//   new Intl.NumberFormat("en-IN", {
//     style: "currency",
//     currency: "INR",
//     minimumFractionDigits: 2,
//     maximumFractionDigits: 2,
//   }).format(toNumber(value));

// const escapeHtml = (value: unknown): string =>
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

// export default function DirectPOSView() {
//   const insets = useSafeAreaInsets();

//   // Modals are drawn edge-to-edge on Android, so add the status-bar inset.
//   const modalTopPad = Platform.OS === "android" ? insets.top : 0;
//   const modalBottomPad = Math.max(insets.bottom, 12);

//   // ------------------------------------------------
//   // DATA
//   // ------------------------------------------------

//   const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
//   const [categories, setCategories] = useState<Category[]>([]);
//   const [tables, setTables] = useState<RestaurantTable[]>([]);

//   const [businessProfile, setBusinessProfile] =
//     useState<BusinessProfile | null>(null);

//   const [logoUrl, setLogoUrl] = useState<string | null>(null);

//   const [loadingMenu, setLoadingMenu] = useState(true);
//   const [loadingTables, setLoadingTables] = useState(true);
//   const [loadingCategories, setLoadingCategories] = useState(true);

//   // ------------------------------------------------
//   // ORDER
//   // ------------------------------------------------

//   const [selectedCategory, setSelectedCategory] = useState<string | number>(
//     "all",
//   );

//   const [cart, setCart] = useState<CartItem[]>([]);

//   const [orderType, setOrderType] = useState<"TAKEAWAY" | "DINE_IN">(
//     "TAKEAWAY",
//   );

//   const [orderChannel, setOrderChannel] = useState("POS");

//   const [selectedTable, setSelectedTable] = useState<RestaurantTable | null>(
//     null,
//   );

//   const [specialInstructions, setSpecialInstructions] = useState("");

//   // ------------------------------------------------
//   // DISCOUNTS AND PAYMENT
//   // ------------------------------------------------

//   const [discountPercent, setDiscountPercent] = useState("");
//   const [discountAmountInput, setDiscountAmountInput] = useState("");

//   const [cashAmount, setCashAmount] = useState("");
//   const [onlineAmount, setOnlineAmount] = useState("");

//   const [payMode, setPayMode] = useState<PayMode>("SPLIT");
//   const [onlineTouched, setOnlineTouched] = useState(false);

//   // ------------------------------------------------
//   // INVOICE AND UI
//   // ------------------------------------------------

//   const [invoiceData, setInvoiceData] = useState<Invoice | null>(null);
//   const [showInvoice, setShowInvoice] = useState(false);
//   const [showCart, setShowCart] = useState(false);
//   const [showEmptyPayConfirm, setShowEmptyPayConfirm] = useState(false);

//   const [pendingAction, setPendingAction] = useState<PendingAction>(null);

//   const [isProcessing, setIsProcessing] = useState(false);
//   const [notice, setNotice] = useState("");

//   // ------------------------------------------------
//   // BLUETOOTH PRINTER + RECEIPT SETTINGS
//   // ------------------------------------------------

//   const [btOpen, setBtOpen] = useState(false);
//   const [printerStatus, setPrinterStatus] =
//     useState<PrinterStatus>("disconnected");
//   const [printerName, setPrinterName] = useState<string | null>(null);
//   const [testing, setTesting] = useState(false);

//   const [paperMm, setPaperMm] = useState<PaperMm>(58);
//   const [autoCut, setAutoCutState] = useState(true);

//   useEffect(() => {
//     void getPaperSize().then(setPaperMm);
//     void getAutoCut().then(setAutoCutState);

//     return subscribePrinter((status, printer) => {
//       setPrinterStatus(status);
//       setPrinterName(printer?.name ?? null);
//     });
//   }, []);

//   const handlePaperChange = (mm: PaperMm) => {
//     setPaperMm(mm);
//     void setPaperSize(mm);
//   };

//   const handleAutoCutChange = (value: boolean) => {
//     setAutoCutState(value);
//     void setAutoCut(value);
//   };

//   const gstEnabled = Boolean(businessProfile?.gstEnabled);

//   const businessDefaultTaxRate = gstEnabled
//     ? toNumber(businessProfile?.defaultTaxRate)
//     : 0;

//   // ------------------------------------------------
//   // LOAD DATA
//   // ------------------------------------------------

//   const loadMenu = useCallback(async () => {
//     try {
//       setLoadingMenu(true);
//       const data = await getAvailableMenuItems();
//       setMenuItems(Array.isArray(data) ? data : []);
//     } catch (error) {
//       console.error("Failed to load menu:", error);
//       Alert.alert("Error", "Unable to load menu items.");
//     } finally {
//       setLoadingMenu(false);
//     }
//   }, []);

//   const loadCategories = useCallback(async () => {
//     try {
//       setLoadingCategories(true);
//       const data = await getCategories();
//       setCategories(Array.isArray(data) ? data : []);
//     } catch (error) {
//       console.error("Failed to load categories:", error);
//     } finally {
//       setLoadingCategories(false);
//     }
//   }, []);

//   const loadTables = useCallback(async () => {
//     try {
//       setLoadingTables(true);
//       const data = await getTables();
//       setTables(Array.isArray(data) ? data : []);
//     } catch (error) {
//       console.error("Failed to load tables:", error);
//       setTables([]);
//     } finally {
//       setLoadingTables(false);
//     }
//   }, []);

//   const loadBusinessProfile = useCallback(async () => {
//     try {
//       const data = await getBusinessProfile();

//       if (!data) return;

//       setBusinessProfile(data);

//       if (data.hasLogo) {
//         try {
//           const response = await getBusinessLogoBlob();
//           const imageData = response?.data ?? response;

//           if (typeof imageData === "string") {
//             setLogoUrl(
//               imageData.startsWith("data:")
//                 ? imageData
//                 : `data:image/jpeg;base64,${imageData}`,
//             );
//           } else if (
//             imageData instanceof ArrayBuffer ||
//             ArrayBuffer.isView(imageData)
//           ) {
//             const bytes =
//               imageData instanceof ArrayBuffer
//                 ? Buffer.from(imageData)
//                 : Buffer.from(
//                     imageData.buffer,
//                     imageData.byteOffset,
//                     imageData.byteLength,
//                   );

//             const contentType =
//               response?.headers?.["content-type"] || "image/jpeg";

//             setLogoUrl(
//               `data:${contentType};base64,${bytes.toString("base64")}`,
//             );
//           } else {
//             console.warn("Unsupported business logo response:", imageData);
//           }
//         } catch (error) {
//           console.warn("Could not load business logo:", error);
//         }
//       } else {
//         setLogoUrl(null);
//       }
//     } catch (error) {
//       console.error("Failed to load business profile:", error);
//     }
//   }, []);

//   useEffect(() => {
//     loadMenu();
//     loadCategories();
//     loadTables();
//     loadBusinessProfile();
//   }, [loadMenu, loadCategories, loadTables, loadBusinessProfile]);

//   useEffect(() => {
//     if (!notice) return;

//     const timer = setTimeout(() => setNotice(""), 4000);
//     return () => clearTimeout(timer);
//   }, [notice]);

//   // ------------------------------------------------
//   // GST CALCULATIONS
//   // Direct POS GST is always extra.
//   // ₹500 + 5% GST = ₹525
//   // ------------------------------------------------

//   const getItemTaxRate = (menuItem: MenuItem): number => {
//     const itemRate = toNumber(menuItem?.taxRate);
//     return itemRate > 0 ? itemRate : businessDefaultTaxRate;
//   };

//   const calculateLine = (menuItem: MenuItem, quantity: number) => {
//     const price = roundMoney(menuItem?.price);
//     const qty = Math.max(0, Math.floor(toNumber(quantity)));
//     const subtotal = roundMoney(price * qty);

//     if (!gstEnabled) {
//       return {
//         subtotal,
//         taxRate: 0,
//         taxAmount: 0,
//         total: subtotal,
//       };
//     }

//     const taxRate = roundMoney(getItemTaxRate(menuItem));

//     if (taxRate <= 0) {
//       return {
//         subtotal,
//         taxRate: 0,
//         taxAmount: 0,
//         total: subtotal,
//       };
//     }

//     const taxAmount = roundMoney((subtotal * taxRate) / 100);

//     return {
//       subtotal,
//       taxRate,
//       taxAmount,
//       total: roundMoney(subtotal + taxAmount),
//     };
//   };

//   const totals = useMemo(() => {
//     let subtotal = 0;
//     let taxAmount = 0;
//     let grossTotal = 0;

//     cart.forEach((item) => {
//       const line = calculateLine(item.menuItem, item.quantity);
//       subtotal = roundMoney(subtotal + line.subtotal);
//       taxAmount = roundMoney(taxAmount + line.taxAmount);
//       grossTotal = roundMoney(grossTotal + line.total);
//     });

//     const percent = Math.max(0, Math.min(100, toNumber(discountPercent)));

//     let amount = Math.max(0, toNumber(discountAmountInput));

//     if (percent > 0) {
//       amount = roundMoney((grossTotal * percent) / 100);
//     }

//     amount = Math.min(amount, grossTotal);

//     return {
//       subtotal,
//       taxAmount,
//       grossTotal,
//       discountPercent: roundMoney(percent),
//       discountAmount: roundMoney(amount),
//       totalAmount: roundMoney(Math.max(0, grossTotal - amount)),
//     };
//     // eslint-disable-next-line react-hooks/exhaustive-deps
//   }, [
//     cart,
//     discountPercent,
//     discountAmountInput,
//     gstEnabled,
//     businessDefaultTaxRate,
//   ]);

//   // ------------------------------------------------
//   // PAYMENT CALCULATIONS
//   // ------------------------------------------------

//   const getPayment = (totalAmount: number) => {
//     if (payMode === "CASH") {
//       return {
//         cash: roundMoney(totalAmount),
//         online: 0,
//       };
//     }

//     if (payMode === "ONLINE") {
//       return {
//         cash: 0,
//         online: roundMoney(totalAmount),
//       };
//     }

//     const cash = roundMoney(Math.max(0, toNumber(cashAmount)));

//     if (!onlineTouched) {
//       return {
//         cash,
//         online: roundMoney(Math.max(0, totalAmount - cash)),
//       };
//     }

//     return {
//       cash,
//       online: roundMoney(Math.max(0, toNumber(onlineAmount))),
//     };
//   };

//   const currentPayment = getPayment(totals.totalAmount);

//   const paymentPaid = roundMoney(currentPayment.cash + currentPayment.online);

//   const paymentOverpaid = paymentPaid > totals.totalAmount;

//   const balanceDue = roundMoney(Math.max(0, totals.totalAmount - paymentPaid));

//   // ------------------------------------------------
//   // MENU AND CART
//   // ------------------------------------------------

//   const filteredItems =
//     selectedCategory === "all"
//       ? menuItems
//       : menuItems.filter(
//           (item) =>
//             item.category &&
//             String(item.category.id) === String(selectedCategory),
//         );

//   const addToCart = (menuItem: MenuItem) => {
//     setCart((previous) => {
//       const existing = previous.find(
//         (item) => String(item.menuItem.id) === String(menuItem.id),
//       );

//       if (existing) {
//         return previous.map((item) =>
//           String(item.menuItem.id) === String(menuItem.id)
//             ? { ...item, quantity: item.quantity + 1 }
//             : item,
//         );
//       }

//       return [...previous, { menuItem, quantity: 1 }];
//     });
//   };

//   const updateQuantity = (id: string | number, change: number) => {
//     setCart((previous) =>
//       previous
//         .map((item) =>
//           String(item.menuItem.id) === String(id)
//             ? { ...item, quantity: item.quantity + change }
//             : item,
//         )
//         .filter((item) => item.quantity > 0),
//     );
//   };

//   const removeFromCart = (id: string | number) => {
//     setCart((previous) =>
//       previous.filter((item) => String(item.menuItem.id) !== String(id)),
//     );
//   };

//   const totalItems = cart.reduce((total, item) => total + item.quantity, 0);

//   // ------------------------------------------------
//   // ORDER TYPE AND CHANNEL
//   // ------------------------------------------------

//   const handleOrderTypeChange = (type: "TAKEAWAY" | "DINE_IN") => {
//     if (type === "DINE_IN" && orderChannel !== "POS") {
//       Alert.alert(
//         "Not available",
//         "Swiggy and Zomato orders must be Takeaway.",
//       );
//       return;
//     }

//     setOrderType(type);

//     if (type === "TAKEAWAY") {
//       setSelectedTable(null);
//     }
//   };

//   const handleOrderChannelChange = (channel: string) => {
//     setOrderChannel(channel);

//     if (channel !== "POS") {
//       setOrderType("TAKEAWAY");
//       setSelectedTable(null);
//     }
//   };

//   const formatOrderChannel = (channel: string) => {
//     if (channel === "SWIGGY") return "Swiggy";
//     if (channel === "ZOMATO") return "Zomato";
//     return "Direct POS";
//   };

//   const formatOrderType = (type: string) =>
//     type === "DINE_IN" ? "🍽️ DINE IN" : "🥡 TAKEAWAY";

//   const handleTableSelect = (table: RestaurantTable) => {
//     if (table.status === "OCCUPIED") {
//       Alert.alert(
//         "Table occupied",
//         `${table.tableName} is currently occupied.`,
//       );
//       return;
//     }

//     if (table.status === "OUT_OF_SERVICE") {
//       Alert.alert("Table unavailable", `${table.tableName} is out of service.`);
//       return;
//     }

//     setSelectedTable(table);
//   };

//   // ------------------------------------------------
//   // PAYMENT MODE
//   // ------------------------------------------------

//   const handlePayMode = (mode: PayMode) => {
//     if (mode === payMode && mode !== "SPLIT") {
//       setCashAmount("");
//       setOnlineAmount("");
//       setOnlineTouched(false);
//       setPayMode("SPLIT");
//       return;
//     }

//     if (mode === "SPLIT") {
//       setCashAmount("");
//       setOnlineAmount("");
//       setOnlineTouched(false);
//     }

//     setPayMode(mode);
//   };

//   // ------------------------------------------------
//   // BUILD INVOICE
//   // ------------------------------------------------

//   const buildInvoice = (
//     action: PendingAction = "bill",
//     skipEmptyConfirm = false,
//   ): Invoice | null => {
//     if (cart.length === 0) {
//       Alert.alert("Empty cart", "Please add at least one item.");
//       return null;
//     }

//     if (orderType === "DINE_IN" && !selectedTable) {
//       Alert.alert("Select table", "Please select a table for Dine In.");
//       return null;
//     }

//     if (orderChannel !== "POS" && orderType !== "TAKEAWAY") {
//       Alert.alert(
//         "Invalid order type",
//         "Swiggy and Zomato orders must be Takeaway.",
//       );
//       return null;
//     }

//     const payment = getPayment(totals.totalAmount);
//     const paid = roundMoney(payment.cash + payment.online);

//     if (paid > totals.totalAmount) {
//       Alert.alert(
//         "Payment error",
//         "Cash + online amount cannot exceed the final bill amount.",
//       );
//       return null;
//     }

//     if (!skipEmptyConfirm && paid <= 0 && totals.totalAmount > 0) {
//       setPendingAction(action);
//       setShowEmptyPayConfirm(true);
//       return null;
//     }

//     const invoiceItems: InvoiceItem[] = cart.map((item) => {
//       const line = calculateLine(item.menuItem, item.quantity);

//       return {
//         id: item.menuItem.id,
//         name: item.menuItem.name,
//         price: roundMoney(item.menuItem.price),
//         quantity: item.quantity,
//         taxRate: line.taxRate,
//         taxAmount: line.taxAmount,
//         subtotal: line.subtotal,
//         lineTotal: line.total,
//       };
//     });

//     return {
//       orderNumber: `POS-${Date.now()}`,
//       orderType,
//       orderChannel,
//       table: selectedTable,
//       specialInstructions,
//       createdAt: new Date().toISOString(),

//       gstEnabled,
//       taxInclusive: false,
//       defaultTaxRate: businessDefaultTaxRate,

//       subtotal: totals.subtotal,
//       taxAmount: totals.taxAmount,
//       grossTotal: totals.grossTotal,
//       discountPercent: totals.discountPercent,
//       discountAmount: totals.discountAmount,
//       totalAmount: totals.totalAmount,

//       cashAmount: payment.cash,
//       onlineAmount: payment.online,
//       paidAmount: paid,
//       balanceDue: roundMoney(totals.totalAmount - paid),

//       paymentStatus:
//         paid >= totals.totalAmount
//           ? "PAID"
//           : paid > 0
//             ? "PARTIALLY_PAID"
//             : "UNPAID",

//       items: invoiceItems,
//     };
//   };

//   // ------------------------------------------------
//   // BACKEND ORDER PAYLOAD
//   // Send original menu item price. Backend calculates GST.
//   // ------------------------------------------------

//   const buildOrderPayload = (invoice: Invoice) => ({
//     orderNumber: invoice.orderNumber,
//     orderType: invoice.orderType,
//     orderChannel: invoice.orderChannel || "POS",

//     tableId: invoice.orderType === "DINE_IN" ? invoice.table?.id : null,

//     specialInstructions: invoice.specialInstructions || null,

//     discountPercent: toNumber(invoice.discountPercent),
//     discountAmount: toNumber(invoice.discountAmount),

//     cashAmount: toNumber(invoice.cashAmount),
//     onlineAmount: toNumber(invoice.onlineAmount),

//     items: invoice.items.map((item) => ({
//       menuItemId: item.id,
//       quantity: item.quantity,
//       price: item.price,
//       specialInstructions: null,
//       taxRate: item.taxRate,
//     })),
//   });

//   // ------------------------------------------------
//   // INVOICE PREVIEW
//   // ------------------------------------------------

//   const handleGenerateBill = (skipEmptyConfirm = false) => {
//     const invoice = buildInvoice("bill", skipEmptyConfirm);

//     if (!invoice) return false;

//     setShowEmptyPayConfirm(false);
//     setPendingAction(null);
//     setInvoiceData(invoice);
//     setShowInvoice(true);
//     setShowCart(false);

//     return true;
//   };

//   // ------------------------------------------------
//   // RESET AFTER SUCCESSFUL SAVE
//   // ------------------------------------------------

//   const resetAfterSave = () => {
//     setCart([]);
//     setOrderType("TAKEAWAY");
//     setOrderChannel("POS");
//     setSelectedTable(null);

//     setDiscountPercent("");
//     setDiscountAmountInput("");

//     setCashAmount("");
//     setOnlineAmount("");
//     setOnlineTouched(false);
//     setPayMode("SPLIT");

//     setSpecialInstructions("");

//     setInvoiceData(null);
//     setShowInvoice(false);
//     setShowCart(false);
//     setShowEmptyPayConfirm(false);
//     setPendingAction(null);
//   };

//   // ------------------------------------------------
//   // SAVE ORDER
//   // ------------------------------------------------

//   const showSaveError = (error: any) => {
//     console.error("Direct POS order failed:", error);
//     console.error("Server response:", error?.response?.data);

//     const serverMessage = error?.response?.data;

//     Alert.alert(
//       "Order failed",
//       typeof serverMessage === "string"
//         ? serverMessage
//         : serverMessage?.message || "Unable to save order.",
//     );
//   };

//   const saveOrder = async (invoice: Invoice) => {
//     await createDirectOrder(buildOrderPayload(invoice));
//     await loadTables();
//   };

//   const handleDone = async (skipEmptyConfirm = false) => {
//     if (isProcessing) return;

//     const invoice = buildInvoice("done", skipEmptyConfirm);
//     if (!invoice) return;

//     setShowEmptyPayConfirm(false);
//     setPendingAction(null);
//     setIsProcessing(true);

//     try {
//       await saveOrder(invoice);
//       resetAfterSave();
//       setNotice(`Order ${invoice.orderNumber} saved successfully.`);
//     } catch (error) {
//       showSaveError(error);
//     } finally {
//       setIsProcessing(false);
//     }
//   };

//   const handleInvoiceDone = async () => {
//     if (!invoiceData || isProcessing) return;

//     setIsProcessing(true);

//     try {
//       await saveOrder(invoiceData);
//       resetAfterSave();
//       Alert.alert("Success", "Order saved successfully.");
//     } catch (error) {
//       showSaveError(error);
//     } finally {
//       setIsProcessing(false);
//     }
//   };

//   // ------------------------------------------------
//   // HTML RECEIPT (used for PDF and the system-print fallback)
//   // ------------------------------------------------

//   const buildReceiptHtml = (invoice: Invoice) => {
//     const business = businessProfile || {};

//     const address = [
//       business.addressLine1,
//       business.addressLine2,
//       business.city,
//       business.state,
//       business.pinCode,
//     ]
//       .filter(Boolean)
//       .join(", ");

//     const itemRows = invoice.items
//       .map(
//         (item) => `
//           <tr>
//             <td>
//               ${escapeHtml(item.name)}
//               <br/>
//               <small>${item.quantity} × ${escapeHtml(formatCurrency(item.price))}</small>
//               ${
//                 invoice.gstEnabled && item.taxRate > 0
//                   ? `<br/><small>GST ${item.taxRate}%: ${escapeHtml(formatCurrency(item.taxAmount))}</small>`
//                   : ""
//               }
//             </td>
//             <td class="right">${escapeHtml(formatCurrency(item.lineTotal))}</td>
//           </tr>
//         `,
//       )
//       .join("");

//     return `
//       <!DOCTYPE html>
//       <html>
//       <head>
//         <meta name="viewport" content="width=device-width, initial-scale=1"/>
//         <style>
//           * { box-sizing: border-box; }
//           body {
//             font-family: Arial, sans-serif;
//             color: #111;
//             width: 100%;
//             margin: 0;
//             padding: 12px;
//             font-size: 12px;
//           }
//           .center { text-align: center; }
//           .right { text-align: right; }
//           h2 { font-size: 19px; margin: 4px 0; }
//           p { margin: 4px 0; }
//           hr { border: 0; border-top: 1px dashed #555; margin: 10px 0; }
//           table { width: 100%; border-collapse: collapse; }
//           td { padding: 6px 2px; vertical-align: top; }
//           .total { font-size: 17px; font-weight: bold; }
//           .small { font-size: 10px; }
//           .bold { font-weight: bold; }
//         </style>
//       </head>
//       <body>
//         <div class="center">
//           ${
//             logoUrl
//               ? `<img src="${escapeHtml(logoUrl)}" style="max-width:110px;max-height:65px;object-fit:contain;margin-bottom:5px"/>`
//               : ""
//           }
//           <h2>${escapeHtml(business.businessName || "Restaurant POS")}</h2>
//           ${address ? `<p>${escapeHtml(address)}</p>` : ""}
//           ${business.phone ? `<p>Tel: ${escapeHtml(business.phone)}</p>` : ""}
//           ${business.gstin ? `<p class="bold">GSTIN: ${escapeHtml(business.gstin)}</p>` : ""}
//         </div>

//         <hr/>

//         <p><b>Order:</b> ${escapeHtml(invoice.orderNumber)}</p>
//         <p><b>Type:</b> ${escapeHtml(invoice.orderType)}</p>
//         <p><b>Channel:</b> ${escapeHtml(formatOrderChannel(invoice.orderChannel))}</p>
//         ${
//           invoice.table
//             ? `<p><b>Table:</b> ${escapeHtml(invoice.table.tableName)}</p>`
//             : ""
//         }
//         <p class="small">${escapeHtml(new Date(invoice.createdAt).toLocaleString("en-IN"))}</p>

//         <hr/>

//         <table>${itemRows}</table>

//         <hr/>

//         <table>
//           <tr><td>Sub-total</td><td class="right">${escapeHtml(formatCurrency(invoice.subtotal))}</td></tr>
//           ${
//             invoice.gstEnabled
//               ? `<tr><td>GST</td><td class="right">${escapeHtml(formatCurrency(invoice.taxAmount))}</td></tr>`
//               : ""
//           }
//           ${
//             invoice.discountAmount > 0
//               ? `<tr><td>Discount</td><td class="right">-${escapeHtml(formatCurrency(invoice.discountAmount))}</td></tr>`
//               : ""
//           }
//           <tr class="total"><td>TOTAL</td><td class="right">${escapeHtml(formatCurrency(invoice.totalAmount))}</td></tr>
//         </table>

//         <hr/>

//         <table>
//           <tr><td>Cash</td><td class="right">${escapeHtml(formatCurrency(invoice.cashAmount))}</td></tr>
//           <tr><td>Online</td><td class="right">${escapeHtml(formatCurrency(invoice.onlineAmount))}</td></tr>
//           <tr><td>Total Paid</td><td class="right">${escapeHtml(formatCurrency(invoice.paidAmount))}</td></tr>
//           <tr class="bold"><td>Balance Due</td><td class="right">${escapeHtml(formatCurrency(invoice.balanceDue))}</td></tr>
//         </table>

//         <p class="right bold">${escapeHtml(invoice.paymentStatus)}</p>

//         ${
//           invoice.specialInstructions
//             ? `<hr/><p><b>Notes:</b> ${escapeHtml(invoice.specialInstructions)}</p>`
//             : ""
//         }

//         <hr/>
//         <p class="center">Thank you for your purchase!</p>
//       </body>
//       </html>
//     `;
//   };

//   // ------------------------------------------------
//   // PRINT RECEIPT — Bluetooth thermal printer (ESC/POS)
//   // ------------------------------------------------

//   const printViaSystemDialog = async (invoice: Invoice) => {
//     try {
//       await Print.printAsync({ html: buildReceiptHtml(invoice) });
//     } catch (error) {
//       console.error("System print failed:", error);
//       Alert.alert("Print error", "Unable to open the system print dialog.");
//     }
//   };

//   const printReceipt = async (invoice: Invoice): Promise<boolean> => {
//     try {
//       await printInvoice(invoice, businessProfile || {}, logoUrl);
//       return true;
//     } catch (error: any) {
//       console.error("Bluetooth print failed:", error);

//       Alert.alert(
//         "Print failed",
//         error?.message || "Could not print the receipt.",
//         [
//           { text: "Cancel", style: "cancel" },
//           { text: "Printer settings", onPress: () => setBtOpen(true) },
//           {
//             text: "System print",
//             onPress: () => void printViaSystemDialog(invoice),
//           },
//         ],
//       );

//       return false;
//     }
//   };

//   const handlePrint = async () => {
//     if (!invoiceData) return;
//     await printReceipt(invoiceData);
//   };

//   // ------------------------------------------------
//   // SAVE AND PRINT
//   // ------------------------------------------------

//   const handleSaveAndPrint = async (skipEmptyConfirm = false) => {
//     if (isProcessing) return;

//     const invoice = buildInvoice("print", skipEmptyConfirm);
//     if (!invoice) return;

//     setShowEmptyPayConfirm(false);
//     setPendingAction(null);
//     setIsProcessing(true);

//     try {
//       await saveOrder(invoice);

//       // Save first. A printer failure must not lose the saved order.
//       resetAfterSave();

//       const printed = await printReceipt(invoice);

//       setNotice(
//         printed
//           ? `Order ${invoice.orderNumber} saved and printed.`
//           : `Order ${invoice.orderNumber} saved. Printing was not completed.`,
//       );
//     } catch (error) {
//       showSaveError(error);
//     } finally {
//       setIsProcessing(false);
//     }
//   };

//   // ------------------------------------------------
//   // EMPTY PAYMENT CONFIRMATION
//   // ------------------------------------------------

//   const handleConfirmUnpaid = () => {
//     const action = pendingAction;

//     setShowEmptyPayConfirm(false);
//     setPendingAction(null);

//     if (action === "print") {
//       handleSaveAndPrint(true);
//       return;
//     }

//     if (action === "done") {
//       handleDone(true);
//       return;
//     }

//     handleGenerateBill(true);
//   };

//   // ------------------------------------------------
//   // PDF EXPORT
//   // ------------------------------------------------

//   const handleDownloadPDF = async () => {
//     if (!invoiceData) return;

//     try {
//       const result = await Print.printToFileAsync({
//         html: buildReceiptHtml(invoiceData),
//       });

//       const canShare = await Sharing.isAvailableAsync();

//       if (canShare) {
//         await Sharing.shareAsync(result.uri, {
//           mimeType: "application/pdf",
//           dialogTitle: `Invoice ${invoiceData.orderNumber}`,
//           UTI: "com.adobe.pdf",
//         });
//       } else {
//         await Share.share({
//           message: `Invoice PDF: ${result.uri}`,
//         });
//       }
//     } catch (error) {
//       console.error("PDF generation failed:", error);
//       Alert.alert("PDF error", "Failed to generate or share the invoice PDF.");
//     }
//   };

//   // ------------------------------------------------
//   // TEST PRINT (Bluetooth)
//   // ------------------------------------------------

//   const handleTestPrint = async () => {
//     if (testing) return;
//     setTesting(true);

//     try {
//       await printSampleReceipt();
//     } catch (error: any) {
//       Alert.alert("Print failed", error?.message || "Could not print.", [
//         { text: "OK", style: "cancel" },
//         { text: "Printer settings", onPress: () => setBtOpen(true) },
//       ]);
//     } finally {
//       setTesting(false);
//     }
//   };

//   // ------------------------------------------------
//   // REUSABLE SMALL COMPONENTS
//   // ------------------------------------------------

//   const SectionTitle = ({
//     title,
//     subtitle,
//   }: {
//     title: string;
//     subtitle?: string;
//   }) => (
//     <View style={styles.sectionHeading}>
//       <Text style={styles.sectionTitle}>{title}</Text>
//       {subtitle ? <Text style={styles.sectionSubtitle}>{subtitle}</Text> : null}
//     </View>
//   );

//   const ActionButton = ({
//     label,
//     onPress,
//     variant = "primary",
//     disabled = false,
//   }: {
//     label: string;
//     onPress: () => void;
//     variant?: "primary" | "secondary" | "green" | "danger";
//     disabled?: boolean;
//   }) => (
//     <TouchableOpacity
//       onPress={onPress}
//       disabled={disabled}
//       style={[
//         styles.actionButton,
//         variant === "primary" && styles.primaryButton,
//         variant === "secondary" && styles.secondaryButton,
//         variant === "green" && styles.greenButton,
//         variant === "danger" && styles.dangerButton,
//         disabled && styles.disabledButton,
//       ]}
//       activeOpacity={0.8}
//     >
//       <Text
//         style={[
//           styles.actionButtonText,
//           variant === "secondary" && styles.secondaryButtonText,
//           variant === "danger" && styles.dangerButtonText,
//         ]}
//       >
//         {label}
//       </Text>
//     </TouchableOpacity>
//   );

//   const printerDotColor =
//     printerStatus === "connected"
//       ? COLORS.herb
//       : printerStatus === "connecting"
//         ? COLORS.amber
//         : COLORS.chili;

//   const printerStatusText = !printerName
//     ? "No printer selected"
//     : printerStatus === "connected"
//       ? "Connected"
//       : printerStatus === "connecting"
//         ? "Connecting…"
//         : "Disconnected · reconnecting automatically";

//   // ------------------------------------------------
//   // CART CONTENT
//   // ------------------------------------------------

//   const renderCartContent = () => (
//     <>
//       {cart.length === 0 ? (
//         <View style={styles.emptyCart}>
//           <Text style={styles.emptyCartIcon}>🛒</Text>
//           <Text style={styles.emptyCartTitle}>Cart is empty</Text>
//           <Text style={styles.mutedText}>Add menu items to continue.</Text>
//         </View>
//       ) : (
//         cart.map((item) => {
//           const line = calculateLine(item.menuItem, item.quantity);

//           return (
//             <View key={String(item.menuItem.id)} style={styles.cartLine}>
//               <View style={styles.cartLineTop}>
//                 <View style={{ flex: 1 }}>
//                   <Text style={styles.cartItemName}>{item.menuItem.name}</Text>
//                   <Text style={styles.mutedText}>
//                     {formatCurrency(item.menuItem.price)} each
//                   </Text>
//                   {gstEnabled && line.taxRate > 0 ? (
//                     <Text style={styles.mutedText}>
//                       GST {line.taxRate}% + {formatCurrency(line.taxAmount)}
//                     </Text>
//                   ) : null}
//                 </View>

//                 <TouchableOpacity
//                   onPress={() => removeFromCart(item.menuItem.id)}
//                   style={styles.removeButton}
//                 >
//                   <Text style={styles.removeButtonText}>Remove</Text>
//                 </TouchableOpacity>
//               </View>

//               <View style={styles.cartLineBottom}>
//                 <View style={styles.quantityControls}>
//                   <TouchableOpacity
//                     style={styles.quantityButton}
//                     onPress={() => updateQuantity(item.menuItem.id, -1)}
//                   >
//                     <Text style={styles.quantityButtonText}>−</Text>
//                   </TouchableOpacity>

//                   <Text style={styles.quantityText}>{item.quantity}</Text>

//                   <TouchableOpacity
//                     style={styles.quantityButton}
//                     onPress={() => updateQuantity(item.menuItem.id, 1)}
//                   >
//                     <Text style={styles.quantityButtonText}>+</Text>
//                   </TouchableOpacity>
//                 </View>

//                 <Text style={styles.cartLineTotal}>
//                   {formatCurrency(line.total)}
//                 </Text>
//               </View>
//             </View>
//           );
//         })
//       )}

//       <View style={styles.notesContainer}>
//         <Text style={styles.fieldLabel}>Order Notes</Text>
//         <TextInput
//           value={specialInstructions}
//           onChangeText={setSpecialInstructions}
//           style={[styles.input, styles.notesInput]}
//           multiline
//           maxLength={500}
//           placeholder="e.g. Less spicy, extra sauce, no onion..."
//           placeholderTextColor={COLORS.stoneLight}
//         />
//         <Text style={styles.characterCount}>
//           {specialInstructions.length}/500
//         </Text>
//       </View>

//       <View style={styles.divider} />

//       <View style={styles.rowBetween}>
//         <Text style={styles.mutedText}>
//           {totalItems} item{totalItems !== 1 ? "s" : ""}
//         </Text>
//       </View>

//       {/* DISCOUNT */}

//       <View style={styles.paymentPanel}>
//         <Text style={styles.panelTitle}>Discount</Text>

//         <View style={styles.twoColumns}>
//           <View style={styles.flexOne}>
//             <Text style={styles.fieldLabel}>Discount (%)</Text>
//             <TextInput
//               style={styles.input}
//               keyboardType="decimal-pad"
//               value={discountPercent}
//               onChangeText={(value) => {
//                 const cleaned = cleanNumberInput(value);
//                 setDiscountPercent(Number(cleaned) > 100 ? "100" : cleaned);
//               }}
//               placeholder="0"
//               placeholderTextColor={COLORS.stoneLight}
//             />
//           </View>

//           <View style={styles.flexOne}>
//             <Text style={styles.fieldLabel}>Fixed Discount (₹)</Text>
//             <TextInput
//               style={styles.input}
//               keyboardType="decimal-pad"
//               value={
//                 Number(discountPercent) > 0
//                   ? String(totals.discountAmount)
//                   : discountAmountInput
//               }
//               onChangeText={(value) => {
//                 setDiscountPercent("");
//                 setDiscountAmountInput(cleanNumberInput(value));
//               }}
//               placeholder="0.00"
//               placeholderTextColor={COLORS.stoneLight}
//             />
//           </View>
//         </View>
//       </View>

//       {/* TOTALS */}

//       <View style={styles.totalRows}>
//         <View style={styles.rowBetween}>
//           <Text style={styles.summaryLabel}>Sub-total</Text>
//           <Text style={styles.summaryValue}>
//             {formatCurrency(totals.subtotal)}
//           </Text>
//         </View>

//         {gstEnabled && totals.taxAmount > 0 ? (
//           <View style={[styles.rowBetween, styles.rowGap]}>
//             <Text style={styles.summaryLabel}>GST</Text>
//             <Text style={styles.summaryValue}>
//               {formatCurrency(totals.taxAmount)}
//             </Text>
//           </View>
//         ) : null}

//         {totals.discountAmount > 0 ? (
//           <View style={[styles.rowBetween, styles.rowGap]}>
//             <Text style={styles.discountText}>
//               Discount
//               {totals.discountPercent > 0
//                 ? ` (${totals.discountPercent}%)`
//                 : ""}
//             </Text>
//             <Text style={styles.discountText}>
//               -{formatCurrency(totals.discountAmount)}
//             </Text>
//           </View>
//         ) : null}

//         <View style={[styles.rowBetween, { marginTop: 12 }]}>
//           <Text style={styles.grandTotalLabel}>Total</Text>
//           <Text style={styles.grandTotalValue}>
//             {formatCurrency(totals.totalAmount)}
//           </Text>
//         </View>
//       </View>

//       {/* PAYMENT */}

//       <View style={styles.paymentPanel}>
//         <Text style={styles.panelTitle}>Payment</Text>

//         <View style={styles.paymentModes}>
//           {(
//             [
//               ["CASH", "Full Cash"],
//               ["ONLINE", "Full Online"],
//               ["SPLIT", "Split"],
//             ] as [PayMode, string][]
//           ).map(([mode, label]) => (
//             <TouchableOpacity
//               key={mode}
//               style={[
//                 styles.paymentModeButton,
//                 payMode === mode && styles.paymentModeActive,
//               ]}
//               onPress={() => handlePayMode(mode)}
//             >
//               <Text
//                 style={[
//                   styles.paymentModeText,
//                   payMode === mode && styles.paymentModeTextActive,
//                 ]}
//               >
//                 {label}
//               </Text>
//             </TouchableOpacity>
//           ))}
//         </View>

//         {payMode === "SPLIT" ? (
//           <View style={styles.twoColumns}>
//             <View style={styles.flexOne}>
//               <Text style={styles.fieldLabel}>Cash Amount (₹)</Text>
//               <TextInput
//                 style={styles.input}
//                 keyboardType="decimal-pad"
//                 value={cashAmount}
//                 onChangeText={(value) => setCashAmount(cleanNumberInput(value))}
//                 placeholder="0.00"
//                 placeholderTextColor={COLORS.stoneLight}
//               />
//             </View>

//             <View style={styles.flexOne}>
//               <Text style={styles.fieldLabel}>Online Amount (₹)</Text>
//               <TextInput
//                 style={styles.input}
//                 keyboardType="decimal-pad"
//                 value={
//                   onlineTouched
//                     ? onlineAmount
//                     : String(currentPayment.online || "")
//                 }
//                 onChangeText={(value) => {
//                   setOnlineTouched(true);
//                   setOnlineAmount(cleanNumberInput(value));
//                 }}
//                 placeholder="0.00"
//                 placeholderTextColor={COLORS.stoneLight}
//               />
//             </View>
//           </View>
//         ) : (
//           <View style={styles.rowBetween}>
//             <Text style={styles.summaryLabel}>
//               {payMode === "CASH" ? "Cash" : "Online"}
//             </Text>
//             <Text style={styles.summaryValue}>
//               {formatCurrency(totals.totalAmount)}
//             </Text>
//           </View>
//         )}

//         {payMode === "SPLIT" && !onlineTouched ? (
//           <Text style={styles.hintText}>
//             Online fills the remaining balance automatically.
//           </Text>
//         ) : null}

//         <View style={styles.divider} />

//         <View style={styles.rowBetween}>
//           <Text style={styles.summaryLabel}>Paid</Text>
//           <Text style={styles.summaryValue}>{formatCurrency(paymentPaid)}</Text>
//         </View>

//         <View style={[styles.rowBetween, styles.rowGap]}>
//           <Text style={styles.summaryLabel}>Balance Due</Text>
//           <Text style={styles.summaryValue}>{formatCurrency(balanceDue)}</Text>
//         </View>

//         {paymentOverpaid ? (
//           <Text style={styles.errorText}>
//             Cash + online cannot be greater than the final bill.
//           </Text>
//         ) : null}
//       </View>

//       {/* ORDER ACTIONS */}

//       <View style={[styles.twoColumns, { marginTop: 16 }]}>
//         <View style={styles.flexOne}>
//           <ActionButton
//             label={isProcessing ? "Saving..." : "✓ Done"}
//             onPress={() => handleDone()}
//             disabled={cart.length === 0 || isProcessing || paymentOverpaid}
//           />
//         </View>

//         <View style={styles.flexOne}>
//           <ActionButton
//             label={isProcessing ? "Saving..." : "🖨 Save & Print"}
//             variant="green"
//             onPress={() => handleSaveAndPrint()}
//             disabled={cart.length === 0 || isProcessing || paymentOverpaid}
//           />
//         </View>
//       </View>

//       <View style={{ marginTop: 10 }}>
//         <ActionButton
//           label="🧾 Preview Bill"
//           variant="secondary"
//           onPress={() => handleGenerateBill()}
//           disabled={cart.length === 0 || isProcessing || paymentOverpaid}
//         />
//       </View>
//     </>
//   );

//   // ------------------------------------------------
//   // INVOICE MODAL
//   // ------------------------------------------------

//   const renderInvoice = () => {
//     if (!invoiceData) return null;

//     const invoice = invoiceData;
//     const business = businessProfile || {};

//     return (
//       <Modal
//         visible={showInvoice}
//         animationType="slide"
//         presentationStyle="pageSheet"
//         statusBarTranslucent
//         navigationBarTranslucent
//         onRequestClose={() => setShowInvoice(false)}
//       >
//         <View style={styles.modalScreen}>
//           <View style={[styles.modalHeader, { paddingTop: 15 + modalTopPad }]}>
//             <Text style={styles.modalTitle}>Invoice Preview</Text>
//             <TouchableOpacity
//               onPress={() => setShowInvoice(false)}
//               hitSlop={10}
//             >
//               <Text style={styles.closeText}>Close</Text>
//             </TouchableOpacity>
//           </View>

//           <ScrollView contentContainerStyle={styles.invoiceScroll}>
//             <View style={styles.receipt}>
//               <View style={styles.receiptCenter}>
//                 {logoUrl ? (
//                   <Image
//                     source={{ uri: logoUrl }}
//                     style={styles.receiptLogo}
//                     resizeMode="contain"
//                   />
//                 ) : null}

//                 <Text style={styles.receiptBusinessName}>
//                   {business.businessName || "Restaurant POS"}
//                 </Text>

//                 {business.addressLine1 ? (
//                   <Text style={styles.receiptMuted}>
//                     {business.addressLine1}
//                   </Text>
//                 ) : null}

//                 {[business.city, business.state, business.pinCode].filter(
//                   Boolean,
//                 ).length > 0 ? (
//                   <Text style={styles.receiptMuted}>
//                     {[business.city, business.state, business.pinCode]
//                       .filter(Boolean)
//                       .join(", ")}
//                   </Text>
//                 ) : null}

//                 {business.phone ? (
//                   <Text style={styles.receiptMuted}>Tel: {business.phone}</Text>
//                 ) : null}

//                 {business.gstin ? (
//                   <Text style={styles.receiptBold}>
//                     GSTIN: {business.gstin}
//                   </Text>
//                 ) : null}
//               </View>

//               <View style={styles.receiptDivider} />

//               <ReceiptRow label="Order" value={invoice.orderNumber} />
//               <ReceiptRow
//                 label="Type"
//                 value={formatOrderType(invoice.orderType)}
//               />
//               <ReceiptRow
//                 label="Channel"
//                 value={formatOrderChannel(invoice.orderChannel)}
//               />

//               {invoice.table ? (
//                 <ReceiptRow label="Table" value={invoice.table.tableName} />
//               ) : null}

//               <ReceiptRow
//                 label="Date"
//                 value={new Date(invoice.createdAt).toLocaleString("en-IN")}
//               />

//               <View style={styles.receiptDivider} />

//               {invoice.items.map((item) => (
//                 <View key={String(item.id)} style={styles.receiptItem}>
//                   <ReceiptRow
//                     label={`${item.name} × ${item.quantity}`}
//                     value={formatCurrency(item.subtotal)}
//                   />

//                   {invoice.gstEnabled && item.taxRate > 0 ? (
//                     <ReceiptRow
//                       label={`GST ${item.taxRate}%`}
//                       value={formatCurrency(item.taxAmount)}
//                       muted
//                     />
//                   ) : null}

//                   <ReceiptRow
//                     label="Item Total"
//                     value={formatCurrency(item.lineTotal)}
//                     bold
//                   />
//                 </View>
//               ))}

//               <View style={styles.receiptDivider} />

//               <ReceiptRow
//                 label="Sub-total"
//                 value={formatCurrency(invoice.subtotal)}
//               />

//               {invoice.gstEnabled && invoice.taxAmount > 0 ? (
//                 <ReceiptRow
//                   label="GST"
//                   value={formatCurrency(invoice.taxAmount)}
//                 />
//               ) : null}

//               {invoice.discountAmount > 0 ? (
//                 <ReceiptRow
//                   label="Discount"
//                   value={`-${formatCurrency(invoice.discountAmount)}`}
//                 />
//               ) : null}

//               <View style={styles.receiptTotal}>
//                 <Text style={styles.receiptTotalLabel}>TOTAL</Text>
//                 <Text style={styles.receiptTotalValue}>
//                   {formatCurrency(invoice.totalAmount)}
//                 </Text>
//               </View>

//               <View style={styles.receiptDivider} />

//               <ReceiptRow
//                 label="Cash"
//                 value={formatCurrency(invoice.cashAmount)}
//               />
//               <ReceiptRow
//                 label="Online"
//                 value={formatCurrency(invoice.onlineAmount)}
//               />
//               <ReceiptRow
//                 label="Total Paid"
//                 value={formatCurrency(invoice.paidAmount)}
//               />
//               <ReceiptRow
//                 label="Balance Due"
//                 value={formatCurrency(invoice.balanceDue)}
//                 bold
//               />

//               <Text style={styles.receiptStatus}>{invoice.paymentStatus}</Text>

//               {invoice.specialInstructions ? (
//                 <>
//                   <View style={styles.receiptDivider} />
//                   <Text style={styles.receiptNote}>
//                     Notes: {invoice.specialInstructions}
//                   </Text>
//                 </>
//               ) : null}

//               <Text style={styles.receiptThankYou}>
//                 Thank you for your purchase!
//               </Text>
//             </View>
//           </ScrollView>

//           <View style={styles.invoiceActions}>
//             <View style={styles.flexOne}>
//               <ActionButton
//                 label="Back"
//                 variant="secondary"
//                 onPress={() => setShowInvoice(false)}
//               />
//             </View>
//             <View style={styles.flexOne}>
//               <ActionButton
//                 label="🖨 Print"
//                 variant="green"
//                 onPress={handlePrint}
//               />
//             </View>
//             <View style={styles.flexOne}>
//               <ActionButton
//                 label="PDF"
//                 variant="secondary"
//                 onPress={handleDownloadPDF}
//               />
//             </View>
//           </View>

//           <View
//             style={{
//               paddingHorizontal: 16,
//               paddingTop: 10,
//               paddingBottom: modalBottomPad + 6,
//             }}
//           >
//             <ActionButton
//               label={isProcessing ? "Saving Order..." : "✓ Done & Save Order"}
//               onPress={handleInvoiceDone}
//               disabled={isProcessing}
//             />
//             <Text style={styles.modalHint}>
//               This order will be saved directly to Order History.
//             </Text>
//           </View>
//         </View>
//       </Modal>
//     );
//   };

//   // ------------------------------------------------
//   // MAIN SCREEN
//   // ------------------------------------------------

//   return (
//     <KeyboardAvoidingView
//       style={styles.screen}
//       behavior={Platform.OS === "ios" ? "padding" : undefined}
//     >
//       <View style={styles.screen}>
//         <ScrollView
//           style={styles.mainScroll}
//           contentContainerStyle={styles.mainContent}
//           keyboardShouldPersistTaps="handled"
//           showsVerticalScrollIndicator={false}
//         >
//           {notice ? (
//             <View style={styles.notice}>
//               <Text style={styles.noticeText}>{notice}</Text>
//             </View>
//           ) : null}

//           {/* HEADER */}
//           {/*
//           <View style={styles.header}>
//             <View style={{ flex: 1 }}>
//               <View style={styles.titleLine}>
//                 <Text style={styles.pageTitle}>Direct POS</Text>
//                 <Text style={styles.directBadge}>DIRECT</Text>
//               </View>

//               <Text style={styles.pageSubtitle}>
//                 Fast billing without the kitchen queue
//               </Text>

//               {gstEnabled ? (
//                 <Text style={styles.gstNote}>
//                   GST Enabled • GST added on top • Default GST{" "}
//                   {businessDefaultTaxRate}%
//                 </Text>
//               ) : null}
//             </View>

//             <TouchableOpacity
//               style={styles.cartToggle}
//               onPress={() => setShowCart(true)}
//             >
//               <Text style={styles.cartToggleText}>🛒 Cart ({cart.length})</Text>
//             </TouchableOpacity>
//           </View>

//           <View style={[styles.panel, { marginTop: 22 }]}>
//             <SectionTitle
//               title="Receipt Settings"
//               subtitle="Bluetooth thermal printer"
//             />

//             <TouchableOpacity
//               style={styles.printerRow}
//               activeOpacity={0.8}
//               onPress={() => setBtOpen(true)}
//             >
//               <View
//                 style={[
//                   styles.printerDot,
//                   { backgroundColor: printerDotColor },
//                 ]}
//               />
//               <View style={{ flex: 1 }}>
//                 <Text style={styles.printerName} numberOfLines={1}>
//                   {printerName || "No printer saved"}
//                 </Text>
//                 <Text
//                   style={[styles.printerStatus, { color: printerDotColor }]}
//                 >
//                   {printerStatusText}
//                 </Text>
//               </View>
//               <Text style={styles.manageText}>
//                 {printerName ? "Change" : "Connect"}
//               </Text>
//             </TouchableOpacity>

//             <Text style={[styles.fieldLabel, { marginTop: 16 }]}>
//               Paper Size
//             </Text>

//             <View style={styles.twoColumns}>
//               <TouchableOpacity
//                 style={[
//                   styles.paperButton,
//                   paperMm === 58 && styles.paperButtonActive,
//                 ]}
//                 onPress={() => handlePaperChange(58)}
//               >
//                 <Text style={styles.paperButtonText}>58mm</Text>
//               </TouchableOpacity>

//               <TouchableOpacity
//                 style={[
//                   styles.paperButton,
//                   paperMm === 80 && styles.paperButtonActive,
//                 ]}
//                 onPress={() => handlePaperChange(80)}
//               >
//                 <Text style={styles.paperButtonText}>80mm</Text>
//               </TouchableOpacity>
//             </View>

//             <View style={styles.switchRow}>
//               <View style={{ flex: 1 }}>
//                 <Text style={styles.typeTitle}>Auto-cut</Text>
//                 <Text style={styles.typeSubtitle}>
//                   Cut paper after each receipt (if supported)
//                 </Text>
//               </View>
//               <Switch
//                 value={autoCut}
//                 onValueChange={handleAutoCutChange}
//                 trackColor={{
//                   false: COLORS.line,
//                   true: COLORS.chili,
//                 }}
//                 thumbColor={COLORS.white}
//               />
//             </View>

//             <ActionButton
//               label={testing ? "Printing..." : "🖨 Test Print"}
//               variant="secondary"
//               onPress={handleTestPrint}
//               disabled={testing}
//             />
//           </View> */}

//           {/* ORDER TYPE */}

//           <View style={styles.panel}>
//             <SectionTitle
//               title="Order Type"
//               subtitle="Select how this customer is ordering"
//             />

//             <View style={styles.twoColumns}>
//               <TouchableOpacity
//                 style={[
//                   styles.typeCard,
//                   orderType === "TAKEAWAY" && styles.typeCardHerb,
//                 ]}
//                 onPress={() => handleOrderTypeChange("TAKEAWAY")}
//               >
//                 <Text style={styles.typeIcon}>🥡</Text>
//                 <Text style={styles.typeTitle}>Takeaway</Text>
//                 <Text style={styles.typeSubtitle}>
//                   Customer takes the order
//                 </Text>
//               </TouchableOpacity>

//               <TouchableOpacity
//                 style={[
//                   styles.typeCard,
//                   orderType === "DINE_IN" && styles.typeCardChili,
//                   orderChannel !== "POS" && styles.disabledCard,
//                 ]}
//                 disabled={orderChannel !== "POS"}
//                 onPress={() => handleOrderTypeChange("DINE_IN")}
//               >
//                 <Text style={styles.typeIcon}>🍽️</Text>
//                 <Text style={styles.typeTitle}>Dine In</Text>
//                 <Text style={styles.typeSubtitle}>
//                   Customer eats at restaurant
//                 </Text>
//               </TouchableOpacity>
//             </View>
//           </View>

//           {/* ORDER CHANNEL */}

//           <View style={styles.panel}>
//             <SectionTitle
//               title="Order Channel"
//               subtitle="Record where this order came from"
//             />

//             <View style={styles.threeColumns}>
//               {[
//                 {
//                   value: "POS",
//                   label: "Direct POS",
//                   detail: "Walk-in / counter",
//                 },
//                 {
//                   value: "SWIGGY",
//                   label: "Swiggy",
//                   detail: "Marketplace order",
//                 },
//                 {
//                   value: "ZOMATO",
//                   label: "Zomato",
//                   detail: "Marketplace order",
//                 },
//               ].map((channel) => (
//                 <TouchableOpacity
//                   key={channel.value}
//                   style={[
//                     styles.channelCard,
//                     orderChannel === channel.value && styles.typeCardChili,
//                   ]}
//                   onPress={() => handleOrderChannelChange(channel.value)}
//                 >
//                   <Text style={styles.channelTitle}>{channel.label}</Text>
//                   <Text style={styles.typeSubtitle}>{channel.detail}</Text>
//                 </TouchableOpacity>
//               ))}
//             </View>
//           </View>

//           {/* TABLE SELECTION */}

//           {orderType === "DINE_IN" ? (
//             <View style={styles.panel}>
//               <View style={styles.rowBetween}>
//                 <SectionTitle
//                   title="Select Table"
//                   subtitle="Choose an available table"
//                 />

//                 {selectedTable ? (
//                   <TouchableOpacity onPress={() => setSelectedTable(null)}>
//                     <Text style={styles.clearText}>Clear</Text>
//                   </TouchableOpacity>
//                 ) : null}
//               </View>

//               {loadingTables ? (
//                 <ActivityIndicator color={COLORS.chili} />
//               ) : tables.filter((table) => table.active !== false).length ===
//                 0 ? (
//                 <Text style={styles.emptyMessage}>
//                   No restaurant tables found.
//                 </Text>
//               ) : (
//                 <View style={styles.tableGrid}>
//                   {tables
//                     .filter((table) => table.active !== false)
//                     .map((table) => {
//                       const selected =
//                         String(selectedTable?.id) === String(table.id);

//                       const occupied = table.status === "OCCUPIED";
//                       const unavailable = table.status === "OUT_OF_SERVICE";

//                       return (
//                         <TouchableOpacity
//                           key={String(table.id)}
//                           disabled={occupied || unavailable}
//                           onPress={() => handleTableSelect(table)}
//                           style={[
//                             styles.tableCard,
//                             selected && styles.selectedTableCard,
//                             occupied && styles.occupiedTableCard,
//                             unavailable && styles.unavailableTableCard,
//                           ]}
//                         >
//                           <Text style={styles.tableName}>
//                             {table.tableName || `Table ${table.id}`}
//                           </Text>
//                           <Text style={styles.typeSubtitle}>
//                             Capacity: {table.capacity || "-"}
//                           </Text>
//                           <Text style={styles.tableStatus}>
//                             {selected
//                               ? "Selected"
//                               : occupied
//                                 ? "Occupied"
//                                 : unavailable
//                                   ? "Out of Service"
//                                   : "Available"}
//                           </Text>
//                         </TouchableOpacity>
//                       );
//                     })}
//                 </View>
//               )}

//               {!selectedTable ? (
//                 <Text style={styles.errorText}>Please select a table.</Text>
//               ) : (
//                 <View style={styles.selectedTableBanner}>
//                   <Text style={styles.selectedTableLabel}>SELECTED TABLE</Text>
//                   <Text style={styles.selectedTableName}>
//                     🍽️ {selectedTable.tableName}
//                   </Text>
//                   <Text style={styles.selectedTableLabel}>
//                     Capacity: {selectedTable.capacity}
//                   </Text>
//                 </View>
//               )}
//             </View>
//           ) : null}

//           {/* CATEGORY FILTER */}

//           <View style={styles.categoryHeading}>
//             <Text style={styles.sectionTitle}>Menu Categories</Text>
//             {loadingCategories ? (
//               <ActivityIndicator size="small" color={COLORS.chili} />
//             ) : null}
//           </View>

//           <ScrollView
//             horizontal
//             showsHorizontalScrollIndicator={false}
//             style={styles.categoryScroll}
//             contentContainerStyle={styles.categoryContent}
//           >
//             <TouchableOpacity
//               onPress={() => setSelectedCategory("all")}
//               style={[
//                 styles.categoryPill,
//                 selectedCategory === "all" && styles.categoryPillActive,
//               ]}
//             >
//               <Text
//                 style={[
//                   styles.categoryPillText,
//                   selectedCategory === "all" && styles.categoryPillTextActive,
//                 ]}
//               >
//                 All Items
//               </Text>
//             </TouchableOpacity>

//             {categories.map((category) => {
//               const active = String(selectedCategory) === String(category.id);

//               return (
//                 <TouchableOpacity
//                   key={String(category.id)}
//                   onPress={() => setSelectedCategory(category.id)}
//                   style={[
//                     styles.categoryPill,
//                     active && styles.categoryPillActive,
//                   ]}
//                 >
//                   <Text
//                     style={[
//                       styles.categoryPillText,
//                       active && styles.categoryPillTextActive,
//                     ]}
//                   >
//                     {category.name}
//                   </Text>
//                 </TouchableOpacity>
//               );
//             })}
//           </ScrollView>

//           {/* MENU ITEMS */}

//           {loadingMenu ? (
//             <View style={styles.loadingBox}>
//               <ActivityIndicator size="large" color={COLORS.chili} />
//               <Text style={styles.mutedText}>Loading menu...</Text>
//             </View>
//           ) : filteredItems.length === 0 ? (
//             <View style={styles.loadingBox}>
//               <Text style={styles.emptyMessage}>No menu items available.</Text>
//             </View>
//           ) : (
//             <View style={styles.menuGrid}>
//               {filteredItems.map((item) => (
//                 <TouchableOpacity
//                   key={String(item.id)}
//                   style={styles.menuCard}
//                   onPress={() => addToCart(item)}
//                   activeOpacity={0.8}
//                 >
//                   {item.imageUrl ? (
//                     <Image
//                       source={{ uri: item.imageUrl }}
//                       style={styles.menuImage}
//                       resizeMode="cover"
//                     />
//                   ) : (
//                     <View style={styles.noImage}>
//                       <Text style={styles.noImageIcon}>🍽️</Text>
//                     </View>
//                   )}

//                   <View style={styles.menuCardContent}>
//                     <Text style={styles.menuItemName} numberOfLines={2}>
//                       {item.name}
//                     </Text>

//                     <View style={styles.rowBetween}>
//                       <Text style={styles.menuPrice}>
//                         {formatCurrency(item.price)}
//                       </Text>
//                       <Text style={styles.addIcon}>＋</Text>
//                     </View>

//                     {gstEnabled ? (
//                       <Text style={styles.menuTax}>
//                         GST {getItemTaxRate(item)}% extra
//                       </Text>
//                     ) : null}
//                   </View>
//                 </TouchableOpacity>
//               ))}
//             </View>
//           )}

//           {/* PRINTER AND RECEIPT SETTINGS */}

//           <Text style={styles.footer}>SwiftOrder · Direct Billing</Text>
//         </ScrollView>

//         {/* CART MODAL */}

//         <Modal
//           visible={showCart}
//           animationType="slide"
//           presentationStyle="pageSheet"
//           statusBarTranslucent
//           navigationBarTranslucent
//           onRequestClose={() => setShowCart(false)}
//         >
//           <View style={styles.modalScreen}>
//             <View
//               style={[styles.modalHeader, { paddingTop: 15 + modalTopPad }]}
//             >
//               <View>
//                 <Text style={styles.modalTitle}>Direct Bill</Text>
//                 <Text style={styles.mutedText}>
//                   {formatOrderType(orderType)} ·{" "}
//                   {formatOrderChannel(orderChannel)}
//                 </Text>
//               </View>

//               <TouchableOpacity onPress={() => setShowCart(false)} hitSlop={10}>
//                 <Text style={styles.closeText}>Close</Text>
//               </TouchableOpacity>
//             </View>

//             <ScrollView
//               style={{ flex: 1 }}
//               contentContainerStyle={[
//                 styles.cartModalContent,
//                 { paddingBottom: 40 + modalBottomPad },
//               ]}
//               keyboardShouldPersistTaps="handled"
//             >
//               {renderCartContent()}
//             </ScrollView>
//           </View>
//         </Modal>

//         {/* EMPTY PAYMENT CONFIRMATION */}

//         <Modal
//           visible={showEmptyPayConfirm}
//           transparent
//           animationType="fade"
//           statusBarTranslucent
//           onRequestClose={() => {
//             setShowEmptyPayConfirm(false);
//             setPendingAction(null);
//           }}
//         >
//           <View style={styles.confirmOverlay}>
//             <View style={styles.confirmCard}>
//               <Text style={styles.confirmIcon}>⚠️</Text>
//               <Text style={styles.confirmTitle}>Payment is empty</Text>

//               <Text style={styles.confirmText}>
//                 No cash or online amount has been entered. Are you sure this
//                 bill of{" "}
//                 <Text style={{ fontWeight: "900" }}>
//                   {formatCurrency(totals.totalAmount)}
//                 </Text>{" "}
//                 was not paid? It will be saved as UNPAID.
//               </Text>

//               <View style={styles.twoColumns}>
//                 <View style={styles.flexOne}>
//                   <ActionButton
//                     label="Enter payment"
//                     variant="secondary"
//                     onPress={() => {
//                       setShowEmptyPayConfirm(false);
//                       setPendingAction(null);
//                     }}
//                   />
//                 </View>

//                 <View style={styles.flexOne}>
//                   <ActionButton
//                     label="Yes, unpaid"
//                     onPress={handleConfirmUnpaid}
//                   />
//                 </View>
//               </View>
//             </View>
//           </View>
//         </Modal>

//         {renderInvoice()}

//         {/* BLUETOOTH PRINTER */}
//         <BluetoothPrinterModal
//           visible={btOpen}
//           onClose={() => setBtOpen(false)}
//         />
//       </View>
//     </KeyboardAvoidingView>
//   );
// }

// // --------------------------------------------------
// // RECEIPT ROW
// // --------------------------------------------------

// function ReceiptRow({
//   label,
//   value,
//   bold = false,
//   muted = false,
// }: {
//   label: string;
//   value: string;
//   bold?: boolean;
//   muted?: boolean;
// }) {
//   return (
//     <View style={styles.receiptRow}>
//       <Text
//         style={[
//           styles.receiptRowText,
//           bold && styles.receiptBold,
//           muted && styles.receiptMuted,
//         ]}
//       >
//         {label}
//       </Text>
//       <Text
//         style={[
//           styles.receiptRowText,
//           styles.receiptRight,
//           bold && styles.receiptBold,
//           muted && styles.receiptMuted,
//         ]}
//       >
//         {value}
//       </Text>
//     </View>
//   );
// }

// // --------------------------------------------------
// // STYLES
// // --------------------------------------------------

// const styles = StyleSheet.create({
//   screen: {
//     flex: 1,
//     backgroundColor: COLORS.background,
//   },
//   mainScroll: {
//     flex: 1,
//   },
//   mainContent: {
//     padding: 15,
//     paddingBottom: 40,
//   },
//   notice: {
//     backgroundColor: COLORS.paleGreen,
//     borderColor: "#bfe0cd",
//     borderWidth: 1,
//     padding: 11,
//     borderRadius: 8,
//     marginBottom: 14,
//   },
//   noticeText: {
//     color: COLORS.herbDark,
//     fontSize: 12,
//     fontWeight: "700",
//   },
//   header: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     marginBottom: 19,
//     gap: 8,
//   },
//   titleLine: {
//     flexDirection: "row",
//     alignItems: "center",
//     flexWrap: "wrap",
//     gap: 8,
//   },
//   pageTitle: {
//     color: COLORS.ink,
//     fontSize: 29,
//     fontWeight: "900",
//   },
//   directBadge: {
//     backgroundColor: COLORS.mustard,
//     color: "#633806",
//     fontSize: 10,
//     fontWeight: "900",
//     paddingHorizontal: 10,
//     paddingVertical: 5,
//     overflow: "hidden",
//     borderRadius: 20,
//   },
//   pageSubtitle: {
//     color: COLORS.stone,
//     fontSize: 12,
//     marginTop: 4,
//   },
//   gstNote: {
//     color: COLORS.herbDark,
//     fontSize: 10,
//     fontWeight: "800",
//     marginTop: 7,
//   },
//   cartToggle: {
//     backgroundColor: COLORS.chili,
//     paddingHorizontal: 14,
//     paddingVertical: 12,
//     borderRadius: 10,
//   },
//   cartToggleText: {
//     color: COLORS.white,
//     fontWeight: "800",
//     fontSize: 13,
//   },
//   panel: {
//     backgroundColor: COLORS.white,
//     borderColor: COLORS.line,
//     borderWidth: 1,
//     borderRadius: 14,
//     padding: 16,
//     marginBottom: 15,
//   },
//   sectionHeading: {
//     flex: 1,
//     marginBottom: 12,
//   },
//   sectionTitle: {
//     color: COLORS.ink,
//     fontSize: 16,
//     fontWeight: "900",
//   },
//   sectionSubtitle: {
//     color: COLORS.stoneLight,
//     fontSize: 11,
//     marginTop: 4,
//   },
//   twoColumns: {
//     flexDirection: "row",
//     gap: 10,
//   },
//   threeColumns: {
//     flexDirection: "row",
//     gap: 8,
//   },
//   flexOne: {
//     flex: 1,
//   },
//   typeCard: {
//     flex: 1,
//     borderWidth: 1.5,
//     borderColor: COLORS.line,
//     borderRadius: 12,
//     padding: 12,
//     backgroundColor: COLORS.paper,
//   },
//   typeCardHerb: {
//     borderColor: COLORS.herb,
//     backgroundColor: COLORS.paleGreen,
//   },
//   typeCardChili: {
//     borderColor: COLORS.chili,
//     backgroundColor: COLORS.paleRed,
//   },
//   disabledCard: {
//     opacity: 0.4,
//   },
//   typeIcon: {
//     fontSize: 24,
//     marginBottom: 7,
//   },
//   typeTitle: {
//     color: COLORS.ink,
//     fontSize: 13,
//     fontWeight: "800",
//   },
//   typeSubtitle: {
//     color: COLORS.stone,
//     fontSize: 10,
//     marginTop: 4,
//     lineHeight: 15,
//   },
//   channelCard: {
//     flex: 1,
//     minHeight: 73,
//     justifyContent: "center",
//     borderWidth: 1.5,
//     borderColor: COLORS.line,
//     borderRadius: 11,
//     padding: 9,
//     backgroundColor: COLORS.paper,
//   },
//   channelTitle: {
//     color: COLORS.ink,
//     fontSize: 12,
//     fontWeight: "900",
//   },
//   tableGrid: {
//     flexDirection: "row",
//     flexWrap: "wrap",
//     gap: 9,
//   },
//   tableCard: {
//     width: "48%",
//     borderRadius: 12,
//     borderWidth: 1.5,
//     borderColor: COLORS.line,
//     padding: 12,
//     backgroundColor: COLORS.paper,
//   },
//   selectedTableCard: {
//     borderColor: COLORS.chili,
//     backgroundColor: COLORS.paleRed,
//   },
//   occupiedTableCard: {
//     borderColor: "#f0ccc4",
//     backgroundColor: "#fdf4f1",
//     opacity: 0.65,
//   },
//   unavailableTableCard: {
//     backgroundColor: COLORS.background,
//     opacity: 0.6,
//   },
//   tableName: {
//     color: COLORS.ink,
//     fontWeight: "900",
//     fontSize: 13,
//   },
//   tableStatus: {
//     color: COLORS.stone,
//     fontSize: 10,
//     fontWeight: "800",
//     marginTop: 9,
//   },
//   selectedTableBanner: {
//     backgroundColor: COLORS.paleRed,
//     borderColor: COLORS.chili,
//     borderWidth: 1,
//     borderRadius: 12,
//     padding: 13,
//     marginTop: 13,
//   },
//   selectedTableLabel: {
//     color: COLORS.chiliDark,
//     fontSize: 10,
//     fontWeight: "800",
//   },
//   selectedTableName: {
//     color: COLORS.chiliDark,
//     fontSize: 18,
//     fontWeight: "900",
//     marginVertical: 4,
//   },
//   clearText: {
//     color: COLORS.chili,
//     fontSize: 12,
//     fontWeight: "800",
//   },
//   emptyMessage: {
//     color: COLORS.stoneLight,
//     fontSize: 12,
//     textAlign: "center",
//     padding: 16,
//   },
//   categoryHeading: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     alignItems: "center",
//     marginBottom: 10,
//   },
//   categoryScroll: {
//     flexGrow: 0,
//     marginBottom: 15,
//   },
//   categoryContent: {
//     gap: 8,
//     paddingRight: 10,
//   },
//   categoryPill: {
//     backgroundColor: COLORS.white,
//     borderColor: COLORS.line,
//     borderWidth: 1,
//     borderRadius: 30,
//     paddingHorizontal: 16,
//     paddingVertical: 10,
//   },
//   categoryPillActive: {
//     backgroundColor: COLORS.ink,
//     borderColor: COLORS.ink,
//   },
//   categoryPillText: {
//     color: COLORS.stone,
//     fontSize: 12,
//     fontWeight: "700",
//   },
//   categoryPillTextActive: {
//     color: COLORS.white,
//   },
//   menuGrid: {
//     flexDirection: "row",
//     flexWrap: "wrap",
//     justifyContent: "space-between",
//     gap: 10,
//   },
//   menuCard: {
//     width: "48.3%",
//     backgroundColor: COLORS.white,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     borderRadius: 13,
//     overflow: "hidden",
//     marginBottom: 3,
//   },
//   menuImage: {
//     width: "100%",
//     height: 105,
//     backgroundColor: COLORS.background,
//   },
//   noImage: {
//     width: "100%",
//     height: 105,
//     backgroundColor: COLORS.background,
//     alignItems: "center",
//     justifyContent: "center",
//   },
//   noImageIcon: {
//     fontSize: 32,
//     opacity: 0.6,
//   },
//   menuCardContent: {
//     padding: 11,
//   },
//   menuItemName: {
//     color: COLORS.ink,
//     fontSize: 13,
//     fontWeight: "800",
//     minHeight: 36,
//   },
//   menuPrice: {
//     color: COLORS.herbDark,
//     fontWeight: "900",
//     fontSize: 13,
//   },
//   addIcon: {
//     color: COLORS.white,
//     backgroundColor: COLORS.chili,
//     borderRadius: 20,
//     overflow: "hidden",
//     paddingHorizontal: 8,
//     paddingVertical: 2,
//     fontSize: 17,
//     fontWeight: "900",
//   },
//   menuTax: {
//     color: COLORS.stoneLight,
//     fontSize: 9,
//     marginTop: 5,
//   },
//   loadingBox: {
//     padding: 35,
//     alignItems: "center",
//     gap: 10,
//   },
//   emptyCart: {
//     alignItems: "center",
//     paddingVertical: 25,
//   },
//   emptyCartIcon: {
//     fontSize: 35,
//     opacity: 0.5,
//   },
//   emptyCartTitle: {
//     color: COLORS.ink,
//     fontSize: 15,
//     fontWeight: "900",
//     marginTop: 7,
//   },
//   mutedText: {
//     color: COLORS.stoneLight,
//     fontSize: 11,
//     marginTop: 4,
//   },
//   cartLine: {
//     backgroundColor: COLORS.white,
//     borderColor: COLORS.line,
//     borderWidth: 1,
//     borderRadius: 12,
//     padding: 12,
//     marginBottom: 10,
//   },
//   cartLineTop: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     gap: 8,
//   },
//   cartItemName: {
//     color: COLORS.ink,
//     fontSize: 14,
//     fontWeight: "800",
//   },
//   removeButton: {
//     backgroundColor: COLORS.paleRed,
//     borderRadius: 7,
//     paddingHorizontal: 10,
//     paddingVertical: 7,
//     alignSelf: "flex-start",
//   },
//   removeButtonText: {
//     color: COLORS.chiliDark,
//     fontSize: 11,
//     fontWeight: "800",
//   },
//   cartLineBottom: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     marginTop: 12,
//   },
//   quantityControls: {
//     flexDirection: "row",
//     alignItems: "center",
//     gap: 12,
//   },
//   quantityButton: {
//     width: 36,
//     height: 36,
//     backgroundColor: COLORS.paper,
//     borderColor: COLORS.line,
//     borderWidth: 1,
//     borderRadius: 8,
//     alignItems: "center",
//     justifyContent: "center",
//   },
//   quantityButtonText: {
//     color: COLORS.ink,
//     fontSize: 20,
//     fontWeight: "800",
//   },
//   quantityText: {
//     color: COLORS.ink,
//     fontWeight: "900",
//     fontSize: 15,
//     minWidth: 18,
//     textAlign: "center",
//   },
//   cartLineTotal: {
//     color: COLORS.herbDark,
//     fontSize: 15,
//     fontWeight: "900",
//   },
//   notesContainer: {
//     marginTop: 13,
//   },
//   fieldLabel: {
//     color: COLORS.stone,
//     fontSize: 12,
//     fontWeight: "800",
//     marginBottom: 6,
//   },
//   input: {
//     backgroundColor: COLORS.paper,
//     borderColor: COLORS.line,
//     borderWidth: 1,
//     borderRadius: 10,
//     color: COLORS.ink,
//     fontSize: 14,
//     paddingHorizontal: 12,
//     paddingVertical: 10,
//     minHeight: 46,
//   },
//   notesInput: {
//     minHeight: 80,
//     textAlignVertical: "top",
//   },
//   characterCount: {
//     color: COLORS.stoneLight,
//     textAlign: "right",
//     fontSize: 10,
//     marginTop: 4,
//   },
//   divider: {
//     borderTopWidth: 1,
//     borderColor: COLORS.line,
//     borderStyle: "dashed",
//     marginVertical: 13,
//   },
//   rowBetween: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     alignItems: "center",
//     gap: 8,
//   },
//   rowGap: {
//     marginTop: 8,
//   },
//   totalRows: {
//     marginTop: 18,
//     paddingHorizontal: 4,
//   },
//   paymentPanel: {
//     backgroundColor: COLORS.white,
//     borderColor: COLORS.line,
//     borderWidth: 1,
//     borderRadius: 12,
//     padding: 14,
//     marginTop: 14,
//   },
//   panelTitle: {
//     color: COLORS.ink,
//     fontSize: 14,
//     fontWeight: "900",
//     marginBottom: 12,
//   },
//   summaryLabel: {
//     color: COLORS.stone,
//     fontSize: 13,
//   },
//   summaryValue: {
//     color: COLORS.ink,
//     fontSize: 13,
//     fontWeight: "700",
//   },
//   discountText: {
//     color: COLORS.herbDark,
//     fontSize: 13,
//     fontWeight: "700",
//   },
//   grandTotalLabel: {
//     color: COLORS.ink,
//     fontSize: 18,
//     fontWeight: "900",
//   },
//   grandTotalValue: {
//     color: COLORS.herbDark,
//     fontSize: 22,
//     fontWeight: "900",
//   },
//   paymentModes: {
//     flexDirection: "row",
//     gap: 8,
//     marginBottom: 14,
//   },
//   paymentModeButton: {
//     flex: 1,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     backgroundColor: COLORS.paper,
//     borderRadius: 10,
//     paddingVertical: 12,
//     alignItems: "center",
//   },
//   paymentModeActive: {
//     backgroundColor: COLORS.herb,
//     borderColor: COLORS.herb,
//   },
//   paymentModeText: {
//     color: COLORS.stone,
//     fontSize: 12,
//     fontWeight: "800",
//   },
//   paymentModeTextActive: {
//     color: COLORS.white,
//   },
//   hintText: {
//     color: COLORS.stone,
//     fontSize: 11,
//     lineHeight: 16,
//     marginTop: 10,
//   },
//   errorText: {
//     color: COLORS.chiliDark,
//     fontSize: 11,
//     fontWeight: "700",
//     marginTop: 9,
//   },
//   actionButton: {
//     minHeight: 48,
//     borderRadius: 10,
//     alignItems: "center",
//     justifyContent: "center",
//     paddingHorizontal: 9,
//     paddingVertical: 10,
//   },
//   primaryButton: {
//     backgroundColor: COLORS.chili,
//   },
//   secondaryButton: {
//     backgroundColor: COLORS.white,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//   },
//   greenButton: {
//     backgroundColor: COLORS.herb,
//   },
//   dangerButton: {
//     backgroundColor: COLORS.paleRed,
//   },
//   actionButtonText: {
//     color: COLORS.white,
//     fontSize: 13,
//     fontWeight: "900",
//     textAlign: "center",
//   },
//   secondaryButtonText: {
//     color: COLORS.ink,
//   },
//   dangerButtonText: {
//     color: COLORS.chiliDark,
//   },
//   disabledButton: {
//     opacity: 0.45,
//   },
//   printerRow: {
//     flexDirection: "row",
//     alignItems: "center",
//     gap: 12,
//     backgroundColor: COLORS.paper,
//     borderColor: COLORS.line,
//     borderWidth: 1,
//     borderRadius: 12,
//     padding: 13,
//   },
//   printerDot: {
//     width: 11,
//     height: 11,
//     borderRadius: 6,
//   },
//   printerName: {
//     color: COLORS.ink,
//     fontSize: 14,
//     fontWeight: "800",
//   },
//   printerStatus: {
//     fontSize: 11,
//     fontWeight: "700",
//     marginTop: 2,
//   },
//   manageText: {
//     color: COLORS.chili,
//     fontSize: 13,
//     fontWeight: "900",
//   },
//   switchRow: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     marginVertical: 16,
//   },
//   paperButton: {
//     flex: 1,
//     borderWidth: 1.5,
//     borderColor: COLORS.line,
//     backgroundColor: COLORS.paper,
//     borderRadius: 10,
//     padding: 13,
//     alignItems: "center",
//   },
//   paperButtonActive: {
//     borderColor: COLORS.chili,
//     backgroundColor: COLORS.paleRed,
//   },
//   paperButtonText: {
//     color: COLORS.ink,
//     fontSize: 13,
//     fontWeight: "800",
//   },
//   footer: {
//     color: COLORS.stoneLight,
//     textAlign: "center",
//     fontSize: 10,
//     marginTop: 25,
//   },
//   modalScreen: {
//     flex: 1,
//     backgroundColor: COLORS.background,
//   },
//   modalHeader: {
//     backgroundColor: COLORS.white,
//     borderBottomWidth: 1,
//     borderColor: COLORS.line,
//     paddingHorizontal: 16,
//     paddingBottom: 14,
//     flexDirection: "row",
//     justifyContent: "space-between",
//     alignItems: "center",
//   },
//   modalTitle: {
//     color: COLORS.ink,
//     fontSize: 20,
//     fontWeight: "900",
//   },
//   closeText: {
//     color: COLORS.chili,
//     fontSize: 14,
//     fontWeight: "800",
//   },
//   cartModalContent: {
//     padding: 15,
//     paddingBottom: 45,
//   },
//   invoiceScroll: {
//     padding: 14,
//     paddingBottom: 25,
//   },
//   receipt: {
//     backgroundColor: COLORS.white,
//     borderRadius: 10,
//     padding: 17,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//   },
//   receiptCenter: {
//     alignItems: "center",
//     marginBottom: 13,
//   },
//   receiptLogo: {
//     width: 105,
//     height: 60,
//     marginBottom: 5,
//   },
//   receiptBusinessName: {
//     color: COLORS.ink,
//     fontSize: 19,
//     fontWeight: "900",
//     textAlign: "center",
//   },
//   receiptMuted: {
//     color: COLORS.stone,
//     fontSize: 10,
//     marginTop: 3,
//     textAlign: "center",
//   },
//   receiptBold: {
//     color: COLORS.ink,
//     fontSize: 10,
//     fontWeight: "900",
//     marginTop: 4,
//   },
//   receiptDivider: {
//     borderTopWidth: 1,
//     borderStyle: "dashed",
//     borderColor: COLORS.line,
//     marginVertical: 10,
//   },
//   receiptRow: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     alignItems: "flex-start",
//     gap: 8,
//     marginVertical: 3,
//   },
//   receiptRowText: {
//     color: COLORS.ink,
//     fontSize: 11,
//     flex: 1,
//   },
//   receiptRight: {
//     textAlign: "right",
//   },
//   receiptItem: {
//     marginBottom: 9,
//   },
//   receiptTotal: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     alignItems: "center",
//     marginTop: 12,
//   },
//   receiptTotalLabel: {
//     color: COLORS.ink,
//     fontSize: 17,
//     fontWeight: "900",
//   },
//   receiptTotalValue: {
//     color: COLORS.herbDark,
//     fontSize: 19,
//     fontWeight: "900",
//   },
//   receiptStatus: {
//     color: COLORS.stone,
//     fontSize: 10,
//     textAlign: "right",
//     marginTop: 5,
//     fontWeight: "800",
//   },
//   receiptNote: {
//     color: COLORS.ink,
//     fontSize: 11,
//   },
//   receiptThankYou: {
//     color: COLORS.stone,
//     fontSize: 12,
//     textAlign: "center",
//     marginTop: 19,
//   },
//   invoiceActions: {
//     flexDirection: "row",
//     gap: 8,
//     paddingHorizontal: 14,
//     paddingTop: 10,
//   },
//   modalHint: {
//     color: COLORS.stone,
//     fontSize: 10,
//     textAlign: "center",
//     marginTop: 8,
//   },
//   confirmOverlay: {
//     flex: 1,
//     backgroundColor: "rgba(28,26,23,0.6)",
//     justifyContent: "center",
//     padding: 20,
//   },
//   confirmCard: {
//     backgroundColor: COLORS.white,
//     borderColor: COLORS.line,
//     borderWidth: 1,
//     borderRadius: 14,
//     padding: 19,
//   },
//   confirmIcon: {
//     textAlign: "center",
//     fontSize: 30,
//     marginBottom: 9,
//   },
//   confirmTitle: {
//     color: COLORS.ink,
//     fontSize: 21,
//     fontWeight: "900",
//     textAlign: "center",
//   },
//   confirmText: {
//     color: COLORS.stone,
//     fontSize: 12,
//     lineHeight: 19,
//     textAlign: "center",
//     marginTop: 10,
//     marginBottom: 18,
//   },
// });
