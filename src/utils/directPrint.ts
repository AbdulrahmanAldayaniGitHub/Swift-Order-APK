// src/utils/directPrint.ts

import AsyncStorage from "@react-native-async-storage/async-storage";
import * as Print from "expo-print";
import { Alert, Platform } from "react-native";

type PrinterMode = "serial" | "bluetooth" | "system" | null;

type ReceiptItem = {
  name: string;
  quantity: number;
  price: number;
  subtotal: number;
  taxRate?: number;
  taxAmount?: number;
};

type ReceiptInvoice = {
  orderNumber: string;
  orderType: string;
  orderChannel?: string;
  table?: { tableName?: string } | null;
  createdAt?: string | Date;
  items: ReceiptItem[];
  gstEnabled?: boolean;
  subtotal: number;
  taxAmount?: number;
  discountAmount?: number;
  discountPercent?: number;
  totalAmount: number;
  cashAmount?: number;
  onlineAmount?: number;
  paidAmount?: number;
  balanceDue?: number;
  paymentStatus?: string;
  specialInstructions?: string;
};

type BusinessInfo = {
  businessName?: string;
  addressLine1?: string;
  city?: string;
  state?: string;
  pinCode?: string;
  phone?: string;
  gstin?: string;
  logoUrl?: string;
};

const LS_MODE = "printerMode";
const LS_BAUD = "printerBaud";
const LS_COLS = "printerCols";
const LS_CUT = "printerAutoCut";
const LS_BT_NAME = "printerBtName";
const LS_SYSTEM_PRINTER = "printerSystemName";

const clean = (value: unknown): string =>
  String(value ?? "").replace(/₹/g, "Rs.");

const money = (value: unknown): string =>
  `Rs.${(Number(value) || 0).toFixed(2)}`;

const escapeHtml = (value: unknown): string =>
  String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const RECEIPT_CHANNELS: Record<string, string> = {
  POS: "Direct POS",
  SWIGGY: "Swiggy",
  ZOMATO: "Zomato",
};

// --------------------------------------------------
// PRINTER SETTINGS
// --------------------------------------------------

export async function getPaperSize(): Promise<number> {
  const value = await AsyncStorage.getItem(LS_COLS);
  return Number(value) === 48 ? 80 : 58;
}

export async function setPaperSize(mm: number): Promise<void> {
  await AsyncStorage.setItem(LS_COLS, String(Number(mm) === 80 ? 48 : 32));
}

export async function getAutoCut(): Promise<boolean> {
  return (await AsyncStorage.getItem(LS_CUT)) === "1";
}

export async function setAutoCut(on: boolean): Promise<void> {
  await AsyncStorage.setItem(LS_CUT, on ? "1" : "0");
}

export async function getBaudRate(): Promise<number> {
  const value = await AsyncStorage.getItem(LS_BAUD);
  return Number(value) || 9600;
}

export async function setBaudRate(rate: number): Promise<void> {
  await AsyncStorage.setItem(LS_BAUD, String(Number(rate) || 9600));
}

export async function getPrinterMode(): Promise<PrinterMode> {
  return (await AsyncStorage.getItem(LS_MODE)) as PrinterMode;
}

export async function getSavedPrinterName(): Promise<string> {
  return (await AsyncStorage.getItem(LS_BT_NAME)) || "";
}

export async function getSystemPrinterName(): Promise<string> {
  return (await AsyncStorage.getItem(LS_SYSTEM_PRINTER)) || "";
}

export async function forgetPrinter(): Promise<void> {
  await AsyncStorage.multiRemove([LS_MODE, LS_BT_NAME, LS_SYSTEM_PRINTER]);
}

// --------------------------------------------------
// NATIVE PRINTER CONNECTION PLACEHOLDER
// --------------------------------------------------

// Web Serial, Web Bluetooth and QZ Tray cannot be used
// directly from a React Native Expo screen.

export function isDirectPrintSupported(): boolean {
  return false;
}

export async function connectPrinter(
  type: "serial" | "bluetooth" | "system",
  name = "",
): Promise<void> {
  if (Platform.OS === "web") {
    throw new Error(
      "Use the original web printing implementation in the browser.",
    );
  }

  throw new Error(
    `Native ${type} printer integration is not installed. ` +
      "Expo Print is available as a fallback.",
  );
}

export async function restorePrinter(): Promise<boolean> {
  return false;
}

export async function listSystemPrinters(): Promise<string[]> {
  return [];
}

// --------------------------------------------------
// THERMAL RECEIPT HTML
// --------------------------------------------------

export async function buildThermalReceiptHtml({
  invoice,
  business,
  logoUrl,
  paperMm,
}: {
  invoice: ReceiptInvoice;
  business: BusinessInfo;
  logoUrl?: string;
  paperMm?: number;
}): Promise<string> {
  const selectedPaper = paperMm ?? (await getPaperSize());
  const is80 = Number(selectedPaper) === 80;

  const rollMm = is80 ? 80 : 58;
  const printableMm = is80 ? 72 : 48;
  const baseFont = is80 ? 13 : 11;
  const smallFont = is80 ? 12 : 10;
  const bigFont = is80 ? 16 : 13;
  const sideMm = (rollMm - printableMm) / 2;

  const row = (label: unknown, value: unknown, className = "") =>
    `<div class="row ${className}">
      <span>${escapeHtml(label)}</span>
      <span>${escapeHtml(value)}</span>
    </div>`;

  const addressParts = [business?.city, business?.state, business?.pinCode]
    .filter(Boolean)
    .join(", ");

  const logo = logoUrl || business?.logoUrl;

  const header = `
    <div class="center">
      ${logo ? `<img class="logo" src="${escapeHtml(logo)}" />` : ""}
      <div class="big">
        ${escapeHtml(business?.businessName || "Restaurant POS")}
      </div>
      ${
        business?.addressLine1
          ? `<div class="small">${escapeHtml(business.addressLine1)}</div>`
          : ""
      }
      ${
        addressParts
          ? `<div class="small">${escapeHtml(addressParts)}</div>`
          : ""
      }
      ${
        business?.phone
          ? `<div class="small">Tel: ${escapeHtml(business.phone)}</div>`
          : ""
      }
      ${
        business?.gstin
          ? `<div class="small bold">GSTIN: ${escapeHtml(business.gstin)}</div>`
          : ""
      }
    </div>
    <div class="divider"></div>
  `;

  const info = `
    ${row("Order", invoice.orderNumber)}
    ${row("Type", invoice.orderType === "DINE_IN" ? "DINE IN" : "TAKEAWAY")}
    ${row(
      "Channel",
      RECEIPT_CHANNELS[invoice.orderChannel || "POS"] || "Direct POS",
    )}
    ${
      invoice.orderType === "DINE_IN" && invoice.table
        ? row("Table", invoice.table.tableName)
        : ""
    }
    <div class="small">
      ${escapeHtml(
        new Date(invoice.createdAt || Date.now()).toLocaleString("en-IN"),
      )}
    </div>
    <div class="divider"></div>
  `;

  const items = (invoice.items || [])
    .map(
      (item) => `
      <div class="item">
        <div class="bold">${escapeHtml(item.name)}</div>
        ${row(
          `${item.quantity} x ${money(item.price)}`,
          money(item.subtotal),
          "small",
        )}
        ${
          invoice.gstEnabled && Number(item.taxRate) > 0
            ? row(`GST ${item.taxRate}%`, `+${money(item.taxAmount)}`, "small")
            : ""
        }
      </div>
    `,
    )
    .join("");

  const totals = `
    <div class="divider"></div>
    ${row("Sub-total", money(invoice.subtotal))}
    ${
      invoice.gstEnabled && Number(invoice.taxAmount) > 0
        ? row("GST", money(invoice.taxAmount))
        : ""
    }
    ${
      Number(invoice.discountAmount) > 0
        ? row(
            `Discount ${
              Number(invoice.discountPercent) > 0
                ? `(${invoice.discountPercent}%)`
                : ""
            }`,
            `-${money(invoice.discountAmount)}`,
          )
        : ""
    }
    <div class="divider"></div>
    ${row("TOTAL", money(invoice.totalAmount), "big")}
    <div class="divider"></div>
    ${row("Cash", money(invoice.cashAmount))}
    ${row("Online", money(invoice.onlineAmount))}
    ${row("Paid", money(invoice.paidAmount))}
    ${row("Balance Due", money(invoice.balanceDue), "bold")}
    <div class="center bold">
      ${escapeHtml(String(invoice.paymentStatus || "").replace(/_/g, " "))}
    </div>
  `;

  const notes = invoice.specialInstructions
    ? `
      <div class="divider"></div>
      <div class="small">
        <b>Notes:</b> ${escapeHtml(invoice.specialInstructions)}
      </div>
    `
    : "";

  return `<!doctype html>
  <html>
    <head>
      <meta charset="utf-8" />
      <meta name="viewport" content="width=device-width, initial-scale=1" />
      <style>
        @page {
          size: ${rollMm}mm auto;
          margin: 0;
        }

        * {
          box-sizing: border-box;
          margin: 0;
          padding: 0;
        }

        html, body {
          width: ${rollMm}mm;
          background: #fff;
          color: #000;
        }

        body {
          font-family: "Courier New", monospace;
          font-size: ${baseFont}px;
          line-height: 1.35;
          padding: 3mm ${sideMm}mm 8mm;
        }

        .center { text-align: center; }
        .bold { font-weight: 700; }
        .small { font-size: ${smallFont}px; }
        .big {
          font-size: ${bigFont}px;
          font-weight: 700;
        }

        .divider {
          border-top: 1px dashed #000;
          margin: 5px 0;
        }

        .row {
          display: flex;
          justify-content: space-between;
          gap: 4px;
        }

        .row span:first-child {
          min-width: 0;
          overflow-wrap: anywhere;
        }

        .row span:last-child {
          text-align: right;
          white-space: nowrap;
        }

        .item { margin-bottom: 5px; }

        .logo {
          display: block;
          margin: 0 auto 4px;
          max-width: ${is80 ? 40 : 28}mm;
          max-height: ${is80 ? 20 : 14}mm;
          object-fit: contain;
        }
      </style>
    </head>
    <body>
      ${header}
      ${info}
      ${items}
      ${totals}
      ${notes}
      <div class="divider"></div>
      <div class="center small">
        Thank you for your purchase!
      </div>
    </body>
  </html>`;
}

// --------------------------------------------------
// RECEIPT PRINTING
// --------------------------------------------------

export async function printDirect(
  invoice: ReceiptInvoice,
  business: BusinessInfo,
  logoUrl?: string,
): Promise<boolean> {
  // Direct ESC/POS transport requires a native printer module.
  return false;
}

export async function printReceipt(
  invoice: ReceiptInvoice,
  business: BusinessInfo,
  logoUrl?: string,
): Promise<boolean> {
  try {
    const paperMm = await getPaperSize();

    const html = await buildThermalReceiptHtml({
      invoice,
      business,
      logoUrl,
      paperMm,
    });

    // Expo opens the platform print interface.
    await Print.printAsync({
      html,
    });

    return true;
  } catch (error) {
    console.error("Receipt printing failed:", error);

    Alert.alert(
      "Printing failed",
      error instanceof Error ? error.message : "Unable to print receipt.",
    );

    return false;
  }
}

// --------------------------------------------------
// PDF RECEIPT
// --------------------------------------------------

export async function printReceiptPdf(
  invoice: ReceiptInvoice,
  business: BusinessInfo,
  logoUrl?: string,
): Promise<string | null> {
  try {
    const html = await buildThermalReceiptHtml({
      invoice,
      business,
      logoUrl,
    });

    const result = await Print.printToFileAsync({ html });

    return result.uri;
  } catch (error) {
    console.error("PDF receipt generation failed:", error);
    return null;
  }
}
