import { Buffer } from "buffer";
import * as Print from "expo-print";
import * as Sharing from "expo-sharing";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Image,
  KeyboardAvoidingView,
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

import {
  addOrderItem,
  checkoutOrder,
  deleteOrderItem,
  getAvailableMenuItems,
  getBusinessLogoBlob,
  getBusinessProfile,
  getCategories,
  getMenuItemImage,
  getOrCreateTableOrder,
  getOrderItems,
  getTables,
  updateOrderItem,
  updateOrderNotes,
  updateOrderType,
  updateTableStatus,
} from "../apis/api";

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

type POSProps = {
  table?: any;
  order?: any;
  onOrderCompleted?: (order: any) => void;
  onTableSelected?: (table: any, order: any) => void;
};

type MenuItem = {
  id: string | number;
  name: string;
  price: number;
  taxRate?: number;
  imageUrl?: string;
  category?: { id: string | number; name: string };
};

type CartItem = {
  id: string | number;
  quantity: number;
  price: number;
  lineTotal: number;
  taxRate?: number;
  taxAmount?: number;
  specialInstructions?: string;
  menuItem?: { name: string; taxRate?: number };
};

type PaymentMode = "CASH" | "ONLINE" | "SPLIT";

const COLORS = {
  ink: "#1c1a17",
  paper: "#fbf9f4",
  paperDim: "#f2ede1",
  white: "#fffdf8",
  chili: "#e4572e",
  chiliDark: "#c43f1a",
  herb: "#3f6b4f",
  herbDark: "#2d4f39",
  stone: "#6b6459",
  stoneLight: "#a49c8d",
  line: "#ddd4c2",
  mustard: "#f2a93b",
};

const money = (value: any) => {
  const number = Number(value);
  return `₹${(Number.isFinite(number) ? number : 0).toFixed(2)}`;
};

const numeric = (value: any) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const roundMoney = (value: number) =>
  Math.round((value + Number.EPSILON) * 100) / 100;

const cleanNumberInput = (value: string) => {
  if (value === "" || Number(value) < 0) return "";
  return value.replace(/^0+(?=\d)/, "");
};

const formatDateTime = (value: any) => {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return `${date.toLocaleDateString("en-IN")} ${date.toLocaleTimeString("en-IN")}`;
};

const htmlEscape = (value: any) =>
  String(value ?? "").replace(/[&<>"']/g, (char) => {
    const map: Record<string, string> = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#039;",
    };
    return map[char];
  });

export default function POSView({
  table,
  order,
  onOrderCompleted,
  onTableSelected,
}: POSProps) {
  const { width: screenWidth } = useWindowDimensions();
  const isWideScreen = screenWidth >= 900;
  const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
  const [menuItemImages, setMenuItemImages] = useState<Record<string, string>>(
    {},
  );
  const [categories, setCategories] = useState<any[]>([]);
  const [selectedCategory, setSelectedCategory] = useState<string | number>(
    "all",
  );

  const [cartItems, setCartItems] = useState<CartItem[]>([]);
  const [addingItemId, setAddingItemId] = useState<string | number | null>(
    null,
  );
  const [isProcessing, setIsProcessing] = useState(false);
  const [cartDataStale, setCartDataStale] = useState(false);

  const [orderType, setOrderType] = useState(order?.orderType || "DINE_IN");
  const [specialInstructions, setSpecialInstructions] = useState(
    order?.specialInstructions || "",
  );

  const [discountPercent, setDiscountPercent] = useState(
    String(order?.discountPercent || ""),
  );
  const [discountAmountInput, setDiscountAmountInput] = useState(
    String(order?.discountAmount || ""),
  );

  const [cashAmount, setCashAmount] = useState(String(order?.cashAmount || ""));
  const [onlineAmount, setOnlineAmount] = useState(
    String(order?.onlineAmount || ""),
  );

  const [payMode, setPayMode] = useState<PaymentMode>("SPLIT");
  const [onlineTouched, setOnlineTouched] = useState(
    numeric(order?.cashAmount) + numeric(order?.onlineAmount) > 0,
  );

  const [businessProfile, setBusinessProfile] = useState<any>(null);
  const [logoUrl, setLogoUrl] = useState<string | null>(null);
  const [btOpen, setBtOpen] = useState(false);
  const [printerStatus, setPrinterStatus] =
    useState<PrinterStatus>("disconnected");
  const [printerName, setPrinterName] = useState<string | null>(null);
  const [paperMm, setPaperMm] = useState<PaperMm>(58);
  const [autoCut, setAutoCutState] = useState(true);
  const [testingPrinter, setTestingPrinter] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState("");
  const [tables, setTables] = useState<any[]>([]);
  const [tablePickerVisible, setTablePickerVisible] = useState(false);
  const [loadingTables, setLoadingTables] = useState(false);
  const [selectingTableId, setSelectingTableId] = useState<
    string | number | null
  >(null);

  const [showCartDrawer, setShowCartDrawer] = useState(false);
  const [showInvoice, setShowInvoice] = useState(false);
  const [showEmptyPayConfirm, setShowEmptyPayConfirm] = useState(false);
  const [pendingAction, setPendingAction] = useState<"receipt" | "done">(
    "receipt",
  );
  const [invoiceData, setInvoiceData] = useState<any>(null);

  const orderStatus = String(order?.status || "").toUpperCase();
  const isEditable = !order || orderStatus === "DRAFT";
  const isSentToKitchen =
    orderStatus === "PENDING" || orderStatus === "IN_PROGRESS";
  const isKitchenReady = orderStatus === "READY";

  const isGstEnabled = businessProfile?.gstEnabled === true;
  const isTaxInclusive = businessProfile?.taxInclusive === true;
  const businessDefaultTaxRate = numeric(businessProfile?.defaultTaxRate);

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

  const handleTestPrinter = async () => {
    if (testingPrinter) return;
    setTestingPrinter(true);
    try {
      await printSampleReceipt();
    } catch (error: any) {
      Alert.alert(
        "Print failed",
        error?.message || "Could not print test receipt.",
        [
          { text: "OK", style: "cancel" },
          { text: "Printer settings", onPress: () => setBtOpen(true) },
        ],
      );
    } finally {
      setTestingPrinter(false);
    }
  };

  const loadMenuItems = useCallback(async () => {
    try {
      const response = await getAvailableMenuItems();
      const data = response?.data ?? response;
      const items = Array.isArray(data) ? data : [];

      setMenuItems(items);

      const imageEntries = await Promise.all(
        items.map(async (item: MenuItem) => {
          try {
            const imageUri = await getMenuItemImage(item.id);

            return [String(item.id), imageUri] as const;
          } catch (error) {
            console.warn(
              `Could not load image for menu item ${item.id}:`,
              error,
            );

            return [String(item.id), ""] as const;
          }
        }),
      );

      setMenuItemImages(Object.fromEntries(imageEntries));
    } catch (error) {
      console.error("Failed to load menu items:", error);
      Alert.alert("Error", "Unable to load menu items.");
    }
  }, []);

  const loadCategories = useCallback(async () => {
    try {
      const response = await getCategories();
      const data = response?.data ?? response;
      setCategories(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Failed to load categories:", error);
    }
  }, []);

  const loadBusinessProfile = useCallback(async () => {
    try {
      const response = await getBusinessProfile();
      const data = response?.data ?? response;
      setBusinessProfile(data || null);
      if (data?.hasLogo) {
        try {
          const logoResponse = await getBusinessLogoBlob();
          const imageData = logoResponse?.data ?? logoResponse;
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
              logoResponse?.headers?.["content-type"] || "image/jpeg";
            setLogoUrl(
              `data:${contentType};base64,${bytes.toString("base64")}`,
            );
          } else {
            console.warn("Unsupported business logo response:", imageData);
          }
        } catch (logoError) {
          console.warn("Could not load business logo:", logoError);
        }
      } else {
        setLogoUrl(null);
      }
    } catch (error) {
      console.error("Business profile error:", error);
    }
  }, []);

  const loadTables = useCallback(async () => {
    setLoadingTables(true);
    try {
      const response = await getTables();
      const data = response?.data ?? response;
      setTables(Array.isArray(data) ? data : []);
    } catch (error) {
      console.error("Failed to load tables:", error);
      Alert.alert("Tables unavailable", "Unable to load restaurant tables.");
    } finally {
      setLoadingTables(false);
    }
  }, []);

  const handleSelectTable = async (selected: any) => {
    if (!selected?.id || selectingTableId !== null) return;
    if (String(selected.status || "").toUpperCase() === "OUT_OF_SERVICE") {
      Alert.alert("Table unavailable", "This table is out of service.");
      return;
    }
    setSelectingTableId(selected.id);
    try {
      const response = await getOrCreateTableOrder(selected.id);
      const nextOrder = response?.data ?? response;
      if (!nextOrder?.id) {
        throw new Error("The server did not return an active table order.");
      }
      setTablePickerVisible(false);
      onTableSelected?.(selected, nextOrder);
      setNotice(
        `${selected.tableName || "Table"} selected. New order is ready.`,
      );
    } catch (error: any) {
      console.error(
        "Could not open table order:",
        error?.response?.data || error,
      );
      Alert.alert(
        "Unable to open table",
        error?.response?.data?.message ||
          error?.message ||
          "Could not create or load this table's order.",
      );
    } finally {
      setSelectingTableId(null);
    }
  };

  const loadOrderItems = useCallback(async () => {
    if (!order?.id) {
      setCartItems([]);
      return;
    }

    try {
      const response = await getOrderItems(order.id);
      const data = response?.data ?? response;
      setCartItems(Array.isArray(data) ? data : []);
      setCartDataStale(false);
    } catch (error) {
      console.error("Failed to load order items:", error);
      setCartDataStale(true);
    }
  }, [order?.id]);

  useEffect(() => {
    let mounted = true;

    const load = async () => {
      setLoading(true);
      await Promise.all([
        loadMenuItems(),
        loadCategories(),
        loadBusinessProfile(),
      ]);
      if (mounted) setLoading(false);
    };

    load();

    return () => {
      mounted = false;
    };
  }, [loadMenuItems, loadCategories, loadBusinessProfile]);

  useEffect(() => {
    loadOrderItems();
  }, [loadOrderItems, order?.status]);

  useEffect(() => {
    setOrderType(order?.orderType || "DINE_IN");
    setSpecialInstructions(order?.specialInstructions || "");
    setDiscountPercent(String(order?.discountPercent || ""));
    setDiscountAmountInput(String(order?.discountAmount || ""));
    setCashAmount(String(order?.cashAmount || ""));
    setOnlineAmount(String(order?.onlineAmount || ""));
    setOnlineTouched(
      numeric(order?.cashAmount) + numeric(order?.onlineAmount) > 0,
    );
    setPayMode("SPLIT");
  }, [order?.id]);

  useEffect(() => {
    if (!notice) return;
    const timeout = setTimeout(() => setNotice(""), 4000);
    return () => clearTimeout(timeout);
  }, [notice]);

  const getTaxRate = (item: CartItem | MenuItem) => {
    const orderItemRate = numeric((item as CartItem)?.taxRate);
    if (orderItemRate > 0) return orderItemRate;

    const menuItemRate = numeric((item as CartItem)?.menuItem?.taxRate);
    if (menuItemRate > 0) return menuItemRate;

    return businessDefaultTaxRate;
  };

  const calculateItemTax = (item: CartItem) => {
    if (!isGstEnabled) return 0;

    const rate = getTaxRate(item);
    if (rate <= 0) return 0;

    if (
      item.taxAmount !== null &&
      item.taxAmount !== undefined &&
      numeric(item.taxAmount) > 0
    ) {
      return roundMoney(item.taxAmount);
    }

    const lineTotal = numeric(item.lineTotal);

    if (isTaxInclusive) {
      return roundMoney(lineTotal - lineTotal / (1 + rate / 100));
    }

    const baseAmount =
      numeric(item.price) * Math.max(0, numeric(item.quantity));

    return roundMoney((baseAmount * rate) / 100);
  };

  const calculateItemBaseAmount = (item: CartItem) => {
    const tax = calculateItemTax(item);

    if (isGstEnabled && isTaxInclusive) {
      return roundMoney(numeric(item.lineTotal) - tax);
    }

    return roundMoney(
      numeric(item.price) * Math.max(0, numeric(item.quantity)),
    );
  };

  const cartTotals = useMemo(() => {
    let subtotal = 0;
    let taxAmount = 0;
    let grossTotal = 0;

    cartItems.forEach((item) => {
      const lineTotal = numeric(item.lineTotal);
      const tax = calculateItemTax(item);

      if (isGstEnabled && isTaxInclusive) {
        subtotal += lineTotal - tax;
        taxAmount += tax;
        grossTotal += lineTotal;
      } else {
        const itemBase = roundMoney(
          numeric(item.price) * Math.max(0, numeric(item.quantity)),
        );
        subtotal += itemBase;
        taxAmount += tax;
        grossTotal += itemBase + tax;
      }
    });

    subtotal = roundMoney(subtotal);
    taxAmount = roundMoney(taxAmount);
    grossTotal = roundMoney(grossTotal);

    let percent = Math.min(100, Math.max(0, numeric(discountPercent)));
    let amount = Math.max(0, numeric(discountAmountInput));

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
  }, [
    cartItems,
    isGstEnabled,
    isTaxInclusive,
    businessDefaultTaxRate,
    discountPercent,
    discountAmountInput,
  ]);

  const getPayment = (totalAmount: number) => {
    if (payMode === "CASH") {
      return { cash: roundMoney(totalAmount), online: 0 };
    }

    if (payMode === "ONLINE") {
      return { cash: 0, online: roundMoney(totalAmount) };
    }

    const cash = roundMoney(Math.max(0, numeric(cashAmount)));

    if (!onlineTouched) {
      return {
        cash,
        online: roundMoney(Math.max(0, totalAmount - cash)),
      };
    }

    return {
      cash,
      online: roundMoney(Math.max(0, numeric(onlineAmount))),
    };
  };

  const currentPayment = getPayment(cartTotals.totalAmount);
  const paymentPaid = roundMoney(currentPayment.cash + currentPayment.online);
  const paymentOverpaid = paymentPaid > cartTotals.totalAmount;

  const paymentStatusFor = (paid: number, total: number) => {
    if (paid >= total) return "PAID";
    if (paid > 0) return "PARTIALLY_PAID";
    return "UNPAID";
  };

  const filteredItems = useMemo(() => {
    if (selectedCategory === "all") return menuItems;

    return menuItems.filter(
      (item) => String(item.category?.id) === String(selectedCategory),
    );
  }, [menuItems, selectedCategory]);

  const addToCart = async (menuItem: MenuItem) => {
    if (!order?.id) {
      Alert.alert("No active order", "Open a table or create an order first.");
      return;
    }

    if (!isEditable) {
      Alert.alert("Order locked", "This order has been sent to the kitchen.");
      return;
    }

    if (addingItemId === menuItem.id) return;

    try {
      setAddingItemId(menuItem.id);
      await addOrderItem(order.id, menuItem.id);
      await loadOrderItems();
    } catch (error) {
      console.error("Unable to add item:", error);
      Alert.alert("Error", "Unable to add item.");
    } finally {
      setAddingItemId(null);
    }
  };

  const updateQuantity = async (
    orderItemId: string | number,
    change: number,
  ) => {
    if (!isEditable) return;

    try {
      const item = cartItems.find((current) => current.id === orderItemId);
      if (!item) return;

      const newQuantity = numeric(item.quantity) + change;

      if (newQuantity <= 0) {
        await deleteOrderItem(orderItemId);
      } else {
        await updateOrderItem(orderItemId, newQuantity);
      }

      await loadOrderItems();
    } catch (error) {
      console.error("Unable to update quantity:", error);
      Alert.alert("Error", "Unable to update quantity.");
    }
  };

  const removeFromCart = async (orderItemId: string | number) => {
    if (!isEditable) return;

    try {
      await deleteOrderItem(orderItemId);
      await loadOrderItems();
    } catch (error) {
      console.error("Unable to remove item:", error);
      Alert.alert("Error", "Unable to remove item.");
    }
  };

  const handleOrderTypeChange = async (type: string) => {
    if (!isEditable) return;

    setOrderType(type);

    try {
      await updateOrderType(order.id, type);
    } catch (error) {
      console.error(error);
      Alert.alert("Error", "Unable to save order type.");
    }
  };

  const handleNotesSave = async () => {
    if (!order?.id || !isEditable) return;

    try {
      await updateOrderNotes(order.id, specialInstructions);
    } catch (error) {
      console.error(error);
      Alert.alert("Error", "Unable to save notes.");
    }
  };

  const handlePayMode = (mode: PaymentMode) => {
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

  const buildInvoiceData = () => {
    const items = cartItems.map((item) => {
      const taxRate = getTaxRate(item);
      const taxAmount = calculateItemTax(item);
      const baseAmount = calculateItemBaseAmount(item);

      return {
        id: item.id,
        name: item.menuItem?.name || "Item",
        quantity: item.quantity,
        price: numeric(item.price),
        lineTotal: baseAmount,
        baseAmount,
        taxRate,
        taxAmount,
        specialInstructions: item.specialInstructions || "",
      };
    });

    return {
      orderNumber: order?.orderNumber,
      orderType,
      specialInstructions,
      createdAt: order?.createdAt || new Date().toISOString(),
      subtotal: cartTotals.subtotal,
      taxAmount: cartTotals.taxAmount,
      grossTotal: cartTotals.grossTotal,
      discountPercent: cartTotals.discountPercent,
      discountAmount: cartTotals.discountAmount,
      totalAmount: cartTotals.totalAmount,
      gstEnabled: isGstEnabled,
      taxInclusive: isTaxInclusive,
      items,
    };
  };

  const printerStatusText = !printerName
    ? "No printer selected"
    : printerStatus === "connected"
      ? "Connected"
      : printerStatus === "connecting"
        ? "Connecting…"
        : "Disconnected";

  const handleSaveAndPrint = async (allowUnpaid = false) => {
    if (isProcessing) return;
    if (!order?.id) {
      Alert.alert("Error", "No active order.");
      return;
    }
    if (cartItems.length === 0) {
      Alert.alert("Empty cart", "Cart is empty.");
      return;
    }

    const finalTotal = roundMoney(cartTotals.totalAmount);
    const { cash, online } = currentPayment;
    const paid = roundMoney(cash + online);
    if (paid > finalTotal) {
      Alert.alert(
        "Invalid payment",
        "Cash + online cannot exceed the final bill.",
      );
      return;
    }
    if (!allowUnpaid && paid <= 0 && finalTotal > 0) {
      setPendingAction("receipt");
      setShowEmptyPayConfirm(true);
      return;
    }

    setShowEmptyPayConfirm(false);
    setIsProcessing(true);
    try {
      const invoice = buildInvoiceData();
      const savedResponse = await checkoutOrder(order.id, {
        orderType,
        orderChannel: order.orderChannel || "POS",
        specialInstructions: specialInstructions || null,
        discountPercent: roundMoney(cartTotals.discountPercent),
        discountAmount: roundMoney(cartTotals.discountAmount),
        cashAmount: cash,
        onlineAmount: online,
      });
      const savedOrder = savedResponse?.data ?? savedResponse;

      const receiptInvoice = {
        orderNumber:
          invoice.orderNumber || order.orderNumber || `ORD-${order.id}`,
        orderType: invoice.orderType,
        orderChannel: order.orderChannel || "POS",
        table: table || null,
        specialInstructions: invoice.specialInstructions || "",
        createdAt: invoice.createdAt,
        gstEnabled: invoice.gstEnabled,
        taxInclusive: isTaxInclusive,
        defaultTaxRate: businessDefaultTaxRate,
        subtotal: invoice.subtotal,
        taxAmount: invoice.taxAmount,
        grossTotal: invoice.grossTotal,
        discountPercent: invoice.discountPercent,
        discountAmount: invoice.discountAmount,
        totalAmount: invoice.totalAmount,
        cashAmount: cash,
        onlineAmount: online,
        paidAmount: paid,
        balanceDue: roundMoney(Math.max(0, finalTotal - paid)),
        paymentStatus: paymentStatusFor(paid, finalTotal),
        items: invoice.items.map((item: any) => ({
          id: item.id,
          name: item.name,
          price: item.price,
          quantity: item.quantity,
          taxRate: item.taxRate,
          taxAmount: item.taxAmount,
          subtotal: item.baseAmount,
          lineTotal: roundMoney(item.baseAmount + item.taxAmount),
        })),
      };

      let printed = false;
      try {
        await printInvoice(receiptInvoice, businessProfile || {}, logoUrl);
        printed = true;
      } catch (printError: any) {
        console.error("Bluetooth receipt print failed:", printError);
        Alert.alert(
          "Order saved",
          "The order was saved and sent to the kitchen, but receipt printing failed.",
          [
            { text: "OK" },
            { text: "Printer settings", onPress: () => setBtOpen(true) },
          ],
        );
      }

      if (table?.id) {
        try {
          await updateTableStatus(table.id, "FREE");
        } catch (tableError) {
          console.warn(
            "Order saved, but table status could not be refreshed:",
            tableError,
          );
        }
      }
      resetOrderScreen();
      setNotice(
        printed
          ? "Order saved, sent to kitchen and receipt printed."
          : "Order saved and sent to kitchen. Printing was not completed.",
      );
      onOrderCompleted?.(
        savedOrder || {
          ...order,
          orderType,
          orderChannel: order.orderChannel || "POS",
          specialInstructions,
          discountPercent: cartTotals.discountPercent,
          discountAmount: cartTotals.discountAmount,
          subtotal: cartTotals.subtotal,
          taxAmount: cartTotals.taxAmount,
          totalAmount: cartTotals.totalAmount,
          cashAmount: cash,
          onlineAmount: online,
        },
      );
    } catch (error: any) {
      console.error("POS save and print failed:", error);
      console.error("Server response:", error?.response?.data);
      Alert.alert(
        "Checkout failed",
        error?.response?.data?.message ||
          "Unable to save payment and send order to kitchen.",
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const handleCompleteOrder = () => {
    void handleSaveAndPrint();
  };

  const resetOrderScreen = () => {
    setCartItems([]);
    setSpecialInstructions("");
    setOrderType("DINE_IN");
    setDiscountPercent("");
    setDiscountAmountInput("");
    setCashAmount("");
    setOnlineAmount("");
    setOnlineTouched(false);
    setPayMode("SPLIT");
    setInvoiceData(null);
    setShowInvoice(false);
    setShowCartDrawer(false);
  };

  const handleDone = async (allowUnpaid = false) => {
    if (isProcessing) return;

    if (!order?.id) {
      Alert.alert("Error", "No active order.");
      return;
    }

    if (cartItems.length === 0) {
      Alert.alert("Empty cart", "Cart is empty.");
      return;
    }

    const finalTotal = roundMoney(cartTotals.totalAmount);
    const { cash, online } = currentPayment;
    const paid = roundMoney(cash + online);

    if (paid > finalTotal) {
      Alert.alert(
        "Invalid payment",
        "Cash + online cannot exceed the final bill.",
      );
      return;
    }

    if (!allowUnpaid && paid <= 0 && finalTotal > 0) {
      setPendingAction("done");
      setShowEmptyPayConfirm(true);
      return;
    }

    setShowEmptyPayConfirm(false);
    setIsProcessing(true);

    try {
      const savedResponse = await checkoutOrder(order.id, {
        orderType,
        orderChannel: order.orderChannel || "POS",
        specialInstructions: specialInstructions || null,
        discountPercent: roundMoney(cartTotals.discountPercent),
        discountAmount: roundMoney(cartTotals.discountAmount),
        cashAmount: cash,
        onlineAmount: online,
      });

      const savedOrder = savedResponse?.data ?? savedResponse;
      if (table?.id) {
        try {
          await updateTableStatus(table.id, "FREE");
        } catch (tableError) {
          console.warn(
            "Order saved, but table status could not be refreshed:",
            tableError,
          );
        }
      }

      onOrderCompleted?.(
        savedOrder || {
          ...order,
          orderType,
          orderChannel: order.orderChannel || "POS",
          specialInstructions,
          discountPercent: cartTotals.discountPercent,
          discountAmount: cartTotals.discountAmount,
          subtotal: cartTotals.subtotal,
          taxAmount: cartTotals.taxAmount,
          totalAmount: cartTotals.totalAmount,
          cashAmount: cash,
          onlineAmount: online,
        },
      );

      resetOrderScreen();
      setNotice("Order sent to kitchen.");
    } catch (error: any) {
      console.error("POS checkout failed:", error);
      Alert.alert(
        "Checkout failed",
        error?.response?.data?.message ||
          "Unable to save payment and send order to kitchen.",
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const buildReceiptHtml = (
    invoice: any,
    payment: { cash: number; online: number },
    paid: number,
  ) => {
    const profile = businessProfile || {};

    const itemRows = invoice.items
      .map(
        (item: any) => `
          <tr>
            <td>${htmlEscape(item.name)} × ${item.quantity}</td>
            <td style="text-align:right">${money(item.lineTotal)}</td>
          </tr>
          ${
            invoice.gstEnabled && item.taxRate > 0
              ? `<tr><td style="font-size:11px;color:#666">GST ${item.taxRate}%</td><td style="text-align:right;font-size:11px">${money(item.taxAmount)}</td></tr>`
              : ""
          }
        `,
      )
      .join("");

    return `
      <!DOCTYPE html>
      <html>
      <head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <style>
          body { font-family: Arial, sans-serif; padding: 16px; color: #222; }
          .center { text-align: center; }
          .muted { color: #666; font-size: 12px; }
          .line { border-top: 1px dashed #888; margin: 12px 0; }
          table { width: 100%; border-collapse: collapse; font-size: 13px; }
          td { padding: 5px 0; vertical-align: top; }
          .total { font-size: 18px; font-weight: bold; }
          .row { display:flex; justify-content:space-between; margin:6px 0; }
        </style>
      </head>
      <body>
        <div class="center">
          <h2>${htmlEscape(profile.businessName || "Restaurant POS")}</h2>
          <p class="muted">${htmlEscape(profile.addressLine1 || "")}</p>
          <p class="muted">${htmlEscape(
            [profile.city, profile.state, profile.pinCode]
              .filter(Boolean)
              .join(", "),
          )}</p>
          <p class="muted">${profile.phone ? `Tel: ${htmlEscape(profile.phone)}` : ""}</p>
          ${
            invoice.gstEnabled && profile.gstin
              ? `<p><b>GSTIN: ${htmlEscape(profile.gstin)}</b></p>`
              : ""
          }
        </div>
        <div class="line"></div>
        <div class="row">
          <span>Order: ${htmlEscape(invoice.orderNumber || "")}</span>
          <span>${htmlEscape(formatDateTime(invoice.createdAt))}</span>
        </div>
        <p class="muted">${invoice.orderType === "TAKEAWAY" ? "Take Away" : "Dine In"}</p>
        <div class="line"></div>
        <table>${itemRows}</table>
        <div class="line"></div>
        <div class="row"><span>Subtotal</span><span>${money(invoice.subtotal)}</span></div>
        ${
          invoice.gstEnabled
            ? `<div class="row"><span>GST</span><span>${money(invoice.taxAmount)}</span></div>`
            : ""
        }
        ${
          invoice.discountAmount > 0
            ? `<div class="row"><span>Discount</span><span>-${money(invoice.discountAmount)}</span></div>`
            : ""
        }
        <div class="row total"><span>Total</span><span>${money(invoice.totalAmount)}</span></div>
        <div class="line"></div>
        <div class="row"><span>Cash</span><span>${money(payment.cash)}</span></div>
        <div class="row"><span>Online</span><span>${money(payment.online)}</span></div>
        <div class="row"><span>Total Paid</span><span>${money(paid)}</span></div>
        <div class="row"><b>Balance Due</b><b>${money(Math.max(0, invoice.totalAmount - paid))}</b></div>
        <p class="muted" style="text-align:right">${paymentStatusFor(paid, invoice.totalAmount)}</p>
        ${
          invoice.specialInstructions
            ? `<div class="line"></div><p class="muted">Notes: ${htmlEscape(invoice.specialInstructions)}</p>`
            : ""
        }
        <div class="center"><p>Thank you for your purchase!</p></div>
      </body>
      </html>
    `;
  };

  const getInvoicePayment = () => {
    if (!invoiceData) return { cash: 0, online: 0 };
    return getPayment(roundMoney(invoiceData.totalAmount));
  };

  const handlePrint = async () => {
    if (!invoiceData) return;

    try {
      const payment = getInvoicePayment();
      const paid = roundMoney(payment.cash + payment.online);
      const html = buildReceiptHtml(invoiceData, payment, paid);
      await Print.printAsync({ html });
    } catch (error) {
      console.error("Print failed:", error);
      Alert.alert("Print error", "Unable to open the print dialog.");
    }
  };

  const handleDownloadPDF = async () => {
    if (!invoiceData) return;

    try {
      const payment = getInvoicePayment();
      const paid = roundMoney(payment.cash + payment.online);
      const html = buildReceiptHtml(invoiceData, payment, paid);
      const file = await Print.printToFileAsync({ html });

      const canShare = await Sharing.isAvailableAsync();

      if (canShare) {
        await Sharing.shareAsync(file.uri, {
          mimeType: "application/pdf",
          dialogTitle: "Share invoice PDF",
          UTI: "com.adobe.pdf",
        });
      } else {
        Alert.alert("PDF created", `PDF saved at ${file.uri}`);
      }
    } catch (error) {
      console.error("PDF generation failed:", error);
      Alert.alert("PDF error", "Unable to generate invoice PDF.");
    }
  };

  const handleInvoiceDone = async (print = false) => {
    if (!order?.id || !invoiceData) {
      setShowInvoice(false);
      return;
    }

    const finalTotal = roundMoney(invoiceData.totalAmount);
    const { cash, online } = getPayment(finalTotal);
    const paid = roundMoney(cash + online);

    if (cash < 0 || online < 0 || paid > finalTotal) {
      Alert.alert("Invalid payment", "Check cash and online payment amounts.");
      return;
    }

    setIsProcessing(true);

    try {
      const printHtml = print
        ? buildReceiptHtml(invoiceData, { cash, online }, paid)
        : null;

      const savedResponse = await checkoutOrder(order.id, {
        orderType,
        orderChannel: order.orderChannel || "POS",
        specialInstructions: specialInstructions || null,
        discountPercent: roundMoney(invoiceData.discountPercent),
        discountAmount: roundMoney(invoiceData.discountAmount),
        cashAmount: cash,
        onlineAmount: online,
      });

      const savedOrder = savedResponse?.data ?? savedResponse;
      if (table?.id) {
        try {
          await updateTableStatus(table.id, "FREE");
        } catch (tableError) {
          console.warn(
            "Order saved, but table status could not be refreshed:",
            tableError,
          );
        }
      }

      if (printHtml) {
        try {
          await Print.printAsync({ html: printHtml });
        } catch (printError) {
          console.error("Receipt print failed:", printError);
          Alert.alert(
            "Order saved",
            "The order was saved, but the print dialog could not be opened.",
          );
        }
      }

      onOrderCompleted?.(
        savedOrder || {
          ...order,
          orderType,
          orderChannel: order.orderChannel || "POS",
          specialInstructions,
          discountPercent: invoiceData.discountPercent,
          discountAmount: invoiceData.discountAmount,
          subtotal: invoiceData.subtotal,
          taxAmount: invoiceData.taxAmount,
          totalAmount: invoiceData.totalAmount,
          cashAmount: cash,
          onlineAmount: online,
        },
      );

      resetOrderScreen();
    } catch (error: any) {
      console.log("Checkout status:", error?.response?.status);
      console.log("Checkout response:", error?.response?.data);
      console.log("Checkout URL:", error?.config?.url);
      console.log("Checkout payload:", error?.config?.data);
      Alert.alert(
        "Checkout failed",
        error?.response?.data?.message ||
          "Unable to save payment and send order to kitchen.",
      );
    } finally {
      setIsProcessing(false);
    }
  };

  const renderDiscountPanel = () => {
    if (!isEditable) return null;

    return (
      <View style={styles.discountPanel}>
        <Text style={styles.sectionTitle}>Discount</Text>

        <View style={styles.twoColumns}>
          <View style={styles.flexOne}>
            <Text style={styles.smallLabel}>Discount (%)</Text>
            <TextInput
              value={discountPercent}
              onChangeText={(value) => {
                const cleaned = cleanNumberInput(value);
                setDiscountPercent(numeric(cleaned) > 100 ? "100" : cleaned);
              }}
              keyboardType="decimal-pad"
              placeholder="0"
              style={styles.input}
            />
          </View>

          <View style={styles.flexOne}>
            <Text style={styles.smallLabel}>Fixed Amount (₹)</Text>
            <TextInput
              value={
                numeric(discountPercent) > 0
                  ? String(cartTotals.discountAmount || "")
                  : discountAmountInput
              }
              onChangeText={(value) => {
                setDiscountPercent("");
                setDiscountAmountInput(cleanNumberInput(value));
              }}
              keyboardType="decimal-pad"
              placeholder="0"
              style={styles.input}
            />
          </View>
        </View>
      </View>
    );
  };

  const renderPaymentPanel = () => {
    if (!order || !isEditable) return null;

    const total = cartTotals.totalAmount;

    return (
      <View style={styles.paymentPanel}>
        <Text style={styles.sectionTitle}>Payment</Text>

        <View style={styles.paymentModes}>
          {(["CASH", "ONLINE", "SPLIT"] as PaymentMode[]).map((mode) => (
            <TouchableOpacity
              key={mode}
              onPress={() => handlePayMode(mode)}
              style={[
                styles.paymentMode,
                payMode === mode && styles.paymentModeActive,
              ]}
            >
              <Text
                style={[
                  styles.paymentModeText,
                  payMode === mode && styles.paymentModeTextActive,
                ]}
              >
                {mode === "CASH"
                  ? "Full Cash"
                  : mode === "ONLINE"
                    ? "Full Online"
                    : "Split"}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        {payMode === "SPLIT" ? (
          <View style={styles.twoColumns}>
            <View style={styles.flexOne}>
              <Text style={styles.smallLabel}>Cash Amount (₹)</Text>
              <TextInput
                value={cashAmount}
                onChangeText={(value) => setCashAmount(cleanNumberInput(value))}
                keyboardType="decimal-pad"
                placeholder="0.00"
                style={styles.input}
              />
            </View>

            <View style={styles.flexOne}>
              <Text style={styles.smallLabel}>Online Amount (₹)</Text>
              <TextInput
                value={
                  onlineTouched
                    ? onlineAmount
                    : String(currentPayment.online || "")
                }
                onChangeText={(value) => {
                  setOnlineTouched(true);
                  setOnlineAmount(cleanNumberInput(value));
                }}
                keyboardType="decimal-pad"
                placeholder="0.00"
                style={styles.input}
              />
            </View>
          </View>
        ) : (
          <View style={styles.summaryRow}>
            <Text style={styles.bodyText}>
              {payMode === "CASH" ? "Cash" : "Online"}
            </Text>
            <Text style={styles.bodyText}>{money(total)}</Text>
          </View>
        )}

        {payMode === "SPLIT" && !onlineTouched && (
          <Text style={styles.helperText}>
            Online fills the remaining balance automatically.
          </Text>
        )}

        <View style={styles.summaryRow}>
          <Text style={styles.mutedText}>Total Paid</Text>
          <Text style={styles.mutedText}>{money(paymentPaid)}</Text>
        </View>

        <View style={styles.summaryRow}>
          <Text style={styles.bodyTextBold}>Balance Due</Text>
          <Text style={styles.bodyTextBold}>
            {money(Math.max(0, total - paymentPaid))}
          </Text>
        </View>

        {paymentOverpaid && (
          <Text style={styles.errorText}>
            Cash + online cannot be greater than the final bill.
          </Text>
        )}
      </View>
    );
  };

  const renderOrderActionButton = () => {
    if (!order) return null;

    if (orderStatus === "DRAFT") {
      return (
        <TouchableOpacity
          style={[
            styles.primaryButton,
            styles.fullWidth,
            (cartItems.length === 0 || isProcessing || paymentOverpaid) &&
              styles.disabledButton,
          ]}
          disabled={cartItems.length === 0 || isProcessing || paymentOverpaid}
          onPress={() => void handleSaveAndPrint()}
        >
          <Text style={styles.primaryButtonText}>
            {isProcessing ? "Saving & Printing..." : "🖨 Save & Print"}
          </Text>
        </TouchableOpacity>
      );
    }

    if (isSentToKitchen) {
      return (
        <View style={[styles.statusAction, styles.waitingAction]}>
          <Text style={styles.waitingText}>⏳ Waiting For Kitchen</Text>
        </View>
      );
    }

    if (isKitchenReady) {
      return (
        <View style={[styles.statusAction, styles.readyAction]}>
          <Text style={styles.primaryButtonText}>🍽 Kitchen Finished</Text>
        </View>
      );
    }

    return null;
  };

  const renderCartItem = (item: CartItem) => {
    const taxRate = getTaxRate(item);
    const tax = calculateItemTax(item);
    const finalLineTotal =
      numeric(item.lineTotal) ||
      roundMoney(numeric(item.price) * numeric(item.quantity) + tax);

    return (
      <View key={String(item.id)} style={styles.cartItem}>
        <View style={styles.cartItemHeader}>
          <View style={styles.flexOne}>
            <Text style={styles.itemName}>{item.menuItem?.name || "Item"}</Text>

            {isGstEnabled && taxRate > 0 && (
              <Text style={styles.helperText}>
                GST {taxRate}% • {money(tax)}
              </Text>
            )}
          </View>

          <TouchableOpacity
            onPress={() => removeFromCart(item.id)}
            disabled={!isEditable}
          >
            <Text style={styles.removeText}>✕</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.cartItemFooter}>
          <View style={styles.quantityControls}>
            <TouchableOpacity
              style={styles.quantityButton}
              disabled={!isEditable}
              onPress={() => updateQuantity(item.id, -1)}
            >
              <Text style={styles.quantityButtonText}>−</Text>
            </TouchableOpacity>

            <Text style={styles.quantityText}>{item.quantity}</Text>

            <TouchableOpacity
              style={styles.quantityButton}
              disabled={!isEditable}
              onPress={() => updateQuantity(item.id, 1)}
            >
              <Text style={styles.quantityButtonText}>+</Text>
            </TouchableOpacity>
          </View>

          <Text style={styles.itemTotal}>{money(finalLineTotal)}</Text>
        </View>
      </View>
    );
  };

  const renderCart = (mobile = false) => (
    <View style={styles.cartContainer}>
      <Text style={styles.cartTitle}>🛒 Cart</Text>

      {cartItems.length === 0 ? (
        <View style={styles.emptyCart}>
          <Text style={styles.emptyCartIcon}>🛒</Text>
          <Text style={styles.mutedText}>Cart is empty</Text>
        </View>
      ) : (
        cartItems.map(renderCartItem)
      )}

      {order && (
        <View style={styles.notesContainer}>
          <Text style={styles.sectionTitle}>Special Instructions</Text>
          <TextInput
            value={specialInstructions}
            onChangeText={setSpecialInstructions}
            onBlur={handleNotesSave}
            editable={isEditable}
            multiline
            numberOfLines={3}
            placeholder="Extra sauce, no onion, less spicy..."
            style={[styles.input, styles.notesInput]}
          />
        </View>
      )}

      <View style={styles.divider} />

      <View style={styles.summaryRow}>
        <Text style={styles.bodyText}>Subtotal</Text>
        <Text style={styles.bodyText}>{money(cartTotals.subtotal)}</Text>
      </View>

      {isGstEnabled && (
        <View style={styles.summaryRow}>
          <Text style={styles.bodyText}>GST</Text>
          <Text style={styles.bodyText}>{money(cartTotals.taxAmount)}</Text>
        </View>
      )}

      {cartTotals.discountAmount > 0 && (
        <View style={styles.summaryRow}>
          <Text style={styles.discountText}>Discount</Text>
          <Text style={styles.discountText}>
            -{money(cartTotals.discountAmount)}
          </Text>
        </View>
      )}

      <View style={styles.totalRow}>
        <Text style={styles.totalLabel}>Total</Text>
        <Text style={styles.totalValue}>{money(cartTotals.totalAmount)}</Text>
      </View>

      {renderDiscountPanel()}
      {renderPaymentPanel()}

      {renderOrderActionButton()}

      {mobile && (
        <TouchableOpacity
          style={styles.outlineButton}
          onPress={() => setShowCartDrawer(false)}
        >
          <Text style={styles.outlineButtonText}>Continue adding items</Text>
        </TouchableOpacity>
      )}
    </View>
  );

  if (loading) {
    return (
      <View style={styles.loadingScreen}>
        <ActivityIndicator size="large" color={COLORS.chili} />
        <Text style={styles.mutedText}>Loading POS...</Text>
      </View>
    );
  }

  return (
    <View style={styles.screen}>
      <View
        style={[styles.mainLayout, !isWideScreen && styles.mobileMainLayout]}
      >
        <View style={styles.menuPanel}>
          <ScrollView
            showsVerticalScrollIndicator={false}
            keyboardShouldPersistTaps="handled"
          >
            {!!notice && (
              <View style={styles.notice}>
                <Text style={styles.noticeText}>{notice}</Text>
              </View>
            )}

            <View style={styles.header}>
              <View style={styles.flexOne}>
                <Text style={styles.pageTitle}>Point of Sale</Text>
                <Text style={styles.mutedText}>Restaurant POS</Text>
              </View>

              <View style={styles.headerActions}>
                <TouchableOpacity
                  style={styles.printerConnectButton}
                  onPress={() => setBtOpen(true)}
                >
                  <Text style={styles.printerConnectText}>
                    {printerStatus === "connected"
                      ? "🖨 Connected"
                      : "🖨 Connect Printer"}
                  </Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.cartToggle}
                  onPress={() => setShowCartDrawer(true)}
                >
                  <Text style={styles.primaryButtonText}>
                    🛒 Cart ({cartItems.length})
                  </Text>
                </TouchableOpacity>
              </View>
            </View>

            {businessProfile && (
              <View
                style={[
                  styles.statusStrip,
                  isGstEnabled && businessDefaultTaxRate > 0
                    ? styles.gstEnabled
                    : styles.gstDisabled,
                ]}
              >
                <Text style={styles.bodyText}>
                  {isGstEnabled && businessDefaultTaxRate > 0
                    ? `GST Enabled • Default GST: ${businessDefaultTaxRate}%${
                        isTaxInclusive ? " • GST included in prices" : ""
                      }`
                    : "GST Disabled"}
                </Text>
              </View>
            )}

            {cartDataStale && (
              <TouchableOpacity
                style={styles.warningBox}
                onPress={loadOrderItems}
              >
                <Text style={styles.warningText}>
                  Cart data may be out of date. Tap to retry.
                </Text>
              </TouchableOpacity>
            )}

            {isSentToKitchen && (
              <View style={styles.statusStrip}>
                <Text style={styles.bodyText}>
                  This order has been sent to the kitchen. Editing is disabled.
                </Text>
              </View>
            )}

            {isKitchenReady && (
              <View style={[styles.statusStrip, styles.gstEnabled]}>
                <Text style={styles.bodyText}>
                  Kitchen has finished this order. It is ready for billing.
                </Text>
              </View>
            )}

            <TouchableOpacity
              style={[styles.outlineButton, styles.tableSelectButton]}
              onPress={() => {
                setTablePickerVisible(true);
                void loadTables();
              }}
            >
              <Text style={styles.outlineButtonText}>
                {table
                  ? `Select Table • ${table.tableName || "Current table"}`
                  : "Select Table"}
              </Text>
            </TouchableOpacity>

            {table && (
              <View style={styles.tableBanner}>
                <Text style={styles.tableBannerTitle}>
                  🍽 {table.tableName}
                </Text>
                <Text style={styles.tableBannerText}>
                  Capacity: {table.capacity}
                </Text>
                <Text style={styles.tableBannerText}>
                  Order: {order?.orderNumber}
                </Text>
                <Text style={styles.tableBannerText}>
                  Status: {table.status}
                </Text>
              </View>
            )}
            {/* {order && isEditable && (
              <View style={styles.receiptSettingsPanel}>
                <Text style={styles.sectionTitle}>Receipt Printer</Text>
                <TouchableOpacity
                  style={styles.printerRow}
                  onPress={() => setBtOpen(true)}
                >
                  <View
                    style={[
                      styles.printerDot,
                      {
                        backgroundColor:
                          printerStatus === "connected"
                            ? COLORS.herb
                            : COLORS.chili,
                      },
                    ]}
                  />
                  <View style={styles.flexOne}>
                    <Text style={styles.printerName} numberOfLines={1}>
                      {printerName || "No printer selected"}
                    </Text>
                    <Text style={styles.printerStatus}>
                      {printerStatusText}
                    </Text>
                  </View>
                  <Text style={styles.manageText}>
                    {printerName ? "Change" : "Connect"}
                  </Text>
                </TouchableOpacity>
                <Text style={styles.smallLabel}>Paper Size</Text>
                <View style={styles.twoColumns}>
                  <TouchableOpacity
                    style={[
                      styles.paperButton,
                      paperMm === 58 && styles.paperButtonActive,
                    ]}
                    onPress={() => handlePaperChange(58)}
                  >
                    <Text style={styles.paperButtonText}>58mm</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[
                      styles.paperButton,
                      paperMm === 80 && styles.paperButtonActive,
                    ]}
                    onPress={() => handlePaperChange(80)}
                  >
                    <Text style={styles.paperButtonText}>80mm</Text>
                  </TouchableOpacity>
                </View>
                <View style={styles.switchRow}>
                  <View style={styles.flexOne}>
                    <Text style={styles.bodyTextBold}>Auto-cut</Text>
                    <Text style={styles.helperText}>
                      If supported by your printer
                    </Text>
                  </View>
                  <Switch value={autoCut} onValueChange={handleAutoCutChange} />
                </View>
                <TouchableOpacity
                  style={styles.outlineButton}
                  onPress={handleTestPrinter}
                  disabled={testingPrinter}
                >
                  <Text style={styles.outlineButtonText}>
                    {testingPrinter ? "Printing test..." : "🖨 Test Print"}
                  </Text>
                </TouchableOpacity>
              </View>
            )} */}

            {order && (
              <View style={styles.orderTypeContainer}>
                <Text style={styles.sectionTitle}>Order Type</Text>

                <View style={styles.typeButtons}>
                  {[
                    { label: "🍽 Dine In", value: "DINE_IN" },
                    { label: "🥡 Take Away", value: "TAKEAWAY" },
                  ].map((option) => (
                    <TouchableOpacity
                      key={option.value}
                      disabled={!isEditable}
                      onPress={() => handleOrderTypeChange(option.value)}
                      style={[
                        styles.typeButton,
                        orderType === option.value && styles.typeButtonActive,
                      ]}
                    >
                      <Text
                        style={[
                          styles.typeButtonText,
                          orderType === option.value &&
                            styles.typeButtonTextActive,
                        ]}
                      >
                        {option.label}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              </View>
            )}

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              style={styles.categoryScroll}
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
                    styles.categoryText,
                    selectedCategory === "all" && styles.categoryTextActive,
                  ]}
                >
                  All Items
                </Text>
              </TouchableOpacity>

              {categories.map((category) => (
                <TouchableOpacity
                  key={category.id}
                  onPress={() => setSelectedCategory(category.id)}
                  style={[
                    styles.categoryPill,
                    String(selectedCategory) === String(category.id) &&
                      styles.categoryPillActive,
                  ]}
                >
                  <Text
                    style={[
                      styles.categoryText,
                      String(selectedCategory) === String(category.id) &&
                        styles.categoryTextActive,
                    ]}
                  >
                    {category.name}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>

            {filteredItems.length === 0 ? (
              <View style={styles.emptyMenu}>
                <Text style={styles.mutedText}>No menu items found.</Text>
              </View>
            ) : (
              <FlatList
                data={filteredItems}
                keyExtractor={(item) => String(item.id)}
                numColumns={2}
                scrollEnabled={false}
                columnWrapperStyle={styles.menuRow}
                renderItem={({ item }) => {
                  const adding = addingItemId === item.id;
                  const itemTaxRate =
                    numeric(item.taxRate) > 0
                      ? numeric(item.taxRate)
                      : businessDefaultTaxRate;

                  const displayPrice = numeric(item.price);
                  const gstAmount =
                    isGstEnabled && !isTaxInclusive
                      ? roundMoney((displayPrice * itemTaxRate) / 100)
                      : 0;

                  const finalPrice =
                    isGstEnabled && !isTaxInclusive
                      ? roundMoney(displayPrice + gstAmount)
                      : displayPrice;

                  return (
                    <TouchableOpacity
                      activeOpacity={0.8}
                      onPress={() => addToCart(item)}
                      disabled={adding || !isEditable}
                      style={[
                        styles.menuCard,
                        (!isEditable || adding) && styles.menuCardDisabled,
                      ]}
                    >
                      {menuItemImages[String(item.id)] ? (
                        <Image
                          source={{
                            uri: menuItemImages[String(item.id)],
                          }}
                          style={styles.menuImage}
                          resizeMode="cover"
                        />
                      ) : (
                        <View style={styles.menuImagePlaceholder}>
                          <Text style={styles.placeholderIcon}>🍽️</Text>
                        </View>
                      )}

                      <Text style={styles.menuItemName} numberOfLines={2}>
                        {item.name}
                      </Text>

                      <Text style={styles.menuItemPrice}>
                        {money(finalPrice)}
                      </Text>

                      {isGstEnabled && itemTaxRate > 0 && (
                        <Text style={styles.helperText}>
                          GST {itemTaxRate}%
                          {!isTaxInclusive
                            ? ` • ${money(gstAmount)}`
                            : " included"}
                        </Text>
                      )}

                      {adding && (
                        <ActivityIndicator
                          size="small"
                          color={COLORS.chili}
                          style={styles.addingIndicator}
                        />
                      )}
                    </TouchableOpacity>
                  );
                }}
              />
            )}
          </ScrollView>
        </View>

        {/* Persistent cart on tablet and desktop */}
        {isWideScreen && (
          <View style={styles.desktopCart}>{renderCart(false)}</View>
        )}
      </View>

      {/* Select a table directly from POS */}
      <Modal
        visible={tablePickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setTablePickerVisible(false)}
      >
        <View style={styles.confirmOverlay}>
          <View style={styles.tablePickerCard}>
            <View style={styles.drawerHeader}>
              <Text style={styles.drawerTitle}>Select Restaurant Table</Text>
              <TouchableOpacity onPress={() => setTablePickerVisible(false)}>
                <Text style={styles.closeText}>✕</Text>
              </TouchableOpacity>
            </View>
            {loadingTables ? (
              <ActivityIndicator size="large" color={COLORS.chili} />
            ) : tables.length === 0 ? (
              <Text style={styles.mutedText}>
                No tables found. Create tables in Table Management first.
              </Text>
            ) : (
              <ScrollView
                style={styles.tablePickerList}
                keyboardShouldPersistTaps="handled"
              >
                {tables.map((item) => {
                  const status = String(
                    item.status || "AVAILABLE",
                  ).toUpperCase();
                  const unavailable = status === "OUT_OF_SERVICE";
                  return (
                    <TouchableOpacity
                      key={String(item.id)}
                      style={[
                        styles.tablePickerItem,
                        unavailable && styles.disabledButton,
                      ]}
                      disabled={unavailable || selectingTableId !== null}
                      onPress={() => void handleSelectTable(item)}
                    >
                      <View style={styles.flexOne}>
                        <Text style={styles.bodyTextBold}>
                          {item.tableName || `Table ${item.id}`}
                        </Text>
                        <Text style={styles.helperText}>
                          Capacity: {item.capacity ?? "—"} • {status}
                        </Text>
                      </View>
                      <Text style={styles.manageText}>
                        {selectingTableId === item.id
                          ? "Opening…"
                          : unavailable
                            ? "Unavailable"
                            : "Select"}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>
            )}
            <TouchableOpacity
              style={styles.outlineButton}
              onPress={() => void loadTables()}
            >
              <Text style={styles.outlineButtonText}>Refresh Tables</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* Mobile cart drawer */}
      <Modal
        visible={showCartDrawer}
        transparent
        animationType="slide"
        onRequestClose={() => setShowCartDrawer(false)}
      >
        <View style={styles.drawerOverlay}>
          <KeyboardAvoidingView
            style={styles.drawer}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            <View style={styles.drawerHeader}>
              <Text style={styles.drawerTitle}>Cart</Text>
              <TouchableOpacity onPress={() => setShowCartDrawer(false)}>
                <Text style={styles.closeText}>✕</Text>
              </TouchableOpacity>
            </View>

            <ScrollView keyboardShouldPersistTaps="handled">
              {renderCart(true)}
            </ScrollView>
          </KeyboardAvoidingView>
        </View>
      </Modal>

      <BluetoothPrinterModal
        visible={btOpen}
        onClose={() => setBtOpen(false)}
      />

      {/* Invoice preview is retained for optional PDF viewing, but checkout no longer opens it. */}
      <Modal
        visible={showInvoice && invoiceData !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setShowInvoice(false)}
      >
        <View style={styles.invoiceOverlay}>
          <View style={styles.invoiceCard}>
            <ScrollView contentContainerStyle={styles.invoiceContent}>
              <View style={styles.invoiceBusiness}>
                <Text style={styles.invoiceBusinessName}>
                  {businessProfile?.businessName || "Restaurant POS"}
                </Text>

                {!!businessProfile?.addressLine1 && (
                  <Text style={styles.invoiceMuted}>
                    {businessProfile.addressLine1}
                  </Text>
                )}

                <Text style={styles.invoiceMuted}>
                  {[
                    businessProfile?.city,
                    businessProfile?.state,
                    businessProfile?.pinCode,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </Text>

                {!!businessProfile?.phone && (
                  <Text style={styles.invoiceMuted}>
                    Tel: {businessProfile.phone}
                  </Text>
                )}

                {invoiceData?.gstEnabled && businessProfile?.gstin && (
                  <Text style={styles.invoiceBold}>
                    GSTIN: {businessProfile.gstin}
                  </Text>
                )}
              </View>

              <View style={styles.divider} />

              <View style={styles.summaryRow}>
                <Text style={styles.invoiceText}>
                  Order: {invoiceData?.orderNumber || ""}
                </Text>
                <Text style={styles.invoiceMuted}>
                  {formatDateTime(invoiceData?.createdAt)}
                </Text>
              </View>

              <Text style={styles.invoiceMuted}>
                {invoiceData?.orderType === "TAKEAWAY"
                  ? "🥡 Take Away"
                  : "🍽 Dine In"}
              </Text>

              <View style={styles.divider} />

              {invoiceData?.items?.map((item: any) => (
                <View key={String(item.id)} style={styles.invoiceItem}>
                  <View style={styles.summaryRow}>
                    <Text style={styles.invoiceText}>
                      {item.name} × {item.quantity}
                    </Text>
                    <Text style={styles.invoiceText}>
                      {money(item.lineTotal)}
                    </Text>
                  </View>

                  {invoiceData.gstEnabled && item.taxRate > 0 && (
                    <View style={styles.summaryRow}>
                      <Text style={styles.invoiceMuted}>
                        GST {item.taxRate}%
                      </Text>
                      <Text style={styles.invoiceMuted}>
                        {money(item.taxAmount)}
                      </Text>
                    </View>
                  )}
                </View>
              ))}

              <View style={styles.divider} />

              <View style={styles.summaryRow}>
                <Text style={styles.invoiceText}>Subtotal</Text>
                <Text style={styles.invoiceText}>
                  {money(invoiceData?.subtotal)}
                </Text>
              </View>

              {invoiceData?.gstEnabled && (
                <View style={styles.summaryRow}>
                  <Text style={styles.invoiceText}>GST</Text>
                  <Text style={styles.invoiceText}>
                    {money(invoiceData.taxAmount)}
                  </Text>
                </View>
              )}

              {invoiceData?.discountAmount > 0 && (
                <View style={styles.summaryRow}>
                  <Text style={styles.discountText}>Discount</Text>
                  <Text style={styles.discountText}>
                    -{money(invoiceData.discountAmount)}
                  </Text>
                </View>
              )}

              {invoiceData?.gstEnabled && invoiceData?.taxInclusive && (
                <Text style={styles.invoiceMuted}>
                  GST included in item prices
                </Text>
              )}

              <View style={styles.totalRow}>
                <Text style={styles.totalLabel}>Total</Text>
                <Text style={styles.totalValue}>
                  {money(invoiceData?.totalAmount)}
                </Text>
              </View>

              {(() => {
                const payment = getInvoicePayment();
                const paid = roundMoney(payment.cash + payment.online);
                return (
                  <>
                    <View style={styles.divider} />
                    <View style={styles.summaryRow}>
                      <Text style={styles.invoiceText}>Cash</Text>
                      <Text style={styles.invoiceText}>
                        {money(payment.cash)}
                      </Text>
                    </View>
                    <View style={styles.summaryRow}>
                      <Text style={styles.invoiceText}>Online</Text>
                      <Text style={styles.invoiceText}>
                        {money(payment.online)}
                      </Text>
                    </View>
                    <View style={styles.summaryRow}>
                      <Text style={styles.invoiceText}>Total Paid</Text>
                      <Text style={styles.invoiceText}>{money(paid)}</Text>
                    </View>
                    <View style={styles.summaryRow}>
                      <Text style={styles.invoiceBold}>Balance Due</Text>
                      <Text style={styles.invoiceBold}>
                        {money(
                          Math.max(0, numeric(invoiceData?.totalAmount) - paid),
                        )}
                      </Text>
                    </View>
                    <Text style={styles.invoiceMutedRight}>
                      {invoiceData
                        ? paymentStatusFor(
                            paid,
                            numeric(invoiceData.totalAmount),
                          )
                        : "UNPAID"}
                    </Text>
                  </>
                );
              })()}

              {!!invoiceData?.specialInstructions && (
                <>
                  <View style={styles.divider} />
                  <Text style={styles.invoiceMuted}>
                    Notes: {invoiceData.specialInstructions}
                  </Text>
                </>
              )}

              <Text style={styles.thankYou}>Thank you for your purchase!</Text>
            </ScrollView>

            <View style={styles.invoiceActions}>
              <TouchableOpacity
                style={[styles.primaryButton, styles.fullWidth]}
                onPress={() => handleInvoiceDone(true)}
                disabled={isProcessing || paymentOverpaid}
              >
                <Text style={styles.primaryButtonText}>
                  {isProcessing ? "Sending..." : "✓ Done & Print Receipt"}
                </Text>
              </TouchableOpacity>

              <View style={styles.twoColumns}>
                <TouchableOpacity
                  style={[styles.darkButton, styles.flexOne]}
                  onPress={handleDownloadPDF}
                  disabled={isProcessing}
                >
                  <Text style={styles.primaryButtonText}>Download PDF</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.herbButton, styles.flexOne]}
                  onPress={handlePrint}
                  disabled={isProcessing}
                >
                  <Text style={styles.primaryButtonText}>🖨 Print</Text>
                </TouchableOpacity>
              </View>

              <View style={styles.twoColumns}>
                <TouchableOpacity
                  style={[styles.outlineButton, styles.flexOne]}
                  onPress={() => setShowInvoice(false)}
                  disabled={isProcessing}
                >
                  <Text style={styles.outlineButtonText}>Back</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.outlineButton, styles.flexOne]}
                  onPress={() => handleInvoiceDone(false)}
                  disabled={isProcessing || paymentOverpaid}
                >
                  <Text style={styles.outlineButtonText}>
                    {isProcessing ? "Sending..." : "Done"}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
          </View>
        </View>
      </Modal>

      {/* Empty payment confirmation */}
      <Modal
        visible={showEmptyPayConfirm}
        transparent
        animationType="fade"
        onRequestClose={() => setShowEmptyPayConfirm(false)}
      >
        <View style={styles.confirmOverlay}>
          <View style={styles.confirmCard}>
            <Text style={styles.confirmIcon}>⚠️</Text>
            <Text style={styles.confirmTitle}>Payment is empty</Text>

            <Text style={styles.confirmText}>
              No cash or online amount has been entered. Are you sure this bill
              of {money(cartTotals.totalAmount)} was not paid? It will be saved
              as UNPAID.
            </Text>

            <View style={styles.twoColumns}>
              <TouchableOpacity
                style={[styles.outlineButton, styles.flexOne]}
                onPress={() => setShowEmptyPayConfirm(false)}
              >
                <Text style={styles.outlineButtonText}>Enter payment</Text>
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.primaryButton, styles.flexOne]}
                onPress={() => {
                  setShowEmptyPayConfirm(false);
                  if (pendingAction === "done") {
                    handleDone(true);
                  } else {
                    void handleSaveAndPrint(true);
                  }
                }}
              >
                <Text style={styles.primaryButtonText}>Yes, unpaid</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    minHeight: 0,
    backgroundColor: COLORS.paperDim,
  },
  mainLayout: {
    flex: 1,
    minHeight: 0,
    flexDirection: "row",
  },
  mobileMainLayout: {
    flexDirection: "column",
  },
  menuPanel: {
    flex: 1,
    minWidth: 0,
    padding: 14,
  },
  desktopCart: {
    width: 360,
    backgroundColor: COLORS.white,
    borderLeftWidth: 1,
    borderLeftColor: COLORS.line,
    padding: 14,
  },

  loadingScreen: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.paperDim,
    gap: 12,
  },
  headerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
  printerConnectButton: {
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.white,
  },
  printerConnectText: { color: COLORS.ink, fontSize: 11, fontWeight: "800" },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 16,
    gap: 8,
  },
  flexOne: { flex: 1 },
  pageTitle: { fontSize: 27, fontWeight: "900", color: COLORS.ink },
  mutedText: { color: COLORS.stone, fontSize: 12 },
  cartToggle: {
    backgroundColor: COLORS.chili,
    paddingHorizontal: 13,
    paddingVertical: 11,
    borderRadius: 9,
  },
  notice: {
    backgroundColor: "#eaf3ee",
    borderColor: "#bfe0cd",
    borderWidth: 1,
    borderRadius: 8,
    padding: 11,
    marginBottom: 12,
  },
  noticeText: { color: COLORS.herbDark, fontWeight: "700" },
  statusStrip: {
    padding: 11,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.paper,
    marginBottom: 12,
  },
  gstEnabled: { backgroundColor: "#eaf3ee", borderColor: COLORS.herb },
  gstDisabled: { backgroundColor: COLORS.paper },
  warningBox: {
    padding: 12,
    backgroundColor: "#fdf3e2",
    borderColor: COLORS.mustard,
    borderWidth: 1,
    borderRadius: 8,
    marginBottom: 12,
  },
  warningText: { color: "#854f0b", fontWeight: "700" },
  tableSelectButton: { marginBottom: 12 },
  tablePickerCard: {
    width: "100%",
    maxWidth: 460,
    maxHeight: "80%",
    backgroundColor: COLORS.white,
    borderRadius: 14,
    padding: 16,
  },
  tablePickerList: { maxHeight: 420, marginVertical: 12 },
  tablePickerItem: {
    flexDirection: "row",
    alignItems: "center",
    padding: 13,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 9,
    marginBottom: 8,
    backgroundColor: COLORS.paper,
  },
  tableBanner: {
    padding: 15,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: COLORS.chili,
    backgroundColor: "#fdece6",
    marginBottom: 16,
  },
  tableBannerTitle: {
    color: COLORS.chiliDark,
    fontSize: 20,
    fontWeight: "900",
  },
  tableBannerText: { color: COLORS.chiliDark, marginTop: 3 },
  orderTypeContainer: { marginBottom: 16 },
  sectionTitle: {
    color: COLORS.ink,
    fontSize: 13,
    fontWeight: "800",
    marginBottom: 8,
  },
  typeButtons: { flexDirection: "row", gap: 9 },
  typeButton: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.white,
  },
  typeButtonActive: {
    backgroundColor: COLORS.chili,
    borderColor: COLORS.chili,
  },
  typeButtonText: { color: COLORS.stone, fontWeight: "700", fontSize: 12 },
  typeButtonTextActive: { color: COLORS.paper },
  categoryScroll: { marginBottom: 14, maxHeight: 43 },
  categoryPill: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 22,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.line,
    marginRight: 8,
  },
  categoryPillActive: {
    backgroundColor: COLORS.ink,
    borderColor: COLORS.ink,
  },
  categoryText: { color: COLORS.stone, fontSize: 12, fontWeight: "700" },
  categoryTextActive: { color: COLORS.paper },
  menuRow: { justifyContent: "space-between", gap: 10, marginBottom: 10 },
  menuCard: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 12,
    padding: 10,
    minWidth: 0,
  },
  menuCardDisabled: { opacity: 0.5 },
  menuImage: {
    width: "100%",
    height: 105,
    borderRadius: 8,
    backgroundColor: COLORS.paperDim,
    marginBottom: 9,
  },
  menuImagePlaceholder: {
    width: "100%",
    height: 105,
    borderRadius: 8,
    backgroundColor: COLORS.paperDim,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 9,
  },
  placeholderIcon: { fontSize: 35 },
  menuItemName: { color: COLORS.ink, fontWeight: "700", fontSize: 13 },
  menuItemPrice: {
    color: COLORS.herbDark,
    fontSize: 17,
    fontWeight: "900",
    marginTop: 7,
  },
  helperText: { color: COLORS.stone, fontSize: 10, marginTop: 5 },
  addingIndicator: { marginTop: 8 },
  emptyMenu: { padding: 30, alignItems: "center" },
  cartContainer: { flex: 1 },
  cartTitle: {
    color: COLORS.ink,
    fontSize: 22,
    fontWeight: "900",
    marginBottom: 15,
  },
  emptyCart: { alignItems: "center", paddingVertical: 35 },
  emptyCartIcon: { fontSize: 38, marginBottom: 8 },
  cartItem: {
    backgroundColor: COLORS.paperDim,
    borderRadius: 9,
    padding: 11,
    marginBottom: 9,
  },
  cartItemHeader: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 8,
  },
  itemName: { color: COLORS.ink, fontWeight: "800", fontSize: 13 },
  removeText: { color: COLORS.chili, fontSize: 18, fontWeight: "900" },
  cartItemFooter: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginTop: 12,
  },
  quantityControls: { flexDirection: "row", alignItems: "center", gap: 10 },
  quantityButton: {
    width: 32,
    height: 32,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 7,
    backgroundColor: COLORS.white,
    alignItems: "center",
    justifyContent: "center",
  },
  quantityButtonText: { color: COLORS.ink, fontSize: 20, fontWeight: "800" },
  quantityText: { color: COLORS.ink, fontWeight: "800" },
  itemTotal: { color: COLORS.ink, fontWeight: "900" },
  notesContainer: { marginVertical: 12 },
  notesInput: { minHeight: 70, textAlignVertical: "top" },
  input: {
    backgroundColor: COLORS.paper,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 8,
    color: COLORS.ink,
    paddingHorizontal: 10,
    paddingVertical: 10,
    fontSize: 14,
    minWidth: 0,
  },
  divider: {
    borderTopWidth: 1,
    borderColor: COLORS.line,
    marginVertical: 12,
  },
  summaryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginBottom: 8,
    gap: 8,
  },
  bodyText: { color: COLORS.ink, fontSize: 13 },
  bodyTextBold: { color: COLORS.ink, fontSize: 14, fontWeight: "900" },
  discountText: { color: COLORS.herbDark, fontSize: 13 },
  totalRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    marginVertical: 12,
  },
  totalLabel: { color: COLORS.ink, fontSize: 19, fontWeight: "900" },
  totalValue: { color: COLORS.herbDark, fontSize: 22, fontWeight: "900" },
  discountPanel: {
    backgroundColor: COLORS.paperDim,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 9,
    padding: 11,
    marginBottom: 12,
  },
  twoColumns: { flexDirection: "row", gap: 9, marginBottom: 9 },
  smallLabel: {
    color: COLORS.stone,
    fontSize: 10,
    fontWeight: "700",
    marginBottom: 6,
  },
  receiptSettingsPanel: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 9,
    padding: 11,
    marginBottom: 12,
  },
  printerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
    paddingVertical: 8,
  },
  printerDot: { width: 10, height: 10, borderRadius: 5 },
  printerName: { color: COLORS.ink, fontWeight: "800", fontSize: 12 },
  printerStatus: { color: COLORS.stone, fontSize: 10, marginTop: 2 },
  manageText: { color: COLORS.chili, fontWeight: "800", fontSize: 11 },
  paperButton: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 7,
    padding: 9,
    alignItems: "center",
  },
  paperButtonActive: { backgroundColor: COLORS.herb, borderColor: COLORS.herb },
  paperButtonText: { color: COLORS.ink, fontWeight: "800" },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 8,
  },
  paymentPanel: {
    backgroundColor: "#f7f2e8",
    borderWidth: 1,
    borderColor: COLORS.line,
    borderRadius: 9,
    padding: 11,
    marginBottom: 12,
  },
  paymentModes: { flexDirection: "row", gap: 6, marginBottom: 12 },
  paymentMode: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.white,
    borderRadius: 8,
    paddingVertical: 9,
    alignItems: "center",
  },
  paymentModeActive: { backgroundColor: COLORS.herb, borderColor: COLORS.herb },
  paymentModeText: { color: COLORS.stone, fontSize: 10, fontWeight: "800" },
  paymentModeTextActive: { color: COLORS.paper },
  actionButtons: { flexDirection: "row", gap: 8, marginTop: 10 },
  primaryButton: {
    backgroundColor: COLORS.chili,
    paddingVertical: 13,
    paddingHorizontal: 10,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  herbButton: {
    backgroundColor: COLORS.herb,
    paddingVertical: 13,
    paddingHorizontal: 10,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  darkButton: {
    backgroundColor: COLORS.ink,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 9,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryButtonText: { color: COLORS.paper, fontWeight: "900", fontSize: 12 },
  disabledButton: { opacity: 0.45 },
  statusAction: {
    padding: 12,
    borderRadius: 8,
    alignItems: "center",
    marginTop: 10,
  },
  waitingAction: { backgroundColor: COLORS.mustard },
  waitingText: { color: "#412402", fontWeight: "800" },
  readyAction: { backgroundColor: COLORS.herb },
  outlineButton: {
    borderWidth: 1,
    borderColor: COLORS.line,
    backgroundColor: COLORS.white,
    paddingVertical: 12,
    paddingHorizontal: 10,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  outlineButtonText: { color: COLORS.ink, fontWeight: "800", fontSize: 12 },
  fullWidth: { width: "100%", marginBottom: 9 },
  errorText: { color: COLORS.chiliDark, fontSize: 11, marginTop: 8 },
  drawerOverlay: {
    flex: 1,
    backgroundColor: "rgba(28,26,23,0.55)",
    justifyContent: "flex-end",
  },
  drawer: {
    backgroundColor: COLORS.white,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    padding: 16,
    height: "90%",
  },
  drawerHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 12,
  },
  drawerTitle: { color: COLORS.ink, fontSize: 22, fontWeight: "900" },
  closeText: { color: COLORS.stone, fontSize: 23, fontWeight: "900" },
  invoiceOverlay: {
    flex: 1,
    backgroundColor: "rgba(28,26,23,0.65)",
    justifyContent: "center",
    alignItems: "center",
    padding: 12,
  },
  invoiceCard: {
    width: "100%",
    maxWidth: 520,
    maxHeight: "95%",
    backgroundColor: COLORS.white,
    borderRadius: 13,
    overflow: "hidden",
  },
  invoiceContent: { padding: 18 },
  invoiceBusiness: { alignItems: "center", marginBottom: 12 },
  invoiceBusinessName: { color: COLORS.ink, fontSize: 20, fontWeight: "900" },
  invoiceMuted: { color: COLORS.stone, fontSize: 11, marginTop: 3 },
  invoiceMutedRight: {
    color: COLORS.stone,
    fontSize: 10,
    textAlign: "right",
    marginTop: 5,
  },
  invoiceText: { color: COLORS.ink, fontSize: 12, flexShrink: 1 },
  invoiceBold: { color: COLORS.ink, fontSize: 12, fontWeight: "900" },
  invoiceItem: {
    borderBottomWidth: 1,
    borderColor: COLORS.line,
    paddingVertical: 8,
  },
  thankYou: {
    color: COLORS.stone,
    textAlign: "center",
    marginTop: 22,
    fontSize: 13,
  },
  invoiceActions: {
    padding: 12,
    borderTopWidth: 1,
    borderColor: COLORS.line,
  },
  confirmOverlay: {
    flex: 1,
    backgroundColor: "rgba(28,26,23,0.6)",
    justifyContent: "center",
    alignItems: "center",
    padding: 18,
  },
  confirmCard: {
    width: "100%",
    maxWidth: 390,
    backgroundColor: COLORS.white,
    borderRadius: 13,
    padding: 20,
  },
  confirmIcon: { fontSize: 35, textAlign: "center", marginBottom: 8 },
  confirmTitle: {
    color: COLORS.ink,
    fontSize: 23,
    fontWeight: "900",
    textAlign: "center",
  },
  confirmText: {
    color: COLORS.stone,
    textAlign: "center",
    lineHeight: 21,
    marginTop: 10,
    marginBottom: 20,
    fontSize: 13,
  },
});

// import { Buffer } from "buffer";
// import * as Print from "expo-print";
// import * as Sharing from "expo-sharing";
// import { useCallback, useEffect, useMemo, useState } from "react";
// import {
//   ActivityIndicator,
//   Alert,
//   FlatList,
//   Image,
//   KeyboardAvoidingView,
//   Modal,
//   Platform,
//   ScrollView,
//   StyleSheet,
//   Text,
//   TextInput,
//   TouchableOpacity,
//   useWindowDimensions,
//   View,
// } from "react-native";

// import {
//   addOrderItem,
//   checkoutOrder,
//   deleteOrderItem,
//   getAvailableMenuItems,
//   getBusinessLogoBlob,
//   getBusinessProfile,
//   getCategories,
//   getOrCreateTableOrder,
//   getOrderItems,
//   getTables,
//   updateOrderItem,
//   updateOrderNotes,
//   updateOrderType,
//   updateTableStatus,
// } from "../apis/api";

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

// type POSProps = {
//   table?: any;
//   order?: any;
//   onOrderCompleted?: (order: any) => void;
//   onTableSelected?: (table: any, order: any) => void;
// };

// type MenuItem = {
//   id: string | number;
//   name: string;
//   price: number;
//   taxRate?: number;
//   imageUrl?: string;
//   category?: { id: string | number; name: string };
// };

// type CartItem = {
//   id: string | number;
//   quantity: number;
//   price: number;
//   lineTotal: number;
//   taxRate?: number;
//   taxAmount?: number;
//   specialInstructions?: string;
//   menuItem?: { name: string; taxRate?: number };
// };

// type PaymentMode = "CASH" | "ONLINE" | "SPLIT";

// const COLORS = {
//   ink: "#1c1a17",
//   paper: "#fbf9f4",
//   paperDim: "#f2ede1",
//   white: "#fffdf8",
//   chili: "#e4572e",
//   chiliDark: "#c43f1a",
//   herb: "#3f6b4f",
//   herbDark: "#2d4f39",
//   stone: "#6b6459",
//   stoneLight: "#a49c8d",
//   line: "#ddd4c2",
//   mustard: "#f2a93b",
// };

// const money = (value: any) => {
//   const number = Number(value);
//   return `₹${(Number.isFinite(number) ? number : 0).toFixed(2)}`;
// };

// const numeric = (value: any) => {
//   const number = Number(value);
//   return Number.isFinite(number) ? number : 0;
// };

// const roundMoney = (value: number) =>
//   Math.round((value + Number.EPSILON) * 100) / 100;

// const cleanNumberInput = (value: string) => {
//   if (value === "" || Number(value) < 0) return "";
//   return value.replace(/^0+(?=\d)/, "");
// };

// const formatDateTime = (value: any) => {
//   if (!value) return "";
//   const date = new Date(value);
//   if (Number.isNaN(date.getTime())) return "";
//   return `${date.toLocaleDateString("en-IN")} ${date.toLocaleTimeString("en-IN")}`;
// };

// const htmlEscape = (value: any) =>
//   String(value ?? "").replace(/[&<>"']/g, (char) => {
//     const map: Record<string, string> = {
//       "&": "&amp;",
//       "<": "&lt;",
//       ">": "&gt;",
//       '"': "&quot;",
//       "'": "&#039;",
//     };
//     return map[char];
//   });

// export default function POSView({
//   table,
//   order,
//   onOrderCompleted,
//   onTableSelected,
// }: POSProps) {
//   const { width: screenWidth } = useWindowDimensions();
//   const isWideScreen = screenWidth >= 900;
//   const [menuItems, setMenuItems] = useState<MenuItem[]>([]);
//   const [categories, setCategories] = useState<any[]>([]);
//   const [selectedCategory, setSelectedCategory] = useState<string | number>(
//     "all",
//   );

//   const [cartItems, setCartItems] = useState<CartItem[]>([]);
//   const [addingItemId, setAddingItemId] = useState<string | number | null>(
//     null,
//   );
//   const [isProcessing, setIsProcessing] = useState(false);
//   const [cartDataStale, setCartDataStale] = useState(false);

//   const [orderType, setOrderType] = useState(order?.orderType || "DINE_IN");
//   const [specialInstructions, setSpecialInstructions] = useState(
//     order?.specialInstructions || "",
//   );

//   const [discountPercent, setDiscountPercent] = useState(
//     String(order?.discountPercent || ""),
//   );
//   const [discountAmountInput, setDiscountAmountInput] = useState(
//     String(order?.discountAmount || ""),
//   );

//   const [cashAmount, setCashAmount] = useState(String(order?.cashAmount || ""));
//   const [onlineAmount, setOnlineAmount] = useState(
//     String(order?.onlineAmount || ""),
//   );

//   const [payMode, setPayMode] = useState<PaymentMode>("SPLIT");
//   const [onlineTouched, setOnlineTouched] = useState(
//     numeric(order?.cashAmount) + numeric(order?.onlineAmount) > 0,
//   );

//   const [businessProfile, setBusinessProfile] = useState<any>(null);
//   const [logoUrl, setLogoUrl] = useState<string | null>(null);
//   const [btOpen, setBtOpen] = useState(false);
//   const [printerStatus, setPrinterStatus] =
//     useState<PrinterStatus>("disconnected");
//   const [printerName, setPrinterName] = useState<string | null>(null);
//   const [paperMm, setPaperMm] = useState<PaperMm>(58);
//   const [autoCut, setAutoCutState] = useState(true);
//   const [testingPrinter, setTestingPrinter] = useState(false);
//   const [loading, setLoading] = useState(true);
//   const [notice, setNotice] = useState("");
//   const [tables, setTables] = useState<any[]>([]);
//   const [tablePickerVisible, setTablePickerVisible] = useState(false);
//   const [loadingTables, setLoadingTables] = useState(false);
//   const [selectingTableId, setSelectingTableId] = useState<
//     string | number | null
//   >(null);

//   const [showCartDrawer, setShowCartDrawer] = useState(false);
//   const [showInvoice, setShowInvoice] = useState(false);
//   const [showEmptyPayConfirm, setShowEmptyPayConfirm] = useState(false);
//   const [pendingAction, setPendingAction] = useState<"receipt" | "done">(
//     "receipt",
//   );
//   const [invoiceData, setInvoiceData] = useState<any>(null);

//   const orderStatus = String(order?.status || "").toUpperCase();
//   const isEditable = !order || orderStatus === "DRAFT";
//   const isSentToKitchen =
//     orderStatus === "PENDING" || orderStatus === "IN_PROGRESS";
//   const isKitchenReady = orderStatus === "READY";

//   const isGstEnabled = businessProfile?.gstEnabled === true;
//   const isTaxInclusive = businessProfile?.taxInclusive === true;
//   const businessDefaultTaxRate = numeric(businessProfile?.defaultTaxRate);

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

//   const handleTestPrinter = async () => {
//     if (testingPrinter) return;
//     setTestingPrinter(true);
//     try {
//       await printSampleReceipt();
//     } catch (error: any) {
//       Alert.alert(
//         "Print failed",
//         error?.message || "Could not print test receipt.",
//         [
//           { text: "OK", style: "cancel" },
//           { text: "Printer settings", onPress: () => setBtOpen(true) },
//         ],
//       );
//     } finally {
//       setTestingPrinter(false);
//     }
//   };

//   const loadMenuItems = useCallback(async () => {
//     try {
//       const response = await getAvailableMenuItems();
//       const data = response?.data ?? response;
//       setMenuItems(Array.isArray(data) ? data : []);
//     } catch (error) {
//       console.error("Failed to load menu items:", error);
//       Alert.alert("Error", "Unable to load menu items.");
//     }
//   }, []);

//   const loadCategories = useCallback(async () => {
//     try {
//       const response = await getCategories();
//       const data = response?.data ?? response;
//       setCategories(Array.isArray(data) ? data : []);
//     } catch (error) {
//       console.error("Failed to load categories:", error);
//     }
//   }, []);

//   const loadBusinessProfile = useCallback(async () => {
//     try {
//       const response = await getBusinessProfile();
//       const data = response?.data ?? response;
//       setBusinessProfile(data || null);
//       if (data?.hasLogo) {
//         try {
//           const logoResponse = await getBusinessLogoBlob();
//           const imageData = logoResponse?.data ?? logoResponse;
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
//               logoResponse?.headers?.["content-type"] || "image/jpeg";
//             setLogoUrl(
//               `data:${contentType};base64,${bytes.toString("base64")}`,
//             );
//           } else {
//             console.warn("Unsupported business logo response:", imageData);
//           }
//         } catch (logoError) {
//           console.warn("Could not load business logo:", logoError);
//         }
//       } else {
//         setLogoUrl(null);
//       }
//     } catch (error) {
//       console.error("Business profile error:", error);
//     }
//   }, []);

//   const loadTables = useCallback(async () => {
//     setLoadingTables(true);
//     try {
//       const response = await getTables();
//       const data = response?.data ?? response;
//       setTables(Array.isArray(data) ? data : []);
//     } catch (error) {
//       console.error("Failed to load tables:", error);
//       Alert.alert("Tables unavailable", "Unable to load restaurant tables.");
//     } finally {
//       setLoadingTables(false);
//     }
//   }, []);

//   const handleSelectTable = async (selected: any) => {
//     if (!selected?.id || selectingTableId !== null) return;
//     if (String(selected.status || "").toUpperCase() === "OUT_OF_SERVICE") {
//       Alert.alert("Table unavailable", "This table is out of service.");
//       return;
//     }
//     setSelectingTableId(selected.id);
//     try {
//       const response = await getOrCreateTableOrder(selected.id);
//       const nextOrder = response?.data ?? response;
//       if (!nextOrder?.id) {
//         throw new Error("The server did not return an active table order.");
//       }
//       setTablePickerVisible(false);
//       onTableSelected?.(selected, nextOrder);
//       setNotice(
//         `${selected.tableName || "Table"} selected. New order is ready.`,
//       );
//     } catch (error: any) {
//       console.error(
//         "Could not open table order:",
//         error?.response?.data || error,
//       );
//       Alert.alert(
//         "Unable to open table",
//         error?.response?.data?.message ||
//           error?.message ||
//           "Could not create or load this table's order.",
//       );
//     } finally {
//       setSelectingTableId(null);
//     }
//   };

//   const loadOrderItems = useCallback(async () => {
//     if (!order?.id) {
//       setCartItems([]);
//       return;
//     }

//     try {
//       const response = await getOrderItems(order.id);
//       const data = response?.data ?? response;
//       setCartItems(Array.isArray(data) ? data : []);
//       setCartDataStale(false);
//     } catch (error) {
//       console.error("Failed to load order items:", error);
//       setCartDataStale(true);
//     }
//   }, [order?.id]);

//   useEffect(() => {
//     let mounted = true;

//     const load = async () => {
//       setLoading(true);
//       await Promise.all([
//         loadMenuItems(),
//         loadCategories(),
//         loadBusinessProfile(),
//       ]);
//       if (mounted) setLoading(false);
//     };

//     load();

//     return () => {
//       mounted = false;
//     };
//   }, [loadMenuItems, loadCategories, loadBusinessProfile]);

//   useEffect(() => {
//     loadOrderItems();
//   }, [loadOrderItems, order?.status]);

//   useEffect(() => {
//     setOrderType(order?.orderType || "DINE_IN");
//     setSpecialInstructions(order?.specialInstructions || "");
//     setDiscountPercent(String(order?.discountPercent || ""));
//     setDiscountAmountInput(String(order?.discountAmount || ""));
//     setCashAmount(String(order?.cashAmount || ""));
//     setOnlineAmount(String(order?.onlineAmount || ""));
//     setOnlineTouched(
//       numeric(order?.cashAmount) + numeric(order?.onlineAmount) > 0,
//     );
//     setPayMode("SPLIT");
//   }, [order?.id]);

//   useEffect(() => {
//     if (!notice) return;
//     const timeout = setTimeout(() => setNotice(""), 4000);
//     return () => clearTimeout(timeout);
//   }, [notice]);

//   const getTaxRate = (item: CartItem | MenuItem) => {
//     const orderItemRate = numeric((item as CartItem)?.taxRate);
//     if (orderItemRate > 0) return orderItemRate;

//     const menuItemRate = numeric((item as CartItem)?.menuItem?.taxRate);
//     if (menuItemRate > 0) return menuItemRate;

//     return businessDefaultTaxRate;
//   };

//   const calculateItemTax = (item: CartItem) => {
//     if (!isGstEnabled) return 0;

//     const rate = getTaxRate(item);
//     if (rate <= 0) return 0;

//     if (
//       item.taxAmount !== null &&
//       item.taxAmount !== undefined &&
//       numeric(item.taxAmount) > 0
//     ) {
//       return roundMoney(item.taxAmount);
//     }

//     const lineTotal = numeric(item.lineTotal);

//     if (isTaxInclusive) {
//       return roundMoney(lineTotal - lineTotal / (1 + rate / 100));
//     }

//     const baseAmount =
//       numeric(item.price) * Math.max(0, numeric(item.quantity));

//     return roundMoney((baseAmount * rate) / 100);
//   };

//   const calculateItemBaseAmount = (item: CartItem) => {
//     const tax = calculateItemTax(item);

//     if (isGstEnabled && isTaxInclusive) {
//       return roundMoney(numeric(item.lineTotal) - tax);
//     }

//     return roundMoney(
//       numeric(item.price) * Math.max(0, numeric(item.quantity)),
//     );
//   };

//   const cartTotals = useMemo(() => {
//     let subtotal = 0;
//     let taxAmount = 0;
//     let grossTotal = 0;

//     cartItems.forEach((item) => {
//       const lineTotal = numeric(item.lineTotal);
//       const tax = calculateItemTax(item);

//       if (isGstEnabled && isTaxInclusive) {
//         subtotal += lineTotal - tax;
//         taxAmount += tax;
//         grossTotal += lineTotal;
//       } else {
//         const itemBase = roundMoney(
//           numeric(item.price) * Math.max(0, numeric(item.quantity)),
//         );
//         subtotal += itemBase;
//         taxAmount += tax;
//         grossTotal += itemBase + tax;
//       }
//     });

//     subtotal = roundMoney(subtotal);
//     taxAmount = roundMoney(taxAmount);
//     grossTotal = roundMoney(grossTotal);

//     let percent = Math.min(100, Math.max(0, numeric(discountPercent)));
//     let amount = Math.max(0, numeric(discountAmountInput));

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
//   }, [
//     cartItems,
//     isGstEnabled,
//     isTaxInclusive,
//     businessDefaultTaxRate,
//     discountPercent,
//     discountAmountInput,
//   ]);

//   const getPayment = (totalAmount: number) => {
//     if (payMode === "CASH") {
//       return { cash: roundMoney(totalAmount), online: 0 };
//     }

//     if (payMode === "ONLINE") {
//       return { cash: 0, online: roundMoney(totalAmount) };
//     }

//     const cash = roundMoney(Math.max(0, numeric(cashAmount)));

//     if (!onlineTouched) {
//       return {
//         cash,
//         online: roundMoney(Math.max(0, totalAmount - cash)),
//       };
//     }

//     return {
//       cash,
//       online: roundMoney(Math.max(0, numeric(onlineAmount))),
//     };
//   };

//   const currentPayment = getPayment(cartTotals.totalAmount);
//   const paymentPaid = roundMoney(currentPayment.cash + currentPayment.online);
//   const paymentOverpaid = paymentPaid > cartTotals.totalAmount;

//   const paymentStatusFor = (paid: number, total: number) => {
//     if (paid >= total) return "PAID";
//     if (paid > 0) return "PARTIALLY_PAID";
//     return "UNPAID";
//   };

//   const filteredItems = useMemo(() => {
//     if (selectedCategory === "all") return menuItems;

//     return menuItems.filter(
//       (item) => String(item.category?.id) === String(selectedCategory),
//     );
//   }, [menuItems, selectedCategory]);

//   const addToCart = async (menuItem: MenuItem) => {
//     if (!order?.id) {
//       Alert.alert("No active order", "Open a table or create an order first.");
//       return;
//     }

//     if (!isEditable) {
//       Alert.alert("Order locked", "This order has been sent to the kitchen.");
//       return;
//     }

//     if (addingItemId === menuItem.id) return;

//     try {
//       setAddingItemId(menuItem.id);
//       await addOrderItem(order.id, menuItem.id);
//       await loadOrderItems();
//     } catch (error) {
//       console.error("Unable to add item:", error);
//       Alert.alert("Error", "Unable to add item.");
//     } finally {
//       setAddingItemId(null);
//     }
//   };

//   const updateQuantity = async (
//     orderItemId: string | number,
//     change: number,
//   ) => {
//     if (!isEditable) return;

//     try {
//       const item = cartItems.find((current) => current.id === orderItemId);
//       if (!item) return;

//       const newQuantity = numeric(item.quantity) + change;

//       if (newQuantity <= 0) {
//         await deleteOrderItem(orderItemId);
//       } else {
//         await updateOrderItem(orderItemId, newQuantity);
//       }

//       await loadOrderItems();
//     } catch (error) {
//       console.error("Unable to update quantity:", error);
//       Alert.alert("Error", "Unable to update quantity.");
//     }
//   };

//   const removeFromCart = async (orderItemId: string | number) => {
//     if (!isEditable) return;

//     try {
//       await deleteOrderItem(orderItemId);
//       await loadOrderItems();
//     } catch (error) {
//       console.error("Unable to remove item:", error);
//       Alert.alert("Error", "Unable to remove item.");
//     }
//   };

//   const handleOrderTypeChange = async (type: string) => {
//     if (!isEditable) return;

//     setOrderType(type);

//     try {
//       await updateOrderType(order.id, type);
//     } catch (error) {
//       console.error(error);
//       Alert.alert("Error", "Unable to save order type.");
//     }
//   };

//   const handleNotesSave = async () => {
//     if (!order?.id || !isEditable) return;

//     try {
//       await updateOrderNotes(order.id, specialInstructions);
//     } catch (error) {
//       console.error(error);
//       Alert.alert("Error", "Unable to save notes.");
//     }
//   };

//   const handlePayMode = (mode: PaymentMode) => {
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

//   const buildInvoiceData = () => {
//     const items = cartItems.map((item) => {
//       const taxRate = getTaxRate(item);
//       const taxAmount = calculateItemTax(item);
//       const baseAmount = calculateItemBaseAmount(item);

//       return {
//         id: item.id,
//         name: item.menuItem?.name || "Item",
//         quantity: item.quantity,
//         price: numeric(item.price),
//         lineTotal: baseAmount,
//         baseAmount,
//         taxRate,
//         taxAmount,
//         specialInstructions: item.specialInstructions || "",
//       };
//     });

//     return {
//       orderNumber: order?.orderNumber,
//       orderType,
//       specialInstructions,
//       createdAt: order?.createdAt || new Date().toISOString(),
//       subtotal: cartTotals.subtotal,
//       taxAmount: cartTotals.taxAmount,
//       grossTotal: cartTotals.grossTotal,
//       discountPercent: cartTotals.discountPercent,
//       discountAmount: cartTotals.discountAmount,
//       totalAmount: cartTotals.totalAmount,
//       gstEnabled: isGstEnabled,
//       taxInclusive: isTaxInclusive,
//       items,
//     };
//   };

//   const printerStatusText = !printerName
//     ? "No printer selected"
//     : printerStatus === "connected"
//       ? "Connected"
//       : printerStatus === "connecting"
//         ? "Connecting…"
//         : "Disconnected";

//   const handleSaveAndPrint = async (allowUnpaid = false) => {
//     if (isProcessing) return;
//     if (!order?.id) {
//       Alert.alert("Error", "No active order.");
//       return;
//     }
//     if (cartItems.length === 0) {
//       Alert.alert("Empty cart", "Cart is empty.");
//       return;
//     }

//     const finalTotal = roundMoney(cartTotals.totalAmount);
//     const { cash, online } = currentPayment;
//     const paid = roundMoney(cash + online);
//     if (paid > finalTotal) {
//       Alert.alert(
//         "Invalid payment",
//         "Cash + online cannot exceed the final bill.",
//       );
//       return;
//     }
//     if (!allowUnpaid && paid <= 0 && finalTotal > 0) {
//       setPendingAction("receipt");
//       setShowEmptyPayConfirm(true);
//       return;
//     }

//     setShowEmptyPayConfirm(false);
//     setIsProcessing(true);
//     try {
//       const invoice = buildInvoiceData();
//       const savedResponse = await checkoutOrder(order.id, {
//         orderType,
//         orderChannel: order.orderChannel || "POS",
//         specialInstructions: specialInstructions || null,
//         discountPercent: roundMoney(cartTotals.discountPercent),
//         discountAmount: roundMoney(cartTotals.discountAmount),
//         cashAmount: cash,
//         onlineAmount: online,
//       });
//       const savedOrder = savedResponse?.data ?? savedResponse;

//       const receiptInvoice = {
//         orderNumber:
//           invoice.orderNumber || order.orderNumber || `ORD-${order.id}`,
//         orderType: invoice.orderType,
//         orderChannel: order.orderChannel || "POS",
//         table: table || null,
//         specialInstructions: invoice.specialInstructions || "",
//         createdAt: invoice.createdAt,
//         gstEnabled: invoice.gstEnabled,
//         taxInclusive: isTaxInclusive,
//         defaultTaxRate: businessDefaultTaxRate,
//         subtotal: invoice.subtotal,
//         taxAmount: invoice.taxAmount,
//         grossTotal: invoice.grossTotal,
//         discountPercent: invoice.discountPercent,
//         discountAmount: invoice.discountAmount,
//         totalAmount: invoice.totalAmount,
//         cashAmount: cash,
//         onlineAmount: online,
//         paidAmount: paid,
//         balanceDue: roundMoney(Math.max(0, finalTotal - paid)),
//         paymentStatus: paymentStatusFor(paid, finalTotal),
//         items: invoice.items.map((item: any) => ({
//           id: item.id,
//           name: item.name,
//           price: item.price,
//           quantity: item.quantity,
//           taxRate: item.taxRate,
//           taxAmount: item.taxAmount,
//           subtotal: item.baseAmount,
//           lineTotal: roundMoney(item.baseAmount + item.taxAmount),
//         })),
//       };

//       let printed = false;
//       try {
//         await printInvoice(receiptInvoice, businessProfile || {}, logoUrl);
//         printed = true;
//       } catch (printError: any) {
//         console.error("Bluetooth receipt print failed:", printError);
//         Alert.alert(
//           "Order saved",
//           "The order was saved and sent to the kitchen, but receipt printing failed.",
//           [
//             { text: "OK" },
//             { text: "Printer settings", onPress: () => setBtOpen(true) },
//           ],
//         );
//       }

//       if (table?.id) {
//         try {
//           await updateTableStatus(table.id, "FREE");
//         } catch (tableError) {
//           console.warn(
//             "Order saved, but table status could not be refreshed:",
//             tableError,
//           );
//         }
//       }
//       resetOrderScreen();
//       setNotice(
//         printed
//           ? "Order saved, sent to kitchen and receipt printed."
//           : "Order saved and sent to kitchen. Printing was not completed.",
//       );
//       onOrderCompleted?.(
//         savedOrder || {
//           ...order,
//           orderType,
//           orderChannel: order.orderChannel || "POS",
//           specialInstructions,
//           discountPercent: cartTotals.discountPercent,
//           discountAmount: cartTotals.discountAmount,
//           subtotal: cartTotals.subtotal,
//           taxAmount: cartTotals.taxAmount,
//           totalAmount: cartTotals.totalAmount,
//           cashAmount: cash,
//           onlineAmount: online,
//         },
//       );
//     } catch (error: any) {
//       console.error("POS save and print failed:", error);
//       console.error("Server response:", error?.response?.data);
//       Alert.alert(
//         "Checkout failed",
//         error?.response?.data?.message ||
//           "Unable to save payment and send order to kitchen.",
//       );
//     } finally {
//       setIsProcessing(false);
//     }
//   };

//   const handleCompleteOrder = () => {
//     void handleSaveAndPrint();
//   };

//   const resetOrderScreen = () => {
//     setCartItems([]);
//     setSpecialInstructions("");
//     setOrderType("DINE_IN");
//     setDiscountPercent("");
//     setDiscountAmountInput("");
//     setCashAmount("");
//     setOnlineAmount("");
//     setOnlineTouched(false);
//     setPayMode("SPLIT");
//     setInvoiceData(null);
//     setShowInvoice(false);
//     setShowCartDrawer(false);
//   };

//   const handleDone = async (allowUnpaid = false) => {
//     if (isProcessing) return;

//     if (!order?.id) {
//       Alert.alert("Error", "No active order.");
//       return;
//     }

//     if (cartItems.length === 0) {
//       Alert.alert("Empty cart", "Cart is empty.");
//       return;
//     }

//     const finalTotal = roundMoney(cartTotals.totalAmount);
//     const { cash, online } = currentPayment;
//     const paid = roundMoney(cash + online);

//     if (paid > finalTotal) {
//       Alert.alert(
//         "Invalid payment",
//         "Cash + online cannot exceed the final bill.",
//       );
//       return;
//     }

//     if (!allowUnpaid && paid <= 0 && finalTotal > 0) {
//       setPendingAction("done");
//       setShowEmptyPayConfirm(true);
//       return;
//     }

//     setShowEmptyPayConfirm(false);
//     setIsProcessing(true);

//     try {
//       const savedResponse = await checkoutOrder(order.id, {
//         orderType,
//         orderChannel: order.orderChannel || "POS",
//         specialInstructions: specialInstructions || null,
//         discountPercent: roundMoney(cartTotals.discountPercent),
//         discountAmount: roundMoney(cartTotals.discountAmount),
//         cashAmount: cash,
//         onlineAmount: online,
//       });

//       const savedOrder = savedResponse?.data ?? savedResponse;
//       if (table?.id) {
//         try {
//           await updateTableStatus(table.id, "FREE");
//         } catch (tableError) {
//           console.warn(
//             "Order saved, but table status could not be refreshed:",
//             tableError,
//           );
//         }
//       }

//       onOrderCompleted?.(
//         savedOrder || {
//           ...order,
//           orderType,
//           orderChannel: order.orderChannel || "POS",
//           specialInstructions,
//           discountPercent: cartTotals.discountPercent,
//           discountAmount: cartTotals.discountAmount,
//           subtotal: cartTotals.subtotal,
//           taxAmount: cartTotals.taxAmount,
//           totalAmount: cartTotals.totalAmount,
//           cashAmount: cash,
//           onlineAmount: online,
//         },
//       );

//       resetOrderScreen();
//       setNotice("Order sent to kitchen.");
//     } catch (error: any) {
//       console.error("POS checkout failed:", error);
//       Alert.alert(
//         "Checkout failed",
//         error?.response?.data?.message ||
//           "Unable to save payment and send order to kitchen.",
//       );
//     } finally {
//       setIsProcessing(false);
//     }
//   };

//   const buildReceiptHtml = (
//     invoice: any,
//     payment: { cash: number; online: number },
//     paid: number,
//   ) => {
//     const profile = businessProfile || {};

//     const itemRows = invoice.items
//       .map(
//         (item: any) => `
//           <tr>
//             <td>${htmlEscape(item.name)} × ${item.quantity}</td>
//             <td style="text-align:right">${money(item.lineTotal)}</td>
//           </tr>
//           ${
//             invoice.gstEnabled && item.taxRate > 0
//               ? `<tr><td style="font-size:11px;color:#666">GST ${item.taxRate}%</td><td style="text-align:right;font-size:11px">${money(item.taxAmount)}</td></tr>`
//               : ""
//           }
//         `,
//       )
//       .join("");

//     return `
//       <!DOCTYPE html>
//       <html>
//       <head>
//         <meta name="viewport" content="width=device-width, initial-scale=1" />
//         <style>
//           body { font-family: Arial, sans-serif; padding: 16px; color: #222; }
//           .center { text-align: center; }
//           .muted { color: #666; font-size: 12px; }
//           .line { border-top: 1px dashed #888; margin: 12px 0; }
//           table { width: 100%; border-collapse: collapse; font-size: 13px; }
//           td { padding: 5px 0; vertical-align: top; }
//           .total { font-size: 18px; font-weight: bold; }
//           .row { display:flex; justify-content:space-between; margin:6px 0; }
//         </style>
//       </head>
//       <body>
//         <div class="center">
//           <h2>${htmlEscape(profile.businessName || "Restaurant POS")}</h2>
//           <p class="muted">${htmlEscape(profile.addressLine1 || "")}</p>
//           <p class="muted">${htmlEscape(
//             [profile.city, profile.state, profile.pinCode]
//               .filter(Boolean)
//               .join(", "),
//           )}</p>
//           <p class="muted">${profile.phone ? `Tel: ${htmlEscape(profile.phone)}` : ""}</p>
//           ${
//             invoice.gstEnabled && profile.gstin
//               ? `<p><b>GSTIN: ${htmlEscape(profile.gstin)}</b></p>`
//               : ""
//           }
//         </div>
//         <div class="line"></div>
//         <div class="row">
//           <span>Order: ${htmlEscape(invoice.orderNumber || "")}</span>
//           <span>${htmlEscape(formatDateTime(invoice.createdAt))}</span>
//         </div>
//         <p class="muted">${invoice.orderType === "TAKEAWAY" ? "Take Away" : "Dine In"}</p>
//         <div class="line"></div>
//         <table>${itemRows}</table>
//         <div class="line"></div>
//         <div class="row"><span>Subtotal</span><span>${money(invoice.subtotal)}</span></div>
//         ${
//           invoice.gstEnabled
//             ? `<div class="row"><span>GST</span><span>${money(invoice.taxAmount)}</span></div>`
//             : ""
//         }
//         ${
//           invoice.discountAmount > 0
//             ? `<div class="row"><span>Discount</span><span>-${money(invoice.discountAmount)}</span></div>`
//             : ""
//         }
//         <div class="row total"><span>Total</span><span>${money(invoice.totalAmount)}</span></div>
//         <div class="line"></div>
//         <div class="row"><span>Cash</span><span>${money(payment.cash)}</span></div>
//         <div class="row"><span>Online</span><span>${money(payment.online)}</span></div>
//         <div class="row"><span>Total Paid</span><span>${money(paid)}</span></div>
//         <div class="row"><b>Balance Due</b><b>${money(Math.max(0, invoice.totalAmount - paid))}</b></div>
//         <p class="muted" style="text-align:right">${paymentStatusFor(paid, invoice.totalAmount)}</p>
//         ${
//           invoice.specialInstructions
//             ? `<div class="line"></div><p class="muted">Notes: ${htmlEscape(invoice.specialInstructions)}</p>`
//             : ""
//         }
//         <div class="center"><p>Thank you for your purchase!</p></div>
//       </body>
//       </html>
//     `;
//   };

//   const getInvoicePayment = () => {
//     if (!invoiceData) return { cash: 0, online: 0 };
//     return getPayment(roundMoney(invoiceData.totalAmount));
//   };

//   const handlePrint = async () => {
//     if (!invoiceData) return;

//     try {
//       const payment = getInvoicePayment();
//       const paid = roundMoney(payment.cash + payment.online);
//       const html = buildReceiptHtml(invoiceData, payment, paid);
//       await Print.printAsync({ html });
//     } catch (error) {
//       console.error("Print failed:", error);
//       Alert.alert("Print error", "Unable to open the print dialog.");
//     }
//   };

//   const handleDownloadPDF = async () => {
//     if (!invoiceData) return;

//     try {
//       const payment = getInvoicePayment();
//       const paid = roundMoney(payment.cash + payment.online);
//       const html = buildReceiptHtml(invoiceData, payment, paid);
//       const file = await Print.printToFileAsync({ html });

//       const canShare = await Sharing.isAvailableAsync();

//       if (canShare) {
//         await Sharing.shareAsync(file.uri, {
//           mimeType: "application/pdf",
//           dialogTitle: "Share invoice PDF",
//           UTI: "com.adobe.pdf",
//         });
//       } else {
//         Alert.alert("PDF created", `PDF saved at ${file.uri}`);
//       }
//     } catch (error) {
//       console.error("PDF generation failed:", error);
//       Alert.alert("PDF error", "Unable to generate invoice PDF.");
//     }
//   };

//   const handleInvoiceDone = async (print = false) => {
//     if (!order?.id || !invoiceData) {
//       setShowInvoice(false);
//       return;
//     }

//     const finalTotal = roundMoney(invoiceData.totalAmount);
//     const { cash, online } = getPayment(finalTotal);
//     const paid = roundMoney(cash + online);

//     if (cash < 0 || online < 0 || paid > finalTotal) {
//       Alert.alert("Invalid payment", "Check cash and online payment amounts.");
//       return;
//     }

//     setIsProcessing(true);

//     try {
//       const printHtml = print
//         ? buildReceiptHtml(invoiceData, { cash, online }, paid)
//         : null;

//       const savedResponse = await checkoutOrder(order.id, {
//         orderType,
//         orderChannel: order.orderChannel || "POS",
//         specialInstructions: specialInstructions || null,
//         discountPercent: roundMoney(invoiceData.discountPercent),
//         discountAmount: roundMoney(invoiceData.discountAmount),
//         cashAmount: cash,
//         onlineAmount: online,
//       });

//       const savedOrder = savedResponse?.data ?? savedResponse;
//       if (table?.id) {
//         try {
//           await updateTableStatus(table.id, "FREE");
//         } catch (tableError) {
//           console.warn(
//             "Order saved, but table status could not be refreshed:",
//             tableError,
//           );
//         }
//       }

//       if (printHtml) {
//         try {
//           await Print.printAsync({ html: printHtml });
//         } catch (printError) {
//           console.error("Receipt print failed:", printError);
//           Alert.alert(
//             "Order saved",
//             "The order was saved, but the print dialog could not be opened.",
//           );
//         }
//       }

//       onOrderCompleted?.(
//         savedOrder || {
//           ...order,
//           orderType,
//           orderChannel: order.orderChannel || "POS",
//           specialInstructions,
//           discountPercent: invoiceData.discountPercent,
//           discountAmount: invoiceData.discountAmount,
//           subtotal: invoiceData.subtotal,
//           taxAmount: invoiceData.taxAmount,
//           totalAmount: invoiceData.totalAmount,
//           cashAmount: cash,
//           onlineAmount: online,
//         },
//       );

//       resetOrderScreen();
//     } catch (error: any) {
//       console.log("Checkout status:", error?.response?.status);
//       console.log("Checkout response:", error?.response?.data);
//       console.log("Checkout URL:", error?.config?.url);
//       console.log("Checkout payload:", error?.config?.data);
//       Alert.alert(
//         "Checkout failed",
//         error?.response?.data?.message ||
//           "Unable to save payment and send order to kitchen.",
//       );
//     } finally {
//       setIsProcessing(false);
//     }
//   };

//   const renderDiscountPanel = () => {
//     if (!isEditable) return null;

//     return (
//       <View style={styles.discountPanel}>
//         <Text style={styles.sectionTitle}>Discount</Text>

//         <View style={styles.twoColumns}>
//           <View style={styles.flexOne}>
//             <Text style={styles.smallLabel}>Discount (%)</Text>
//             <TextInput
//               value={discountPercent}
//               onChangeText={(value) => {
//                 const cleaned = cleanNumberInput(value);
//                 setDiscountPercent(numeric(cleaned) > 100 ? "100" : cleaned);
//               }}
//               keyboardType="decimal-pad"
//               placeholder="0"
//               style={styles.input}
//             />
//           </View>

//           <View style={styles.flexOne}>
//             <Text style={styles.smallLabel}>Fixed Amount (₹)</Text>
//             <TextInput
//               value={
//                 numeric(discountPercent) > 0
//                   ? String(cartTotals.discountAmount || "")
//                   : discountAmountInput
//               }
//               onChangeText={(value) => {
//                 setDiscountPercent("");
//                 setDiscountAmountInput(cleanNumberInput(value));
//               }}
//               keyboardType="decimal-pad"
//               placeholder="0"
//               style={styles.input}
//             />
//           </View>
//         </View>
//       </View>
//     );
//   };

//   const renderPaymentPanel = () => {
//     if (!order || !isEditable) return null;

//     const total = cartTotals.totalAmount;

//     return (
//       <View style={styles.paymentPanel}>
//         <Text style={styles.sectionTitle}>Payment</Text>

//         <View style={styles.paymentModes}>
//           {(["CASH", "ONLINE", "SPLIT"] as PaymentMode[]).map((mode) => (
//             <TouchableOpacity
//               key={mode}
//               onPress={() => handlePayMode(mode)}
//               style={[
//                 styles.paymentMode,
//                 payMode === mode && styles.paymentModeActive,
//               ]}
//             >
//               <Text
//                 style={[
//                   styles.paymentModeText,
//                   payMode === mode && styles.paymentModeTextActive,
//                 ]}
//               >
//                 {mode === "CASH"
//                   ? "Full Cash"
//                   : mode === "ONLINE"
//                     ? "Full Online"
//                     : "Split"}
//               </Text>
//             </TouchableOpacity>
//           ))}
//         </View>

//         {payMode === "SPLIT" ? (
//           <View style={styles.twoColumns}>
//             <View style={styles.flexOne}>
//               <Text style={styles.smallLabel}>Cash Amount (₹)</Text>
//               <TextInput
//                 value={cashAmount}
//                 onChangeText={(value) => setCashAmount(cleanNumberInput(value))}
//                 keyboardType="decimal-pad"
//                 placeholder="0.00"
//                 style={styles.input}
//               />
//             </View>

//             <View style={styles.flexOne}>
//               <Text style={styles.smallLabel}>Online Amount (₹)</Text>
//               <TextInput
//                 value={
//                   onlineTouched
//                     ? onlineAmount
//                     : String(currentPayment.online || "")
//                 }
//                 onChangeText={(value) => {
//                   setOnlineTouched(true);
//                   setOnlineAmount(cleanNumberInput(value));
//                 }}
//                 keyboardType="decimal-pad"
//                 placeholder="0.00"
//                 style={styles.input}
//               />
//             </View>
//           </View>
//         ) : (
//           <View style={styles.summaryRow}>
//             <Text style={styles.bodyText}>
//               {payMode === "CASH" ? "Cash" : "Online"}
//             </Text>
//             <Text style={styles.bodyText}>{money(total)}</Text>
//           </View>
//         )}

//         {payMode === "SPLIT" && !onlineTouched && (
//           <Text style={styles.helperText}>
//             Online fills the remaining balance automatically.
//           </Text>
//         )}

//         <View style={styles.summaryRow}>
//           <Text style={styles.mutedText}>Total Paid</Text>
//           <Text style={styles.mutedText}>{money(paymentPaid)}</Text>
//         </View>

//         <View style={styles.summaryRow}>
//           <Text style={styles.bodyTextBold}>Balance Due</Text>
//           <Text style={styles.bodyTextBold}>
//             {money(Math.max(0, total - paymentPaid))}
//           </Text>
//         </View>

//         {paymentOverpaid && (
//           <Text style={styles.errorText}>
//             Cash + online cannot be greater than the final bill.
//           </Text>
//         )}
//       </View>
//     );
//   };

//   const renderOrderActionButton = () => {
//     if (!order) return null;

//     if (orderStatus === "DRAFT") {
//       return (
//         <TouchableOpacity
//           style={[
//             styles.primaryButton,
//             styles.fullWidth,
//             (cartItems.length === 0 || isProcessing || paymentOverpaid) &&
//               styles.disabledButton,
//           ]}
//           disabled={cartItems.length === 0 || isProcessing || paymentOverpaid}
//           onPress={() => void handleSaveAndPrint()}
//         >
//           <Text style={styles.primaryButtonText}>
//             {isProcessing ? "Saving & Printing..." : "🖨 Save & Print"}
//           </Text>
//         </TouchableOpacity>
//       );
//     }

//     if (isSentToKitchen) {
//       return (
//         <View style={[styles.statusAction, styles.waitingAction]}>
//           <Text style={styles.waitingText}>⏳ Waiting For Kitchen</Text>
//         </View>
//       );
//     }

//     if (isKitchenReady) {
//       return (
//         <View style={[styles.statusAction, styles.readyAction]}>
//           <Text style={styles.primaryButtonText}>🍽 Kitchen Finished</Text>
//         </View>
//       );
//     }

//     return null;
//   };

//   const renderCartItem = (item: CartItem) => {
//     const taxRate = getTaxRate(item);
//     const tax = calculateItemTax(item);
//     const finalLineTotal =
//       numeric(item.lineTotal) ||
//       roundMoney(numeric(item.price) * numeric(item.quantity) + tax);

//     return (
//       <View key={String(item.id)} style={styles.cartItem}>
//         <View style={styles.cartItemHeader}>
//           <View style={styles.flexOne}>
//             <Text style={styles.itemName}>{item.menuItem?.name || "Item"}</Text>

//             {isGstEnabled && taxRate > 0 && (
//               <Text style={styles.helperText}>
//                 GST {taxRate}% • {money(tax)}
//               </Text>
//             )}
//           </View>

//           <TouchableOpacity
//             onPress={() => removeFromCart(item.id)}
//             disabled={!isEditable}
//           >
//             <Text style={styles.removeText}>✕</Text>
//           </TouchableOpacity>
//         </View>

//         <View style={styles.cartItemFooter}>
//           <View style={styles.quantityControls}>
//             <TouchableOpacity
//               style={styles.quantityButton}
//               disabled={!isEditable}
//               onPress={() => updateQuantity(item.id, -1)}
//             >
//               <Text style={styles.quantityButtonText}>−</Text>
//             </TouchableOpacity>

//             <Text style={styles.quantityText}>{item.quantity}</Text>

//             <TouchableOpacity
//               style={styles.quantityButton}
//               disabled={!isEditable}
//               onPress={() => updateQuantity(item.id, 1)}
//             >
//               <Text style={styles.quantityButtonText}>+</Text>
//             </TouchableOpacity>
//           </View>

//           <Text style={styles.itemTotal}>{money(finalLineTotal)}</Text>
//         </View>
//       </View>
//     );
//   };

//   const renderCart = (mobile = false) => (
//     <View style={styles.cartContainer}>
//       <Text style={styles.cartTitle}>🛒 Cart</Text>

//       {cartItems.length === 0 ? (
//         <View style={styles.emptyCart}>
//           <Text style={styles.emptyCartIcon}>🛒</Text>
//           <Text style={styles.mutedText}>Cart is empty</Text>
//         </View>
//       ) : (
//         cartItems.map(renderCartItem)
//       )}

//       {order && (
//         <View style={styles.notesContainer}>
//           <Text style={styles.sectionTitle}>Special Instructions</Text>
//           <TextInput
//             value={specialInstructions}
//             onChangeText={setSpecialInstructions}
//             onBlur={handleNotesSave}
//             editable={isEditable}
//             multiline
//             numberOfLines={3}
//             placeholder="Extra sauce, no onion, less spicy..."
//             style={[styles.input, styles.notesInput]}
//           />
//         </View>
//       )}

//       <View style={styles.divider} />

//       <View style={styles.summaryRow}>
//         <Text style={styles.bodyText}>Subtotal</Text>
//         <Text style={styles.bodyText}>{money(cartTotals.subtotal)}</Text>
//       </View>

//       {isGstEnabled && (
//         <View style={styles.summaryRow}>
//           <Text style={styles.bodyText}>GST</Text>
//           <Text style={styles.bodyText}>{money(cartTotals.taxAmount)}</Text>
//         </View>
//       )}

//       {cartTotals.discountAmount > 0 && (
//         <View style={styles.summaryRow}>
//           <Text style={styles.discountText}>Discount</Text>
//           <Text style={styles.discountText}>
//             -{money(cartTotals.discountAmount)}
//           </Text>
//         </View>
//       )}

//       <View style={styles.totalRow}>
//         <Text style={styles.totalLabel}>Total</Text>
//         <Text style={styles.totalValue}>{money(cartTotals.totalAmount)}</Text>
//       </View>

//       {renderDiscountPanel()}
//       {renderPaymentPanel()}

//       {renderOrderActionButton()}

//       {mobile && (
//         <TouchableOpacity
//           style={styles.outlineButton}
//           onPress={() => setShowCartDrawer(false)}
//         >
//           <Text style={styles.outlineButtonText}>Continue adding items</Text>
//         </TouchableOpacity>
//       )}
//     </View>
//   );

//   if (loading) {
//     return (
//       <View style={styles.loadingScreen}>
//         <ActivityIndicator size="large" color={COLORS.chili} />
//         <Text style={styles.mutedText}>Loading POS...</Text>
//       </View>
//     );
//   }

//   return (
//     <View style={styles.screen}>
//       <View
//         style={[styles.mainLayout, !isWideScreen && styles.mobileMainLayout]}
//       >
//         <View style={styles.menuPanel}>
//           <ScrollView
//             showsVerticalScrollIndicator={false}
//             keyboardShouldPersistTaps="handled"
//           >
//             {!!notice && (
//               <View style={styles.notice}>
//                 <Text style={styles.noticeText}>{notice}</Text>
//               </View>
//             )}

//             <View style={styles.header}>
//               <View style={styles.flexOne}>
//                 <Text style={styles.pageTitle}>Point of Sale</Text>
//                 <Text style={styles.mutedText}>Restaurant POS</Text>
//               </View>

//               <View style={styles.headerActions}>
//                 <TouchableOpacity
//                   style={styles.printerConnectButton}
//                   onPress={() => setBtOpen(true)}
//                 >
//                   <Text style={styles.printerConnectText}>
//                     {printerStatus === "connected"
//                       ? "🖨 Connected"
//                       : "🖨 Connect Printer"}
//                   </Text>
//                 </TouchableOpacity>
//                 <TouchableOpacity
//                   style={styles.cartToggle}
//                   onPress={() => setShowCartDrawer(true)}
//                 >
//                   <Text style={styles.primaryButtonText}>
//                     🛒 Cart ({cartItems.length})
//                   </Text>
//                 </TouchableOpacity>
//               </View>
//             </View>

//             {businessProfile && (
//               <View
//                 style={[
//                   styles.statusStrip,
//                   isGstEnabled && businessDefaultTaxRate > 0
//                     ? styles.gstEnabled
//                     : styles.gstDisabled,
//                 ]}
//               >
//                 <Text style={styles.bodyText}>
//                   {isGstEnabled && businessDefaultTaxRate > 0
//                     ? `GST Enabled • Default GST: ${businessDefaultTaxRate}%${
//                         isTaxInclusive ? " • GST included in prices" : ""
//                       }`
//                     : "GST Disabled"}
//                 </Text>
//               </View>
//             )}

//             {cartDataStale && (
//               <TouchableOpacity
//                 style={styles.warningBox}
//                 onPress={loadOrderItems}
//               >
//                 <Text style={styles.warningText}>
//                   Cart data may be out of date. Tap to retry.
//                 </Text>
//               </TouchableOpacity>
//             )}

//             {isSentToKitchen && (
//               <View style={styles.statusStrip}>
//                 <Text style={styles.bodyText}>
//                   This order has been sent to the kitchen. Editing is disabled.
//                 </Text>
//               </View>
//             )}

//             {isKitchenReady && (
//               <View style={[styles.statusStrip, styles.gstEnabled]}>
//                 <Text style={styles.bodyText}>
//                   Kitchen has finished this order. It is ready for billing.
//                 </Text>
//               </View>
//             )}

//             <TouchableOpacity
//               style={[styles.outlineButton, styles.tableSelectButton]}
//               onPress={() => {
//                 setTablePickerVisible(true);
//                 void loadTables();
//               }}
//             >
//               <Text style={styles.outlineButtonText}>
//                 {table
//                   ? `Select Table • ${table.tableName || "Current table"}`
//                   : "Select Table"}
//               </Text>
//             </TouchableOpacity>

//             {table && (
//               <View style={styles.tableBanner}>
//                 <Text style={styles.tableBannerTitle}>
//                   🍽 {table.tableName}
//                 </Text>
//                 <Text style={styles.tableBannerText}>
//                   Capacity: {table.capacity}
//                 </Text>
//                 <Text style={styles.tableBannerText}>
//                   Order: {order?.orderNumber}
//                 </Text>
//                 <Text style={styles.tableBannerText}>
//                   Status: {table.status}
//                 </Text>
//               </View>
//             )}
//             {/* {order && isEditable && (
//               <View style={styles.receiptSettingsPanel}>
//                 <Text style={styles.sectionTitle}>Receipt Printer</Text>
//                 <TouchableOpacity
//                   style={styles.printerRow}
//                   onPress={() => setBtOpen(true)}
//                 >
//                   <View
//                     style={[
//                       styles.printerDot,
//                       {
//                         backgroundColor:
//                           printerStatus === "connected"
//                             ? COLORS.herb
//                             : COLORS.chili,
//                       },
//                     ]}
//                   />
//                   <View style={styles.flexOne}>
//                     <Text style={styles.printerName} numberOfLines={1}>
//                       {printerName || "No printer selected"}
//                     </Text>
//                     <Text style={styles.printerStatus}>
//                       {printerStatusText}
//                     </Text>
//                   </View>
//                   <Text style={styles.manageText}>
//                     {printerName ? "Change" : "Connect"}
//                   </Text>
//                 </TouchableOpacity>
//                 <Text style={styles.smallLabel}>Paper Size</Text>
//                 <View style={styles.twoColumns}>
//                   <TouchableOpacity
//                     style={[
//                       styles.paperButton,
//                       paperMm === 58 && styles.paperButtonActive,
//                     ]}
//                     onPress={() => handlePaperChange(58)}
//                   >
//                     <Text style={styles.paperButtonText}>58mm</Text>
//                   </TouchableOpacity>
//                   <TouchableOpacity
//                     style={[
//                       styles.paperButton,
//                       paperMm === 80 && styles.paperButtonActive,
//                     ]}
//                     onPress={() => handlePaperChange(80)}
//                   >
//                     <Text style={styles.paperButtonText}>80mm</Text>
//                   </TouchableOpacity>
//                 </View>
//                 <View style={styles.switchRow}>
//                   <View style={styles.flexOne}>
//                     <Text style={styles.bodyTextBold}>Auto-cut</Text>
//                     <Text style={styles.helperText}>
//                       If supported by your printer
//                     </Text>
//                   </View>
//                   <Switch value={autoCut} onValueChange={handleAutoCutChange} />
//                 </View>
//                 <TouchableOpacity
//                   style={styles.outlineButton}
//                   onPress={handleTestPrinter}
//                   disabled={testingPrinter}
//                 >
//                   <Text style={styles.outlineButtonText}>
//                     {testingPrinter ? "Printing test..." : "🖨 Test Print"}
//                   </Text>
//                 </TouchableOpacity>
//               </View>
//             )} */}

//             {order && (
//               <View style={styles.orderTypeContainer}>
//                 <Text style={styles.sectionTitle}>Order Type</Text>

//                 <View style={styles.typeButtons}>
//                   {[
//                     { label: "🍽 Dine In", value: "DINE_IN" },
//                     { label: "🥡 Take Away", value: "TAKEAWAY" },
//                   ].map((option) => (
//                     <TouchableOpacity
//                       key={option.value}
//                       disabled={!isEditable}
//                       onPress={() => handleOrderTypeChange(option.value)}
//                       style={[
//                         styles.typeButton,
//                         orderType === option.value && styles.typeButtonActive,
//                       ]}
//                     >
//                       <Text
//                         style={[
//                           styles.typeButtonText,
//                           orderType === option.value &&
//                             styles.typeButtonTextActive,
//                         ]}
//                       >
//                         {option.label}
//                       </Text>
//                     </TouchableOpacity>
//                   ))}
//                 </View>
//               </View>
//             )}

//             <ScrollView
//               horizontal
//               showsHorizontalScrollIndicator={false}
//               style={styles.categoryScroll}
//             >
//               <TouchableOpacity
//                 onPress={() => setSelectedCategory("all")}
//                 style={[
//                   styles.categoryPill,
//                   selectedCategory === "all" && styles.categoryPillActive,
//                 ]}
//               >
//                 <Text
//                   style={[
//                     styles.categoryText,
//                     selectedCategory === "all" && styles.categoryTextActive,
//                   ]}
//                 >
//                   All Items
//                 </Text>
//               </TouchableOpacity>

//               {categories.map((category) => (
//                 <TouchableOpacity
//                   key={category.id}
//                   onPress={() => setSelectedCategory(category.id)}
//                   style={[
//                     styles.categoryPill,
//                     String(selectedCategory) === String(category.id) &&
//                       styles.categoryPillActive,
//                   ]}
//                 >
//                   <Text
//                     style={[
//                       styles.categoryText,
//                       String(selectedCategory) === String(category.id) &&
//                         styles.categoryTextActive,
//                     ]}
//                   >
//                     {category.name}
//                   </Text>
//                 </TouchableOpacity>
//               ))}
//             </ScrollView>

//             {filteredItems.length === 0 ? (
//               <View style={styles.emptyMenu}>
//                 <Text style={styles.mutedText}>No menu items found.</Text>
//               </View>
//             ) : (
//               <FlatList
//                 data={filteredItems}
//                 keyExtractor={(item) => String(item.id)}
//                 numColumns={2}
//                 scrollEnabled={false}
//                 columnWrapperStyle={styles.menuRow}
//                 renderItem={({ item }) => {
//                   const adding = addingItemId === item.id;
//                   const itemTaxRate =
//                     numeric(item.taxRate) > 0
//                       ? numeric(item.taxRate)
//                       : businessDefaultTaxRate;

//                   const displayPrice = numeric(item.price);
//                   const gstAmount =
//                     isGstEnabled && !isTaxInclusive
//                       ? roundMoney((displayPrice * itemTaxRate) / 100)
//                       : 0;

//                   const finalPrice =
//                     isGstEnabled && !isTaxInclusive
//                       ? roundMoney(displayPrice + gstAmount)
//                       : displayPrice;

//                   return (
//                     <TouchableOpacity
//                       activeOpacity={0.8}
//                       onPress={() => addToCart(item)}
//                       disabled={adding || !isEditable}
//                       style={[
//                         styles.menuCard,
//                         (!isEditable || adding) && styles.menuCardDisabled,
//                       ]}
//                     >
//                       {item.imageUrl ? (
//                         <Image
//                           source={{ uri: item.imageUrl }}
//                           style={styles.menuImage}
//                           resizeMode="cover"
//                         />
//                       ) : (
//                         <View style={styles.menuImagePlaceholder}>
//                           <Text style={styles.placeholderIcon}>🍽️</Text>
//                         </View>
//                       )}

//                       <Text style={styles.menuItemName} numberOfLines={2}>
//                         {item.name}
//                       </Text>

//                       <Text style={styles.menuItemPrice}>
//                         {money(finalPrice)}
//                       </Text>

//                       {isGstEnabled && itemTaxRate > 0 && (
//                         <Text style={styles.helperText}>
//                           GST {itemTaxRate}%
//                           {!isTaxInclusive
//                             ? ` • ${money(gstAmount)}`
//                             : " included"}
//                         </Text>
//                       )}

//                       {adding && (
//                         <ActivityIndicator
//                           size="small"
//                           color={COLORS.chili}
//                           style={styles.addingIndicator}
//                         />
//                       )}
//                     </TouchableOpacity>
//                   );
//                 }}
//               />
//             )}
//           </ScrollView>
//         </View>

//         {/* Persistent cart on tablet and desktop */}
//         {isWideScreen && (
//           <View style={styles.desktopCart}>{renderCart(false)}</View>
//         )}
//       </View>

//       {/* Select a table directly from POS */}
//       <Modal
//         visible={tablePickerVisible}
//         transparent
//         animationType="fade"
//         onRequestClose={() => setTablePickerVisible(false)}
//       >
//         <View style={styles.confirmOverlay}>
//           <View style={styles.tablePickerCard}>
//             <View style={styles.drawerHeader}>
//               <Text style={styles.drawerTitle}>Select Restaurant Table</Text>
//               <TouchableOpacity onPress={() => setTablePickerVisible(false)}>
//                 <Text style={styles.closeText}>✕</Text>
//               </TouchableOpacity>
//             </View>
//             {loadingTables ? (
//               <ActivityIndicator size="large" color={COLORS.chili} />
//             ) : tables.length === 0 ? (
//               <Text style={styles.mutedText}>
//                 No tables found. Create tables in Table Management first.
//               </Text>
//             ) : (
//               <ScrollView
//                 style={styles.tablePickerList}
//                 keyboardShouldPersistTaps="handled"
//               >
//                 {tables.map((item) => {
//                   const status = String(
//                     item.status || "AVAILABLE",
//                   ).toUpperCase();
//                   const unavailable = status === "OUT_OF_SERVICE";
//                   return (
//                     <TouchableOpacity
//                       key={String(item.id)}
//                       style={[
//                         styles.tablePickerItem,
//                         unavailable && styles.disabledButton,
//                       ]}
//                       disabled={unavailable || selectingTableId !== null}
//                       onPress={() => void handleSelectTable(item)}
//                     >
//                       <View style={styles.flexOne}>
//                         <Text style={styles.bodyTextBold}>
//                           {item.tableName || `Table ${item.id}`}
//                         </Text>
//                         <Text style={styles.helperText}>
//                           Capacity: {item.capacity ?? "—"} • {status}
//                         </Text>
//                       </View>
//                       <Text style={styles.manageText}>
//                         {selectingTableId === item.id
//                           ? "Opening…"
//                           : unavailable
//                             ? "Unavailable"
//                             : "Select"}
//                       </Text>
//                     </TouchableOpacity>
//                   );
//                 })}
//               </ScrollView>
//             )}
//             <TouchableOpacity
//               style={styles.outlineButton}
//               onPress={() => void loadTables()}
//             >
//               <Text style={styles.outlineButtonText}>Refresh Tables</Text>
//             </TouchableOpacity>
//           </View>
//         </View>
//       </Modal>

//       {/* Mobile cart drawer */}
//       <Modal
//         visible={showCartDrawer}
//         transparent
//         animationType="slide"
//         onRequestClose={() => setShowCartDrawer(false)}
//       >
//         <View style={styles.drawerOverlay}>
//           <KeyboardAvoidingView
//             style={styles.drawer}
//             behavior={Platform.OS === "ios" ? "padding" : undefined}
//           >
//             <View style={styles.drawerHeader}>
//               <Text style={styles.drawerTitle}>Cart</Text>
//               <TouchableOpacity onPress={() => setShowCartDrawer(false)}>
//                 <Text style={styles.closeText}>✕</Text>
//               </TouchableOpacity>
//             </View>

//             <ScrollView keyboardShouldPersistTaps="handled">
//               {renderCart(true)}
//             </ScrollView>
//           </KeyboardAvoidingView>
//         </View>
//       </Modal>

//       <BluetoothPrinterModal
//         visible={btOpen}
//         onClose={() => setBtOpen(false)}
//       />

//       {/* Invoice preview is retained for optional PDF viewing, but checkout no longer opens it. */}
//       <Modal
//         visible={showInvoice && invoiceData !== null}
//         transparent
//         animationType="fade"
//         onRequestClose={() => setShowInvoice(false)}
//       >
//         <View style={styles.invoiceOverlay}>
//           <View style={styles.invoiceCard}>
//             <ScrollView contentContainerStyle={styles.invoiceContent}>
//               <View style={styles.invoiceBusiness}>
//                 <Text style={styles.invoiceBusinessName}>
//                   {businessProfile?.businessName || "Restaurant POS"}
//                 </Text>

//                 {!!businessProfile?.addressLine1 && (
//                   <Text style={styles.invoiceMuted}>
//                     {businessProfile.addressLine1}
//                   </Text>
//                 )}

//                 <Text style={styles.invoiceMuted}>
//                   {[
//                     businessProfile?.city,
//                     businessProfile?.state,
//                     businessProfile?.pinCode,
//                   ]
//                     .filter(Boolean)
//                     .join(", ")}
//                 </Text>

//                 {!!businessProfile?.phone && (
//                   <Text style={styles.invoiceMuted}>
//                     Tel: {businessProfile.phone}
//                   </Text>
//                 )}

//                 {invoiceData?.gstEnabled && businessProfile?.gstin && (
//                   <Text style={styles.invoiceBold}>
//                     GSTIN: {businessProfile.gstin}
//                   </Text>
//                 )}
//               </View>

//               <View style={styles.divider} />

//               <View style={styles.summaryRow}>
//                 <Text style={styles.invoiceText}>
//                   Order: {invoiceData?.orderNumber || ""}
//                 </Text>
//                 <Text style={styles.invoiceMuted}>
//                   {formatDateTime(invoiceData?.createdAt)}
//                 </Text>
//               </View>

//               <Text style={styles.invoiceMuted}>
//                 {invoiceData?.orderType === "TAKEAWAY"
//                   ? "🥡 Take Away"
//                   : "🍽 Dine In"}
//               </Text>

//               <View style={styles.divider} />

//               {invoiceData?.items?.map((item: any) => (
//                 <View key={String(item.id)} style={styles.invoiceItem}>
//                   <View style={styles.summaryRow}>
//                     <Text style={styles.invoiceText}>
//                       {item.name} × {item.quantity}
//                     </Text>
//                     <Text style={styles.invoiceText}>
//                       {money(item.lineTotal)}
//                     </Text>
//                   </View>

//                   {invoiceData.gstEnabled && item.taxRate > 0 && (
//                     <View style={styles.summaryRow}>
//                       <Text style={styles.invoiceMuted}>
//                         GST {item.taxRate}%
//                       </Text>
//                       <Text style={styles.invoiceMuted}>
//                         {money(item.taxAmount)}
//                       </Text>
//                     </View>
//                   )}
//                 </View>
//               ))}

//               <View style={styles.divider} />

//               <View style={styles.summaryRow}>
//                 <Text style={styles.invoiceText}>Subtotal</Text>
//                 <Text style={styles.invoiceText}>
//                   {money(invoiceData?.subtotal)}
//                 </Text>
//               </View>

//               {invoiceData?.gstEnabled && (
//                 <View style={styles.summaryRow}>
//                   <Text style={styles.invoiceText}>GST</Text>
//                   <Text style={styles.invoiceText}>
//                     {money(invoiceData.taxAmount)}
//                   </Text>
//                 </View>
//               )}

//               {invoiceData?.discountAmount > 0 && (
//                 <View style={styles.summaryRow}>
//                   <Text style={styles.discountText}>Discount</Text>
//                   <Text style={styles.discountText}>
//                     -{money(invoiceData.discountAmount)}
//                   </Text>
//                 </View>
//               )}

//               {invoiceData?.gstEnabled && invoiceData?.taxInclusive && (
//                 <Text style={styles.invoiceMuted}>
//                   GST included in item prices
//                 </Text>
//               )}

//               <View style={styles.totalRow}>
//                 <Text style={styles.totalLabel}>Total</Text>
//                 <Text style={styles.totalValue}>
//                   {money(invoiceData?.totalAmount)}
//                 </Text>
//               </View>

//               {(() => {
//                 const payment = getInvoicePayment();
//                 const paid = roundMoney(payment.cash + payment.online);
//                 return (
//                   <>
//                     <View style={styles.divider} />
//                     <View style={styles.summaryRow}>
//                       <Text style={styles.invoiceText}>Cash</Text>
//                       <Text style={styles.invoiceText}>
//                         {money(payment.cash)}
//                       </Text>
//                     </View>
//                     <View style={styles.summaryRow}>
//                       <Text style={styles.invoiceText}>Online</Text>
//                       <Text style={styles.invoiceText}>
//                         {money(payment.online)}
//                       </Text>
//                     </View>
//                     <View style={styles.summaryRow}>
//                       <Text style={styles.invoiceText}>Total Paid</Text>
//                       <Text style={styles.invoiceText}>{money(paid)}</Text>
//                     </View>
//                     <View style={styles.summaryRow}>
//                       <Text style={styles.invoiceBold}>Balance Due</Text>
//                       <Text style={styles.invoiceBold}>
//                         {money(
//                           Math.max(0, numeric(invoiceData?.totalAmount) - paid),
//                         )}
//                       </Text>
//                     </View>
//                     <Text style={styles.invoiceMutedRight}>
//                       {invoiceData
//                         ? paymentStatusFor(
//                             paid,
//                             numeric(invoiceData.totalAmount),
//                           )
//                         : "UNPAID"}
//                     </Text>
//                   </>
//                 );
//               })()}

//               {!!invoiceData?.specialInstructions && (
//                 <>
//                   <View style={styles.divider} />
//                   <Text style={styles.invoiceMuted}>
//                     Notes: {invoiceData.specialInstructions}
//                   </Text>
//                 </>
//               )}

//               <Text style={styles.thankYou}>Thank you for your purchase!</Text>
//             </ScrollView>

//             <View style={styles.invoiceActions}>
//               <TouchableOpacity
//                 style={[styles.primaryButton, styles.fullWidth]}
//                 onPress={() => handleInvoiceDone(true)}
//                 disabled={isProcessing || paymentOverpaid}
//               >
//                 <Text style={styles.primaryButtonText}>
//                   {isProcessing ? "Sending..." : "✓ Done & Print Receipt"}
//                 </Text>
//               </TouchableOpacity>

//               <View style={styles.twoColumns}>
//                 <TouchableOpacity
//                   style={[styles.darkButton, styles.flexOne]}
//                   onPress={handleDownloadPDF}
//                   disabled={isProcessing}
//                 >
//                   <Text style={styles.primaryButtonText}>Download PDF</Text>
//                 </TouchableOpacity>

//                 <TouchableOpacity
//                   style={[styles.herbButton, styles.flexOne]}
//                   onPress={handlePrint}
//                   disabled={isProcessing}
//                 >
//                   <Text style={styles.primaryButtonText}>🖨 Print</Text>
//                 </TouchableOpacity>
//               </View>

//               <View style={styles.twoColumns}>
//                 <TouchableOpacity
//                   style={[styles.outlineButton, styles.flexOne]}
//                   onPress={() => setShowInvoice(false)}
//                   disabled={isProcessing}
//                 >
//                   <Text style={styles.outlineButtonText}>Back</Text>
//                 </TouchableOpacity>

//                 <TouchableOpacity
//                   style={[styles.outlineButton, styles.flexOne]}
//                   onPress={() => handleInvoiceDone(false)}
//                   disabled={isProcessing || paymentOverpaid}
//                 >
//                   <Text style={styles.outlineButtonText}>
//                     {isProcessing ? "Sending..." : "Done"}
//                   </Text>
//                 </TouchableOpacity>
//               </View>
//             </View>
//           </View>
//         </View>
//       </Modal>

//       {/* Empty payment confirmation */}
//       <Modal
//         visible={showEmptyPayConfirm}
//         transparent
//         animationType="fade"
//         onRequestClose={() => setShowEmptyPayConfirm(false)}
//       >
//         <View style={styles.confirmOverlay}>
//           <View style={styles.confirmCard}>
//             <Text style={styles.confirmIcon}>⚠️</Text>
//             <Text style={styles.confirmTitle}>Payment is empty</Text>

//             <Text style={styles.confirmText}>
//               No cash or online amount has been entered. Are you sure this bill
//               of {money(cartTotals.totalAmount)} was not paid? It will be saved
//               as UNPAID.
//             </Text>

//             <View style={styles.twoColumns}>
//               <TouchableOpacity
//                 style={[styles.outlineButton, styles.flexOne]}
//                 onPress={() => setShowEmptyPayConfirm(false)}
//               >
//                 <Text style={styles.outlineButtonText}>Enter payment</Text>
//               </TouchableOpacity>

//               <TouchableOpacity
//                 style={[styles.primaryButton, styles.flexOne]}
//                 onPress={() => {
//                   setShowEmptyPayConfirm(false);
//                   if (pendingAction === "done") {
//                     handleDone(true);
//                   } else {
//                     void handleSaveAndPrint(true);
//                   }
//                 }}
//               >
//                 <Text style={styles.primaryButtonText}>Yes, unpaid</Text>
//               </TouchableOpacity>
//             </View>
//           </View>
//         </View>
//       </Modal>
//     </View>
//   );
// }

// const styles = StyleSheet.create({
//   screen: {
//     flex: 1,
//     minHeight: 0,
//     backgroundColor: COLORS.paperDim,
//   },
//   mainLayout: {
//     flex: 1,
//     minHeight: 0,
//     flexDirection: "row",
//   },
//   mobileMainLayout: {
//     flexDirection: "column",
//   },
//   menuPanel: {
//     flex: 1,
//     minWidth: 0,
//     padding: 14,
//   },
//   desktopCart: {
//     width: 360,
//     backgroundColor: COLORS.white,
//     borderLeftWidth: 1,
//     borderLeftColor: COLORS.line,
//     padding: 14,
//   },

//   loadingScreen: {
//     flex: 1,
//     alignItems: "center",
//     justifyContent: "center",
//     backgroundColor: COLORS.paperDim,
//     gap: 12,
//   },
//   headerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
//   printerConnectButton: {
//     paddingHorizontal: 10,
//     paddingVertical: 10,
//     borderRadius: 8,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     backgroundColor: COLORS.white,
//   },
//   printerConnectText: { color: COLORS.ink, fontSize: 11, fontWeight: "800" },
//   header: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     alignItems: "center",
//     marginBottom: 16,
//     gap: 8,
//   },
//   flexOne: { flex: 1 },
//   pageTitle: { fontSize: 27, fontWeight: "900", color: COLORS.ink },
//   mutedText: { color: COLORS.stone, fontSize: 12 },
//   cartToggle: {
//     backgroundColor: COLORS.chili,
//     paddingHorizontal: 13,
//     paddingVertical: 11,
//     borderRadius: 9,
//   },
//   notice: {
//     backgroundColor: "#eaf3ee",
//     borderColor: "#bfe0cd",
//     borderWidth: 1,
//     borderRadius: 8,
//     padding: 11,
//     marginBottom: 12,
//   },
//   noticeText: { color: COLORS.herbDark, fontWeight: "700" },
//   statusStrip: {
//     padding: 11,
//     borderRadius: 8,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     backgroundColor: COLORS.paper,
//     marginBottom: 12,
//   },
//   gstEnabled: { backgroundColor: "#eaf3ee", borderColor: COLORS.herb },
//   gstDisabled: { backgroundColor: COLORS.paper },
//   warningBox: {
//     padding: 12,
//     backgroundColor: "#fdf3e2",
//     borderColor: COLORS.mustard,
//     borderWidth: 1,
//     borderRadius: 8,
//     marginBottom: 12,
//   },
//   warningText: { color: "#854f0b", fontWeight: "700" },
//   tableSelectButton: { marginBottom: 12 },
//   tablePickerCard: {
//     width: "100%",
//     maxWidth: 460,
//     maxHeight: "80%",
//     backgroundColor: COLORS.white,
//     borderRadius: 14,
//     padding: 16,
//   },
//   tablePickerList: { maxHeight: 420, marginVertical: 12 },
//   tablePickerItem: {
//     flexDirection: "row",
//     alignItems: "center",
//     padding: 13,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     borderRadius: 9,
//     marginBottom: 8,
//     backgroundColor: COLORS.paper,
//   },
//   tableBanner: {
//     padding: 15,
//     borderRadius: 12,
//     borderWidth: 1,
//     borderColor: COLORS.chili,
//     backgroundColor: "#fdece6",
//     marginBottom: 16,
//   },
//   tableBannerTitle: {
//     color: COLORS.chiliDark,
//     fontSize: 20,
//     fontWeight: "900",
//   },
//   tableBannerText: { color: COLORS.chiliDark, marginTop: 3 },
//   orderTypeContainer: { marginBottom: 16 },
//   sectionTitle: {
//     color: COLORS.ink,
//     fontSize: 13,
//     fontWeight: "800",
//     marginBottom: 8,
//   },
//   typeButtons: { flexDirection: "row", gap: 9 },
//   typeButton: {
//     paddingHorizontal: 14,
//     paddingVertical: 10,
//     borderRadius: 8,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     backgroundColor: COLORS.white,
//   },
//   typeButtonActive: {
//     backgroundColor: COLORS.chili,
//     borderColor: COLORS.chili,
//   },
//   typeButtonText: { color: COLORS.stone, fontWeight: "700", fontSize: 12 },
//   typeButtonTextActive: { color: COLORS.paper },
//   categoryScroll: { marginBottom: 14, maxHeight: 43 },
//   categoryPill: {
//     paddingHorizontal: 14,
//     paddingVertical: 9,
//     borderRadius: 22,
//     backgroundColor: COLORS.white,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     marginRight: 8,
//   },
//   categoryPillActive: {
//     backgroundColor: COLORS.ink,
//     borderColor: COLORS.ink,
//   },
//   categoryText: { color: COLORS.stone, fontSize: 12, fontWeight: "700" },
//   categoryTextActive: { color: COLORS.paper },
//   menuRow: { justifyContent: "space-between", gap: 10, marginBottom: 10 },
//   menuCard: {
//     flex: 1,
//     backgroundColor: COLORS.white,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     borderRadius: 12,
//     padding: 10,
//     minWidth: 0,
//   },
//   menuCardDisabled: { opacity: 0.5 },
//   menuImage: {
//     width: "100%",
//     height: 105,
//     borderRadius: 8,
//     backgroundColor: COLORS.paperDim,
//     marginBottom: 9,
//   },
//   menuImagePlaceholder: {
//     width: "100%",
//     height: 105,
//     borderRadius: 8,
//     backgroundColor: COLORS.paperDim,
//     alignItems: "center",
//     justifyContent: "center",
//     marginBottom: 9,
//   },
//   placeholderIcon: { fontSize: 35 },
//   menuItemName: { color: COLORS.ink, fontWeight: "700", fontSize: 13 },
//   menuItemPrice: {
//     color: COLORS.herbDark,
//     fontSize: 17,
//     fontWeight: "900",
//     marginTop: 7,
//   },
//   helperText: { color: COLORS.stone, fontSize: 10, marginTop: 5 },
//   addingIndicator: { marginTop: 8 },
//   emptyMenu: { padding: 30, alignItems: "center" },
//   cartContainer: { flex: 1 },
//   cartTitle: {
//     color: COLORS.ink,
//     fontSize: 22,
//     fontWeight: "900",
//     marginBottom: 15,
//   },
//   emptyCart: { alignItems: "center", paddingVertical: 35 },
//   emptyCartIcon: { fontSize: 38, marginBottom: 8 },
//   cartItem: {
//     backgroundColor: COLORS.paperDim,
//     borderRadius: 9,
//     padding: 11,
//     marginBottom: 9,
//   },
//   cartItemHeader: {
//     flexDirection: "row",
//     alignItems: "flex-start",
//     justifyContent: "space-between",
//     gap: 8,
//   },
//   itemName: { color: COLORS.ink, fontWeight: "800", fontSize: 13 },
//   removeText: { color: COLORS.chili, fontSize: 18, fontWeight: "900" },
//   cartItemFooter: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     marginTop: 12,
//   },
//   quantityControls: { flexDirection: "row", alignItems: "center", gap: 10 },
//   quantityButton: {
//     width: 32,
//     height: 32,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     borderRadius: 7,
//     backgroundColor: COLORS.white,
//     alignItems: "center",
//     justifyContent: "center",
//   },
//   quantityButtonText: { color: COLORS.ink, fontSize: 20, fontWeight: "800" },
//   quantityText: { color: COLORS.ink, fontWeight: "800" },
//   itemTotal: { color: COLORS.ink, fontWeight: "900" },
//   notesContainer: { marginVertical: 12 },
//   notesInput: { minHeight: 70, textAlignVertical: "top" },
//   input: {
//     backgroundColor: COLORS.paper,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     borderRadius: 8,
//     color: COLORS.ink,
//     paddingHorizontal: 10,
//     paddingVertical: 10,
//     fontSize: 14,
//     minWidth: 0,
//   },
//   divider: {
//     borderTopWidth: 1,
//     borderColor: COLORS.line,
//     marginVertical: 12,
//   },
//   summaryRow: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     marginBottom: 8,
//     gap: 8,
//   },
//   bodyText: { color: COLORS.ink, fontSize: 13 },
//   bodyTextBold: { color: COLORS.ink, fontSize: 14, fontWeight: "900" },
//   discountText: { color: COLORS.herbDark, fontSize: 13 },
//   totalRow: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     marginVertical: 12,
//   },
//   totalLabel: { color: COLORS.ink, fontSize: 19, fontWeight: "900" },
//   totalValue: { color: COLORS.herbDark, fontSize: 22, fontWeight: "900" },
//   discountPanel: {
//     backgroundColor: COLORS.paperDim,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     borderRadius: 9,
//     padding: 11,
//     marginBottom: 12,
//   },
//   twoColumns: { flexDirection: "row", gap: 9, marginBottom: 9 },
//   smallLabel: {
//     color: COLORS.stone,
//     fontSize: 10,
//     fontWeight: "700",
//     marginBottom: 6,
//   },
//   receiptSettingsPanel: {
//     backgroundColor: COLORS.white,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     borderRadius: 9,
//     padding: 11,
//     marginBottom: 12,
//   },
//   printerRow: {
//     flexDirection: "row",
//     alignItems: "center",
//     gap: 9,
//     paddingVertical: 8,
//   },
//   printerDot: { width: 10, height: 10, borderRadius: 5 },
//   printerName: { color: COLORS.ink, fontWeight: "800", fontSize: 12 },
//   printerStatus: { color: COLORS.stone, fontSize: 10, marginTop: 2 },
//   manageText: { color: COLORS.chili, fontWeight: "800", fontSize: 11 },
//   paperButton: {
//     flex: 1,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     borderRadius: 7,
//     padding: 9,
//     alignItems: "center",
//   },
//   paperButtonActive: { backgroundColor: COLORS.herb, borderColor: COLORS.herb },
//   paperButtonText: { color: COLORS.ink, fontWeight: "800" },
//   switchRow: {
//     flexDirection: "row",
//     alignItems: "center",
//     justifyContent: "space-between",
//     paddingVertical: 8,
//   },
//   paymentPanel: {
//     backgroundColor: "#f7f2e8",
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     borderRadius: 9,
//     padding: 11,
//     marginBottom: 12,
//   },
//   paymentModes: { flexDirection: "row", gap: 6, marginBottom: 12 },
//   paymentMode: {
//     flex: 1,
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     backgroundColor: COLORS.white,
//     borderRadius: 8,
//     paddingVertical: 9,
//     alignItems: "center",
//   },
//   paymentModeActive: { backgroundColor: COLORS.herb, borderColor: COLORS.herb },
//   paymentModeText: { color: COLORS.stone, fontSize: 10, fontWeight: "800" },
//   paymentModeTextActive: { color: COLORS.paper },
//   actionButtons: { flexDirection: "row", gap: 8, marginTop: 10 },
//   primaryButton: {
//     backgroundColor: COLORS.chili,
//     paddingVertical: 13,
//     paddingHorizontal: 10,
//     borderRadius: 9,
//     alignItems: "center",
//     justifyContent: "center",
//   },
//   herbButton: {
//     backgroundColor: COLORS.herb,
//     paddingVertical: 13,
//     paddingHorizontal: 10,
//     borderRadius: 9,
//     alignItems: "center",
//     justifyContent: "center",
//   },
//   darkButton: {
//     backgroundColor: COLORS.ink,
//     paddingVertical: 12,
//     paddingHorizontal: 10,
//     borderRadius: 9,
//     alignItems: "center",
//     justifyContent: "center",
//   },
//   primaryButtonText: { color: COLORS.paper, fontWeight: "900", fontSize: 12 },
//   disabledButton: { opacity: 0.45 },
//   statusAction: {
//     padding: 12,
//     borderRadius: 8,
//     alignItems: "center",
//     marginTop: 10,
//   },
//   waitingAction: { backgroundColor: COLORS.mustard },
//   waitingText: { color: "#412402", fontWeight: "800" },
//   readyAction: { backgroundColor: COLORS.herb },
//   outlineButton: {
//     borderWidth: 1,
//     borderColor: COLORS.line,
//     backgroundColor: COLORS.white,
//     paddingVertical: 12,
//     paddingHorizontal: 10,
//     borderRadius: 8,
//     alignItems: "center",
//     justifyContent: "center",
//   },
//   outlineButtonText: { color: COLORS.ink, fontWeight: "800", fontSize: 12 },
//   fullWidth: { width: "100%", marginBottom: 9 },
//   errorText: { color: COLORS.chiliDark, fontSize: 11, marginTop: 8 },
//   drawerOverlay: {
//     flex: 1,
//     backgroundColor: "rgba(28,26,23,0.55)",
//     justifyContent: "flex-end",
//   },
//   drawer: {
//     backgroundColor: COLORS.white,
//     borderTopLeftRadius: 18,
//     borderTopRightRadius: 18,
//     padding: 16,
//     height: "90%",
//   },
//   drawerHeader: {
//     flexDirection: "row",
//     justifyContent: "space-between",
//     alignItems: "center",
//     marginBottom: 12,
//   },
//   drawerTitle: { color: COLORS.ink, fontSize: 22, fontWeight: "900" },
//   closeText: { color: COLORS.stone, fontSize: 23, fontWeight: "900" },
//   invoiceOverlay: {
//     flex: 1,
//     backgroundColor: "rgba(28,26,23,0.65)",
//     justifyContent: "center",
//     alignItems: "center",
//     padding: 12,
//   },
//   invoiceCard: {
//     width: "100%",
//     maxWidth: 520,
//     maxHeight: "95%",
//     backgroundColor: COLORS.white,
//     borderRadius: 13,
//     overflow: "hidden",
//   },
//   invoiceContent: { padding: 18 },
//   invoiceBusiness: { alignItems: "center", marginBottom: 12 },
//   invoiceBusinessName: { color: COLORS.ink, fontSize: 20, fontWeight: "900" },
//   invoiceMuted: { color: COLORS.stone, fontSize: 11, marginTop: 3 },
//   invoiceMutedRight: {
//     color: COLORS.stone,
//     fontSize: 10,
//     textAlign: "right",
//     marginTop: 5,
//   },
//   invoiceText: { color: COLORS.ink, fontSize: 12, flexShrink: 1 },
//   invoiceBold: { color: COLORS.ink, fontSize: 12, fontWeight: "900" },
//   invoiceItem: {
//     borderBottomWidth: 1,
//     borderColor: COLORS.line,
//     paddingVertical: 8,
//   },
//   thankYou: {
//     color: COLORS.stone,
//     textAlign: "center",
//     marginTop: 22,
//     fontSize: 13,
//   },
//   invoiceActions: {
//     padding: 12,
//     borderTopWidth: 1,
//     borderColor: COLORS.line,
//   },
//   confirmOverlay: {
//     flex: 1,
//     backgroundColor: "rgba(28,26,23,0.6)",
//     justifyContent: "center",
//     alignItems: "center",
//     padding: 18,
//   },
//   confirmCard: {
//     width: "100%",
//     maxWidth: 390,
//     backgroundColor: COLORS.white,
//     borderRadius: 13,
//     padding: 20,
//   },
//   confirmIcon: { fontSize: 35, textAlign: "center", marginBottom: 8 },
//   confirmTitle: {
//     color: COLORS.ink,
//     fontSize: 23,
//     fontWeight: "900",
//     textAlign: "center",
//   },
//   confirmText: {
//     color: COLORS.stone,
//     textAlign: "center",
//     lineHeight: 21,
//     marginTop: 10,
//     marginBottom: 20,
//     fontSize: 13,
//   },
// });
