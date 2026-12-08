// escposReceipt.ts
// SwiftOrders React Native thermal receipt.
// Formatting matched to the React JS buildReceiptBytes() layout.
// Uses the existing printerService.ts and escposLogo.ts.

import { logoToEscPosBytes } from "./escposLogo";
import { getAutoCut, getPaperSize, printBytes } from "./printerService";

export type ReceiptItem = {
  name: string;
  quantity: number;
  price: number;
  subtotal: number;
  taxRate?: number;
  taxAmount?: number;
};

export type ReceiptInvoice = {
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

export type ReceiptBusiness = {
  businessName?: string;
  addressLine1?: string;
  addressLine2?: string;
  city?: string;
  state?: string;
  pinCode?: string;
  phone?: string;
  gstin?: string;
  logoUrl?: string;
};

const ESC = 0x1b;
const GS = 0x1d;

const CHANNELS: Record<string, string> = {
  POS: "Direct POS",
  SWIGGY: "Swiggy",
  ZOMATO: "Zomato",
};

// --------------------------------------------------
// HELPERS
// --------------------------------------------------

const clean = (value: unknown): string =>
  String(value ?? "")
    .replace(/₹/g, "Rs.")
    .replace(/[^\x20-\x7E]/g, "");

const money = (value: unknown): string =>
  `Rs.${(Number(value) || 0).toFixed(2)}`;

function wrap(value: unknown, width: number): string[] {
  const words = clean(value).split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";

  for (const originalWord of words) {
    let word = originalWord;

    // Handle a single word longer than the printable width.
    while (word.length > width) {
      if (current) {
        lines.push(current);
        current = "";
      }

      lines.push(word.slice(0, width));
      word = word.slice(width);
    }

    if (!word) continue;

    const candidate = current ? `${current} ${word}` : word;

    if (candidate.length > width) {
      if (current) lines.push(current);
      current = word;
    } else {
      current = candidate;
    }
  }

  if (current) lines.push(current);

  return lines.length ? lines : [""];
}

function twoCol(left: unknown, right: unknown, cols: number): string {
  const l = clean(left);
  const r = clean(right);

  const spaces = cols - l.length - r.length;

  if (spaces >= 1) {
    return l + " ".repeat(spaces) + r;
  }

  const available = Math.max(0, cols - r.length - 1);

  return l.slice(0, available) + " " + r;
}

// --------------------------------------------------
// ESC/POS OUTPUT BUILDER
// --------------------------------------------------

class Out {
  private data: number[] = [];

  raw(...bytes: number[]) {
    this.data.push(...bytes);
    return this;
  }

  bytes(bytes: Uint8Array) {
    for (let i = 0; i < bytes.length; i++) {
      this.data.push(bytes[i]);
    }
    return this;
  }

  text(value: unknown) {
    const valueText = clean(value);

    for (let i = 0; i < valueText.length; i++) {
      this.data.push(valueText.charCodeAt(i));
    }

    return this;
  }

  line(value: unknown = "") {
    return this.text(value).raw(0x0a);
  }

  align(value: 0 | 1 | 2) {
    return this.raw(ESC, 0x61, value);
  }

  bold(enabled: boolean) {
    return this.raw(ESC, 0x45, enabled ? 1 : 0);
  }

  toBytes(): Uint8Array {
    return Uint8Array.from(this.data);
  }
}

// --------------------------------------------------
// RECEIPT FORMATTER
// --------------------------------------------------

export function buildReceiptBytes(
  invoice: ReceiptInvoice,
  business: ReceiptBusiness,
  opts: {
    cols: number;
    autoCut: boolean;
    logo?: Uint8Array | null;
  },
): Uint8Array {
  const { cols, autoCut, logo } = opts;

  const rule = "-".repeat(cols);
  const out = new Out();

  // Initialize printer.
  out.raw(ESC, 0x40);
  out.raw(ESC, 0x4d, 0x00);

  // ------------------------------------------------
  // BUSINESS LOGO
  // ------------------------------------------------

  if (logo && logo.length > 0) {
    out.bytes(logo);
  }

  // ------------------------------------------------
  // BUSINESS HEADER
  // ------------------------------------------------

  out.align(1).bold(true);

  wrap(business.businessName || "Restaurant POS", cols).forEach((line) =>
    out.line(line),
  );

  out.bold(false);

  const address = [business.addressLine1, business.addressLine2]
    .filter(Boolean)
    .join(", ");

  const cityLine = [business.city, business.state, business.pinCode]
    .filter(Boolean)
    .join(", ");

  if (address) {
    wrap(address, cols).forEach((line) => out.line(line));
  }

  if (cityLine) {
    wrap(cityLine, cols).forEach((line) => out.line(line));
  }

  if (business.phone) {
    out.line(`Tel: ${business.phone}`);
  }

  if (business.gstin) {
    out.bold(true).line(`GSTIN: ${business.gstin}`).bold(false);
  }

  // ------------------------------------------------
  // ORDER INFORMATION
  // ------------------------------------------------

  out.align(0).line(rule);

  out.line(twoCol("Order", invoice.orderNumber, cols));

  out.line(
    twoCol(
      "Type",
      invoice.orderType === "DINE_IN" ? "DINE IN" : "TAKEAWAY",
      cols,
    ),
  );

  out.line(
    twoCol(
      "Channel",
      CHANNELS[invoice.orderChannel || "POS"] || "Direct POS",
      cols,
    ),
  );

  if (invoice.orderType === "DINE_IN" && invoice.table?.tableName) {
    out.line(twoCol("Table", invoice.table.tableName, cols));
  }

  out.line(new Date(invoice.createdAt || Date.now()).toLocaleString("en-IN"));

  out.line(rule);

  // ------------------------------------------------
  // ITEMS
  // ------------------------------------------------

  for (const item of invoice.items || []) {
    // Item name on its own bold line, like React JS.
    out.bold(true);

    wrap(item.name, cols).forEach((line) => {
      out.line(line);
    });

    out.bold(false);

    // Quantity and unit price on left.
    // Item subtotal on right.
    out.line(
      twoCol(
        `${item.quantity} x ${money(item.price)}`,
        money(item.subtotal),
        cols,
      ),
    );

    // Item GST.
    if (invoice.gstEnabled && Number(item.taxRate) > 0) {
      out.line(
        twoCol(`GST ${item.taxRate}%`, `+${money(item.taxAmount)}`, cols),
      );
    }
  }

  // ------------------------------------------------
  // TOTALS
  // ------------------------------------------------

  out.line(rule);

  out.line(twoCol("Sub-total", money(invoice.subtotal), cols));

  if (invoice.gstEnabled && Number(invoice.taxAmount) > 0) {
    out.line(twoCol("GST", money(invoice.taxAmount), cols));
  }

  if (Number(invoice.discountAmount) > 0) {
    const discountLabel =
      Number(invoice.discountPercent) > 0
        ? `Discount (${invoice.discountPercent}%)`
        : "Discount";

    out.line(twoCol(discountLabel, `-${money(invoice.discountAmount)}`, cols));
  }

  out.line(rule);

  // Bold total, matching React JS receipt.
  out.bold(true);

  out.line(twoCol("TOTAL", money(invoice.totalAmount), cols));

  out.bold(false);

  out.line(rule);

  // ------------------------------------------------
  // PAYMENT DETAILS
  // ------------------------------------------------

  out.line(twoCol("Cash", money(invoice.cashAmount), cols));

  out.line(twoCol("Online", money(invoice.onlineAmount), cols));

  out.line(twoCol("Paid", money(invoice.paidAmount), cols));

  out.bold(true);

  out.line(twoCol("Balance Due", money(invoice.balanceDue), cols));

  out.bold(false);

  // Payment status centered.
  out
    .align(1)
    .line(String(invoice.paymentStatus || "").replace(/_/g, " "))
    .align(0);

  // ------------------------------------------------
  // SPECIAL INSTRUCTIONS
  // ------------------------------------------------

  if (invoice.specialInstructions) {
    out.line(rule);
    out.line(`Notes: ${clean(invoice.specialInstructions)}`);

    // Wrap long instructions.
    const noteLines = wrap(invoice.specialInstructions, cols - 7);

    // Replace the first line with the prefixed Notes line.
    if (noteLines.length > 1) {
      noteLines.slice(1).forEach((line) => {
        out.line(line);
      });
    }
  }

  // ------------------------------------------------
  // FOOTER
  // ------------------------------------------------

  out.line(rule);

  out.align(1).line("Thank you for your purchase!").align(0);

  // Feed paper.
  out.raw(0x0a, 0x0a, 0x0a, 0x0a);

  // Optional auto-cut.
  if (autoCut) {
    out.raw(GS, 0x56, 0x00);
  }

  return out.toBytes();
}

// --------------------------------------------------
// PRINT INVOICE THROUGH EXISTING BLUETOOTH SERVICE
// --------------------------------------------------

export async function printInvoice(
  invoice: ReceiptInvoice,
  business: ReceiptBusiness,
  logoUrl?: string | null,
): Promise<void> {
  const paper = await getPaperSize();
  const autoCut = await getAutoCut();

  const cols = paper === 80 ? 48 : 32;

  let logo: Uint8Array | null = null;

  try {
    logo = await logoToEscPosBytes(logoUrl || business.logoUrl, {
      paperMm: paper,
      maxWidthDots: paper === 80 ? 320 : 240,
      maxHeightDots: 120,
      threshold: 160,
    });
  } catch (error) {
    console.warn("Receipt logo skipped:", error);
  }

  const receiptBytes = buildReceiptBytes(invoice, business, {
    cols,
    autoCut,
    logo,
  });

  await printBytes(receiptBytes);
}

// --------------------------------------------------
// RECEIPT SETTINGS → TEST PRINT
// --------------------------------------------------

export async function printSampleReceipt(): Promise<void> {
  await printInvoice(
    {
      orderNumber: "TEST-001",
      orderType: "TAKEAWAY",
      orderChannel: "POS",
      createdAt: new Date(),

      items: [
        {
          name: "Chicken Burger",
          quantity: 2,
          price: 100,
          subtotal: 200,
        },
        {
          name: "French Fries Large",
          quantity: 1,
          price: 80,
          subtotal: 80,
        },
      ],

      subtotal: 280,
      discountAmount: 0,
      totalAmount: 280,

      cashAmount: 280,
      onlineAmount: 0,
      paidAmount: 280,
      balanceDue: 0,

      paymentStatus: "PAID",
    },
    {
      businessName: "SwiftOrders",
      addressLine1: "Restaurant Address",
      phone: "",
    },
  );
}

// // escposReceipt.ts  (keep next to printerService.ts)
// import { logoToEscPosBytes } from "./escposLogo";
// import { getAutoCut, getPaperSize, printBytes } from "./printerService";

// export type ReceiptItem = {
//   name: string;
//   quantity: number;
//   price: number;
//   subtotal: number;
//   taxRate?: number;
//   taxAmount?: number;
// };

// export type ReceiptInvoice = {
//   orderNumber: string;
//   orderType: string;
//   orderChannel?: string;
//   table?: { tableName?: string } | null;
//   createdAt?: string | Date;
//   items: ReceiptItem[];
//   gstEnabled?: boolean;
//   subtotal: number;
//   taxAmount?: number;
//   discountAmount?: number;
//   discountPercent?: number;
//   totalAmount: number;
//   cashAmount?: number;
//   onlineAmount?: number;
//   paidAmount?: number;
//   balanceDue?: number;
//   paymentStatus?: string;
//   specialInstructions?: string;
// };

// export type ReceiptBusiness = {
//   businessName?: string;
//   addressLine1?: string;
//   addressLine2?: string;
//   city?: string;
//   state?: string;
//   pinCode?: string;
//   phone?: string;
//   gstin?: string;
// };

// const CHANNELS: Record<string, string> = {
//   POS: "Direct POS",
//   SWIGGY: "Swiggy",
//   ZOMATO: "Zomato",
// };

// // Thermal printers can't print the rupee glyph or emoji.
// const clean = (t: unknown) =>
//   String(t ?? "")
//     .replace(/₹/g, "Rs.")
//     .replace(/[^\x20-\x7E]/g, "");

// const money = (n: unknown) => `Rs.${(Number(n) || 0).toFixed(2)}`;

// function wrap(text: string, width: number): string[] {
//   const words = clean(text).split(/\s+/).filter(Boolean);
//   const lines: string[] = [];
//   let cur = "";
//   for (const w of words) {
//     let word = w;
//     while (word.length > width) {
//       if (cur) {
//         lines.push(cur);
//         cur = "";
//       }
//       lines.push(word.slice(0, width));
//       word = word.slice(width);
//     }
//     if ((cur + " " + word).trim().length > width) {
//       lines.push(cur);
//       cur = word;
//     } else {
//       cur = (cur + " " + word).trim();
//     }
//   }
//   if (cur) lines.push(cur);
//   return lines;
// }

// class Out {
//   private a: number[] = [];

//   raw(...b: number[]) {
//     for (const x of b) this.a.push(x);
//     return this;
//   }
//   bytes(u: Uint8Array) {
//     for (let i = 0; i < u.length; i++) this.a.push(u[i]);
//     return this;
//   }
//   text(s: string) {
//     const c = clean(s);
//     for (let i = 0; i < c.length; i++) this.a.push(c.charCodeAt(i));
//     return this;
//   }
//   line(s = "") {
//     return this.text(s).raw(0x0a);
//   }
//   align(n: 0 | 1 | 2) {
//     return this.raw(0x1b, 0x61, n);
//   }
//   bold(on: boolean) {
//     return this.raw(0x1b, 0x45, on ? 1 : 0);
//   }
//   size(n: number) {
//     return this.raw(0x1d, 0x21, n);
//   }
//   toBytes() {
//     return Uint8Array.from(this.a);
//   }
// }

// function twoCol(left: string, right: string, cols: number) {
//   const l = clean(left);
//   const r = clean(right);
//   if (l.length + r.length + 1 > cols) {
//     return l.slice(0, Math.max(0, cols - r.length - 1)) + " " + r;
//   }
//   return l + " ".repeat(cols - l.length - r.length) + r;
// }

// export function buildReceiptBytes(
//   invoice: ReceiptInvoice,
//   business: ReceiptBusiness,
//   opts: { cols: number; autoCut: boolean; logo?: Uint8Array | null },
// ): Uint8Array {
//   const { cols, autoCut, logo } = opts;
//   const rule = "-".repeat(cols);
//   const o = new Out();

//   o.raw(0x1b, 0x40); // init

//   // ---------- header ----------
//   if (logo) o.bytes(logo);

//   o.align(1).bold(true).size(0x11);
//   const nameLines = wrap(
//     business.businessName || "Restaurant POS",
//     Math.floor(cols / 2),
//   );
//   nameLines.forEach((l) => o.line(l));
//   o.size(0x00).bold(false);

//   const addr = [business.addressLine1, business.addressLine2]
//     .filter(Boolean)
//     .join(", ");
//   const cityLine = [business.city, business.state, business.pinCode]
//     .filter(Boolean)
//     .join(", ");
//   if (addr) wrap(addr, cols).forEach((l) => o.line(l));
//   if (cityLine) wrap(cityLine, cols).forEach((l) => o.line(l));
//   if (business.phone) o.line(`Tel: ${business.phone}`);
//   if (business.gstin) o.bold(true).line(`GSTIN: ${business.gstin}`).bold(false);

//   o.align(0).line(rule);

//   // ---------- order info ----------
//   o.line(twoCol("Order", invoice.orderNumber, cols));
//   o.line(
//     twoCol(
//       "Type",
//       invoice.orderType === "DINE_IN" ? "DINE IN" : "TAKEAWAY",
//       cols,
//     ),
//   );
//   o.line(
//     twoCol(
//       "Channel",
//       CHANNELS[invoice.orderChannel || "POS"] || "Direct POS",
//       cols,
//     ),
//   );
//   if (invoice.orderType === "DINE_IN" && invoice.table?.tableName) {
//     o.line(twoCol("Table", invoice.table.tableName, cols));
//   }
//   o.line(new Date(invoice.createdAt || Date.now()).toLocaleString("en-IN"));
//   o.line(rule);

//   // ---------- items ----------
//   for (const item of invoice.items) {
//     const amount = money(item.subtotal);
//     const lines = wrap(item.name, cols - amount.length - 1);
//     o.bold(true)
//       .line(twoCol(lines[0] || "", amount, cols))
//       .bold(false);
//     lines.slice(1).forEach((l) => o.line(l));
//     o.line(`  ${item.quantity} x ${money(item.price)}`);
//     if (invoice.gstEnabled && Number(item.taxRate) > 0) {
//       o.line(`  GST ${item.taxRate}%  +${money(item.taxAmount)}`);
//     }
//   }
//   o.line(rule);

//   // ---------- totals ----------
//   o.line(twoCol("Sub-total", money(invoice.subtotal), cols));
//   if (invoice.gstEnabled && Number(invoice.taxAmount) > 0) {
//     o.line(twoCol("GST", money(invoice.taxAmount), cols));
//   }
//   if (Number(invoice.discountAmount) > 0) {
//     const label =
//       Number(invoice.discountPercent) > 0
//         ? `Discount (${invoice.discountPercent}%)`
//         : "Discount";
//     o.line(twoCol(label, "-" + money(invoice.discountAmount), cols));
//   }

//   const totalText = money(invoice.totalAmount);
//   if ("TOTAL".length + totalText.length + 1 <= Math.floor(cols / 2)) {
//     o.bold(true)
//       .size(0x11)
//       .line(twoCol("TOTAL", totalText, Math.floor(cols / 2)));
//     o.size(0x00).bold(false);
//   } else {
//     o.bold(true)
//       .line(twoCol("TOTAL", totalText, cols))
//       .bold(false);
//   }
//   o.line(rule);

//   // ---------- payment ----------
//   o.line(twoCol("Cash", money(invoice.cashAmount), cols));
//   o.line(twoCol("Online", money(invoice.onlineAmount), cols));
//   o.line(twoCol("Paid", money(invoice.paidAmount), cols));
//   o.bold(true)
//     .line(twoCol("Balance Due", money(invoice.balanceDue), cols))
//     .bold(false);
//   o.align(1)
//     .bold(true)
//     .line(String(invoice.paymentStatus || "").replace(/_/g, " "))
//     .bold(false)
//     .align(0);

//   if (invoice.specialInstructions) {
//     o.line(rule).line("Notes:");
//     wrap(invoice.specialInstructions, cols).forEach((l) => o.line(l));
//   }

//   o.line(rule);
//   o.align(1).line("Thank you for your purchase!");
//   o.raw(0x0a, 0x0a, 0x0a, 0x0a);
//   if (autoCut) o.raw(0x1d, 0x56, 0x00);

//   return o.toBytes();
// }

// /** Print an invoice over Bluetooth using the saved paper size / auto-cut. */
// export async function printInvoice(
//   invoice: ReceiptInvoice,
//   business: ReceiptBusiness,
//   logoUrl?: string | null,
// ) {
//   const paper = await getPaperSize();
//   const cut = await getAutoCut();
//   const cols = paper === 80 ? 48 : 32;

//   // Logo is optional: any failure just skips it.
//   const logo = logoUrl
//     ? await logoToEscPosBytes(logoUrl, { paperMm: paper })
//     : null;

//   await printBytes(
//     buildReceiptBytes(invoice, business, { cols, autoCut: cut, logo }),
//   );
// }

// /** Receipt Settings → Test Print */
// export async function printSampleReceipt() {
//   await printInvoice(
//     {
//       orderNumber: "TEST-001",
//       orderType: "TAKEAWAY",
//       orderChannel: "POS",
//       createdAt: new Date(),
//       items: [
//         { name: "Burger", quantity: 2, price: 100, subtotal: 200 },
//         { name: "French Fries Large", quantity: 1, price: 80, subtotal: 80 },
//       ],
//       subtotal: 280,
//       discountAmount: 0,
//       totalAmount: 280,
//       cashAmount: 280,
//       onlineAmount: 0,
//       paidAmount: 280,
//       balanceDue: 0,
//       paymentStatus: "PAID",
//     },
//     { businessName: "SwiftOrder" },
//   );
// }
