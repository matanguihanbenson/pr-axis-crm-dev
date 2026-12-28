import "server-only";

import { readFileSync } from "node:fs";
import path from "node:path";
import PDFDocument from "pdfkit";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { OutboundAttachment } from "@/lib/mail/outbound";
import { getCustomerInvoice } from "@/lib/db/customer-invoices";
import { getContactStatement } from "@/lib/db/contact-statements";
import { CONTACT_STATEMENT, type ContactStatement } from "@/lib/contact-statement";
import type { Result } from "@/lib/db/result";
import type { Tenant } from "@/lib/db/types";
import { AppError } from "@/lib/errors";
import { invoiceSheet } from "@/lib/invoice-sheet";
import {
  INVOICE_EMPTY,
  INVOICE_SHEET,
  type CustomerInvoiceState,
} from "@/lib/invoice-words";
import { defaultMode, defaultTheme, themes, type ModeId, type ThemeId } from "@/lib/themes";
import type { QuoteLineView } from "@/lib/quotes-words";
import { formatDate } from "@/lib/utils/format";
import { MONTH_PAGE, monthPageLines, monthPageMoney, type MonthPageFacts } from "@/lib/month-page";
import type { TaxPackFacts } from "@/lib/tax-pack";
import {
  YEAR_PAGE,
  yearPageClientLines,
  yearPageLines,
  type YearPageFacts,
} from "@/lib/year-page";

/**
 * The invoice as a PDF. It draws the same facts as the invoice page and the
 * public sheet, in the business's theme palette and the app's SF UI Text
 * family. A row may continue on the next page, so a long description or a
 * long invoice grows pages instead of clipping text.
 */

export const PDF_ATTACHMENT_TYPE = "application/pdf";
export const INVOICE_PDF_RADIUS = 4;
export const INVOICE_PDF_FILENAME_MAX = 120;

const FONT_FILES = {
  regular: "SFUIText-Regular.otf",
  medium: "SFUIText-Medium.otf",
  semibold: "SFUIText-Semibold.otf",
} as const;
type FontKey = keyof typeof FONT_FILES;

let fontCache: Record<FontKey, Buffer> | null = null;
function fonts(): Record<FontKey, Buffer> {
  if (!fontCache) {
    const dir = path.join(process.cwd(), "app", "fonts");
    fontCache = {
      regular: readFileSync(path.join(dir, FONT_FILES.regular)),
      medium: readFileSync(path.join(dir, FONT_FILES.medium)),
      semibold: readFileSync(path.join(dir, FONT_FILES.semibold)),
    };
  }
  return fontCache;
}

export type InvoicePdfBrand = {
  businessName: string;
  logoUrl: string | null;
  theme?: ThemeId | null;
  mode?: ModeId | null;
};

export type InvoicePdfSource = {
  number: string;
  customerName: string | null;
  companyName?: string | null;
  issueDate: string;
  dueDate: string;
  currency: string;
  note: string | null;
  state: CustomerInvoiceState;
  totalCents: number;
  paidCents: number;
  owedCents: number;
  lines: QuoteLineView[];
};

export type InvoicePdfFacts = {
  businessName: string;
  number: string;
  recipientName: string | null;
  companyName: string | null;
  issueDateWords: string;
  dueDateWords: string;
  lines: Array<{
    id: string;
    description: string;
    quantityWords: string;
    unitPriceWords: string;
    amountWords: string;
  }>;
  totalWords: string;
  paidWords: string;
  owedWords: string;
  note: string | null;
  message: string;
  theme: ThemeId;
  mode: ModeId;
  logo: Uint8Array | null;
};

function chosenTheme(theme: ThemeId | null | undefined): ThemeId {
  return theme && theme in themes ? theme : defaultTheme;
}

function chosenMode(mode: ModeId | null | undefined): ModeId {
  return mode === "light" || mode === "dark" ? mode : defaultMode;
}

export function invoicePdfFacts(
  source: InvoicePdfSource,
  brand: InvoicePdfBrand,
  logo: Uint8Array | null = null,
): InvoicePdfFacts {
  const sheet = invoiceSheet({
    state: source.state === "paid" ? "paid" : "open",
    number: source.number,
    businessName: brand.businessName,
    logoUrl: brand.logoUrl,
    paymentInstructions: null,
    personName: source.customerName,
    issueDate: source.issueDate,
    dueDate: source.dueDate,
    currency: source.currency,
    note: source.note,
    timeZone: null,
    totalCents: source.totalCents,
    paidCents: source.paidCents,
    owedCents: source.owedCents,
    payments: [],
    lines: source.lines,
  });
  if (!sheet) throw new Error("invoice facts are incomplete");

  return {
    businessName: sheet.businessName,
    number: sheet.number,
    recipientName: sheet.personName,
    companyName: source.companyName ?? null,
    issueDateWords: sheet.issueDateWords,
    dueDateWords: sheet.dueDateWords,
    lines: sheet.lines.map((line) => ({
      id: line.id,
      description: line.description,
      quantityWords: line.quantityWords,
      unitPriceWords: line.unitPriceWords,
      amountWords: line.amountWords,
    })),
    totalWords: sheet.totalWords,
    paidWords: sheet.paidWords,
    owedWords: sheet.owedWords,
    note: sheet.note,
    message: sheet.message,
    theme: chosenTheme(brand.theme),
    mode: chosenMode(brand.mode),
    logo,
  };
}

/** A filename that names both the invoice and the customer, without header hazards. */
export function invoicePdfFilename(number: string, customerName: string | null): string {
  const part = (value: string) =>
    value
      .normalize("NFKD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^A-Za-z0-9._-]+/g, "-")
      .replace(/-+/g, "-")
      .replace(/^[-_.]+|[-_.]+$/g, "")
      .slice(0, 60);
  const invoicePart = part(number) || "invoice";
  const customerPart = part(customerName ?? "") || "customer";
  const stem = `${invoicePart}-${customerPart}`.slice(0, INVOICE_PDF_FILENAME_MAX - 4);
  return `${stem}.pdf`;
}

const MAX_LOGO_BYTES = 2 * 1024 * 1024;

function isPng(bytes: Uint8Array): boolean {
  return (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  );
}

function isJpeg(bytes: Uint8Array): boolean {
  return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

/**
 * Fetch the business logo for the PDF. A missing, slow, oversized or broken
 * logo is no logo: the invoice still draws without it.
 */
export async function loadInvoiceLogo(
  logoUrl: string | null,
  fetcher: typeof fetch = fetch,
): Promise<Buffer | null> {
  if (!logoUrl) return null;
  const trimmed = logoUrl.trim();
  if (!trimmed) return null;

  const dataUrl = /^data:image\/(png|jpeg);base64,/i.test(trimmed);
  if (!dataUrl) {
    let url: URL;
    try {
      url = new URL(trimmed);
    } catch {
      return null;
    }
    if (url.protocol !== "https:" && url.protocol !== "http:") return null;
  }

  try {
    const response = await fetcher(trimmed, {
      signal: AbortSignal.timeout(5000),
      redirect: "follow",
    });
    if (!response.ok) return null;
    if (!dataUrl) {
      const type = (response.headers.get("content-type") ?? "").toLowerCase();
      if (!type.startsWith("image/png") && !type.startsWith("image/jpeg")) return null;
    }
    const declared = Number(response.headers.get("content-length") ?? 0);
    if (Number.isFinite(declared) && declared > MAX_LOGO_BYTES) return null;
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.byteLength === 0 || bytes.byteLength > MAX_LOGO_BYTES) return null;
    if (!isPng(bytes) && !isJpeg(bytes)) return null;
    return bytes;
  } catch {
    return null;
  }
}

type Palette = {
  bg: string;
  surface: string;
  raised: string;
  hairline: string;
  text: string;
  muted: string;
  accent: string;
};

function hexToRgb(hex: string): [number, number, number] {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return [0, 0, 0];
  const value = Number.parseInt(match[1] ?? "0", 16);
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function colorOn(value: string, under: string): string {
  const rgba = /^rgba?\(([^)]+)\)$/i.exec(value.trim());
  if (!rgba || !rgba[1]) return value;
  const parts = rgba[1].split(",").map((part) => Number(part.trim()));
  if (parts.length < 3 || parts.some((part) => !Number.isFinite(part))) return under;
  const alpha = parts.length >= 4 ? Math.max(0, Math.min(1, parts[3] ?? 1)) : 1;
  const base = hexToRgb(under);
  const mixed = [0, 1, 2].map((index) => {
    const top = Math.max(0, Math.min(255, parts[index] ?? 0));
    const below = base[index] ?? 0;
    return Math.round(top * alpha + below * (1 - alpha));
  });
  return `#${mixed.map((part) => part.toString(16).padStart(2, "0")).join("")}`;
}

function paletteFor(theme: ThemeId, mode: ModeId): Palette {
  const variant = themes[theme][mode];
  return {
    ...variant,
    hairline: colorOn(variant.hairline, variant.raised),
  };
}

const PAGE_W = 595.28;
const PAGE_H = 841.89;
const CARD_X = 40;
const CARD_Y = 40;
const CARD_W = PAGE_W - CARD_X * 2;
const CARD_H = PAGE_H - CARD_Y * 2;
const PAD = 28;
const X = CARD_X + PAD;
const W = CARD_W - PAD * 2;
const TOP = CARD_Y + 24;
const BOTTOM = PAGE_H - CARD_Y - 46;
const FOOTER_Y = PAGE_H - CARD_Y - 27;

const COLUMNS = {
  desc: { x: X, w: 212 },
  qty: { x: X + 212, w: 54 },
  unit: { x: X + 266, w: 84 },
  amount: { x: X + 350, w: W - 350 },
} as const;

/** Split text into lines that fit a width, breaking an oversized word by character. */
function wrapLines(
  doc: PDFKit.PDFDocument,
  text: string,
  width: number,
  font: FontKey,
  size: number,
): string[] {
  doc.font(font).fontSize(size);
  const paragraphs = String(text ?? "")
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .split("\n");
  const out: string[] = [];

  for (const paragraph of paragraphs) {
    const words = paragraph.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      out.push("");
      continue;
    }
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (doc.widthOfString(candidate) <= width) {
        current = candidate;
        continue;
      }
      if (current) {
        out.push(current);
        current = "";
      }
      if (doc.widthOfString(word) <= width) {
        current = word;
        continue;
      }
      let piece = "";
      for (const character of word) {
        const next = piece + character;
        if (piece && doc.widthOfString(next) > width) {
          out.push(piece);
          piece = character;
        } else {
          piece = next;
        }
      }
      current = piece;
    }
    if (current) out.push(current);
  }

  return out.length > 0 ? out : [""];
}

function drawLines(
  doc: PDFKit.PDFDocument,
  lines: string[],
  x: number,
  y: number,
  font: FontKey,
  size: number,
  color: string,
  lineHeight: number,
  align: "left" | "right" = "left",
  boxWidth = 0,
): void {
  doc.font(font).fontSize(size).fillColor(color);
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    const drawX = align === "right" ? x + boxWidth - doc.widthOfString(line) : x;
    doc.text(line, drawX, y + index * lineHeight, { lineBreak: false });
  }
}

function roundedCard(doc: PDFKit.PDFDocument, palette: Palette): void {
  doc.rect(0, 0, PAGE_W, PAGE_H).fill(palette.bg);
  doc
    .roundedRect(CARD_X, CARD_Y, CARD_W, CARD_H, INVOICE_PDF_RADIUS)
    .lineWidth(0.75)
    .fillAndStroke(palette.raised, palette.hairline);
}

function drawHairline(doc: PDFKit.PDFDocument, palette: Palette, y: number): void {
  doc
    .moveTo(X, y)
    .lineTo(X + W, y)
    .lineWidth(0.6)
    .strokeColor(palette.hairline)
    .stroke();
}

/** Draw one invoice PDF in the given business palette. */
export function buildInvoicePdf(facts: InvoicePdfFacts): Promise<Buffer> {
  const palette = paletteFor(facts.theme, facts.mode);
  const loadedFonts = fonts();

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 0,
      bufferPages: true,
      compress: true,
      info: {
        Title: `${facts.businessName} invoice ${facts.number}`,
        Author: facts.businessName,
        Subject: `Invoice ${facts.number}`,
        Creator: "pr-axis",
      },
    });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    try {
      doc.registerFont("regular", loadedFonts.regular);
      doc.registerFont("medium", loadedFonts.medium);
      doc.registerFont("semibold", loadedFonts.semibold);

      let y = TOP;
      let pages = 1;

      const drawRunningHeader = () => {
        doc.rect(X, TOP, 28, 3).fill(palette.accent);
        const heading = `${facts.businessName} · Invoice ${facts.number} (continued)`;
        const lines = wrapLines(doc, heading, W, "medium", 9);
        drawLines(doc, lines, X, TOP + 12, "medium", 9, palette.muted, 13);
        y = TOP + 12 + lines.length * 13 + 10;
      };

      const drawTableHeader = () => {
        doc.font("medium").fontSize(8.5).fillColor(palette.muted);
        drawLines(doc, wrapLines(doc, INVOICE_SHEET.work, COLUMNS.desc.w, "medium", 8.5), COLUMNS.desc.x, y, "medium", 8.5, palette.muted, 12);
        drawLines(doc, wrapLines(doc, INVOICE_SHEET.quantity, COLUMNS.qty.w, "medium", 8.5), COLUMNS.qty.x, y, "medium", 8.5, palette.muted, 12, "right", COLUMNS.qty.w);
        drawLines(doc, wrapLines(doc, INVOICE_SHEET.unitPrice, COLUMNS.unit.w, "medium", 8.5), COLUMNS.unit.x, y, "medium", 8.5, palette.muted, 12, "right", COLUMNS.unit.w);
        drawLines(doc, wrapLines(doc, INVOICE_SHEET.amount, COLUMNS.amount.w, "medium", 8.5), COLUMNS.amount.x, y, "medium", 8.5, palette.muted, 12, "right", COLUMNS.amount.w);
        y += 16;
        drawHairline(doc, palette, y);
        y += 7;
      };

      const pageBreak = (withTableHeader = false) => {
        doc.addPage();
        pages += 1;
        roundedCard(doc, palette);
        drawRunningHeader();
        if (withTableHeader) drawTableHeader();
      };

      const drawFirstHeader = () => {
        roundedCard(doc, palette);
        doc.rect(X, TOP, 28, 3).fill(palette.accent);
        let cursor = TOP + 14;

        let logoW = 0;
        let logoH = 0;
        if (facts.logo) {
          try {
            const imageBytes = Buffer.from(facts.logo);
            const image = (
              doc as unknown as {
                openImage(src: Buffer): { width: number; height: number };
              }
            ).openImage(imageBytes);
            if (image.width > 0 && image.height > 0) {
              const scale = Math.min(96 / image.width, 42 / image.height);
              logoW = image.width * scale;
              logoH = image.height * scale;
              doc.image(imageBytes, X + W - logoW, cursor, { width: logoW, height: logoH });
            }
          } catch {
            logoW = 0;
            logoH = 0;
          }
        }

        const nameWidth = W - (logoW > 0 ? logoW + 16 : 0);
        const nameLines = wrapLines(doc, facts.businessName, nameWidth, "semibold", 20);
        drawLines(doc, nameLines, X, cursor, "semibold", 20, palette.text, 24);
        const nameEnd = cursor + nameLines.length * 24;
        const logoEnd = logoW > 0 ? cursor + logoH : cursor;
        cursor = Math.max(nameEnd, logoEnd) + 2;

        const intro = `An invoice for ${facts.recipientName ?? "you"}.`;
        const introLines = wrapLines(doc, intro, W, "regular", 10.5);
        drawLines(doc, introLines, X, cursor, "regular", 10.5, palette.muted, 14);
        cursor += introLines.length * 14 + 6;

        drawLines(doc, [facts.number], X, cursor, "medium", 11, palette.text, 15);
        cursor += 19;

        const customerParts = [
          facts.recipientName,
          facts.companyName && facts.companyName !== facts.recipientName ? facts.companyName : null,
        ].filter((part): part is string => Boolean(part));
        const customer = customerParts.join("\n") || "Not named";
        const details = [
          { label: INVOICE_SHEET.customer, value: customer, x: X, w: 210 },
          { label: INVOICE_SHEET.issueDay, value: facts.issueDateWords, x: X + 220, w: 112 },
          { label: INVOICE_SHEET.dueDay, value: facts.dueDateWords, x: X + 342, w: W - 342 },
        ];

        doc.font("medium").fontSize(8.5).fillColor(palette.muted);
        for (const detail of details) {
          doc.text(detail.label, detail.x, cursor, { lineBreak: false });
        }
        const valueTop = cursor + 14;
        let detailLines = 1;
        for (const detail of details) {
          const lines = wrapLines(doc, detail.value, detail.w, "regular", 10.5);
          detailLines = Math.max(detailLines, lines.length);
          drawLines(doc, lines, detail.x, valueTop, "regular", 10.5, palette.text, 14);
        }
        cursor = valueTop + detailLines * 14 + 10;
        drawHairline(doc, palette, cursor);
        y = cursor + 10;
        drawTableHeader();
      };

      const drawWrappedText = (
        text: string,
        font: FontKey,
        size: number,
        color: string,
        lineHeight: number,
      ) => {
        let lines = wrapLines(doc, text, W, font, size);
        while (lines.length > 0) {
          const capacity = Math.floor((BOTTOM - y) / lineHeight);
          if (capacity < 1) {
            pageBreak(false);
            continue;
          }
          const take = Math.min(lines.length, capacity);
          drawLines(doc, lines.slice(0, take), X, y, font, size, color, lineHeight);
          y += take * lineHeight;
          lines = lines.slice(take);
          if (lines.length > 0) pageBreak(false);
        }
      };

      const drawItemRow = (line: InvoicePdfFacts["lines"][number]) => {
        const lineHeight = 14;
        const padTop = 7;
        const padBottom = 7;
        let remaining: [string[], string[], string[], string[]] = [
          wrapLines(doc, line.description, COLUMNS.desc.w, "regular", 10),
          wrapLines(doc, line.quantityWords, COLUMNS.qty.w, "regular", 9.5),
          wrapLines(doc, line.unitPriceWords, COLUMNS.unit.w, "regular", 9.5),
          wrapLines(doc, line.amountWords, COLUMNS.amount.w, "medium", 10),
        ];
        const totalLines = Math.max(...remaining.map((cell) => cell.length));
        const available = () =>
          Math.floor((BOTTOM - y - padTop - padBottom) / lineHeight);

        // A normal row moves to the next page whole instead of splitting by one line.
        if (totalLines > available() && totalLines <= 55) {
          pageBreak(true);
        }

        while (remaining.some((cell) => cell.length > 0)) {
          const capacity = available();
          if (capacity < 1) {
            pageBreak(true);
            continue;
          }
          const mostLines = Math.max(...remaining.map((cell) => cell.length));
          const take = Math.min(mostLines, capacity);
          y += padTop;
          drawLines(doc, remaining[0].slice(0, take), COLUMNS.desc.x, y, "regular", 10, palette.text, lineHeight);
          drawLines(doc, remaining[1].slice(0, take), COLUMNS.qty.x, y, "regular", 9.5, palette.muted, lineHeight, "right", COLUMNS.qty.w);
          drawLines(doc, remaining[2].slice(0, take), COLUMNS.unit.x, y, "regular", 9.5, palette.muted, lineHeight, "right", COLUMNS.unit.w);
          drawLines(doc, remaining[3].slice(0, take), COLUMNS.amount.x, y, "medium", 10, palette.text, lineHeight, "right", COLUMNS.amount.w);
          y += take * lineHeight;
          remaining = [
            remaining[0].slice(take),
            remaining[1].slice(take),
            remaining[2].slice(take),
            remaining[3].slice(take),
          ];
          y += padBottom;
          if (remaining.some((cell) => cell.length > 0)) pageBreak(true);
        }

        drawHairline(doc, palette, y);
        y += 0.5;
      };

      const drawTotals = () => {
        if (y + 14 > BOTTOM) pageBreak(false);
        y += 8;
        drawHairline(doc, palette, y);
        y += 10;

        const rows = [
          { label: INVOICE_SHEET.total, value: facts.totalWords, strong: false },
          { label: INVOICE_SHEET.paid, value: facts.paidWords, strong: false },
          { label: INVOICE_SHEET.stillOwed, value: facts.owedWords, strong: true },
        ];
        for (const row of rows) {
          const font: FontKey = row.strong ? "semibold" : "regular";
          const size = row.strong ? 10.5 : 10;
          const lineHeight = 14;
          const labelWidth = W * 0.45;
          const valueWidth = W - labelWidth - 12;
          const valueLines = wrapLines(doc, row.value, valueWidth, font, size);
          const rowHeight = Math.max(1, valueLines.length) * lineHeight + (row.strong ? 5 : 3);
          if (y + rowHeight > BOTTOM) pageBreak(false);
          drawLines(
            doc,
            [row.label],
            X,
            y,
            font,
            size,
            row.strong ? palette.text : palette.muted,
            lineHeight,
          );
          drawLines(
            doc,
            valueLines,
            X + labelWidth + 12,
            y,
            font,
            size,
            row.strong ? palette.text : palette.text,
            lineHeight,
            "right",
            valueWidth,
          );
          y += rowHeight;
        }
      };

      drawFirstHeader();

      if (facts.lines.length === 0) {
        drawWrappedText(INVOICE_EMPTY.lines, "regular", 10, palette.muted, 14);
      } else {
        for (const line of facts.lines) drawItemRow(line);
      }

      drawTotals();

      if (facts.note) {
        if (y + 8 > BOTTOM) pageBreak(false);
        else y += 8;
        drawWrappedText(facts.note, "regular", 10, palette.muted, 14);
      }

      if (y + 14 > BOTTOM) pageBreak(false);
      else y += 12;
      drawHairline(doc, palette, y);
      y += 8;
      drawWrappedText(facts.message, "regular", 10, palette.muted, 14);

      const range = doc.bufferedPageRange();
      const total = range.count || pages;
      for (let index = 0; index < total; index += 1) {
        doc.switchToPage(range.start + index);
        doc.font("regular").fontSize(8.5).fillColor(palette.muted);
        doc.text(`${facts.businessName} · ${facts.number}`, X, FOOTER_Y, {
          width: W - 78,
          height: 11,
          ellipsis: true,
        });
        if (total > 1) {
          const label = `Page ${index + 1} of ${total}`;
          const labelWidth = doc.widthOfString(label);
          doc.text(label, X + W - labelWidth, FOOTER_Y, { lineBreak: false });
        }
      }

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

export type InvoicePdfDownload = {
  fileName: string;
  bytes: Buffer;
};

/**
 * Reusable mail attachment for an invoice. A failure returns null, so the
 * caller can send the plain invoice link instead of stopping the mail.
 */
export async function buildInvoiceAttachment(input: {
  number: string;
  customerName: string | null;
  companyName: string | null;
  issueDate: string;
  dueDate: string;
  currency: string;
  note: string | null;
  state: CustomerInvoiceState;
  totalCents: number;
  paidCents: number;
  owedCents: number;
  lines: QuoteLineView[];
  brand: {
    business_name: string | null;
    logo_url: string | null;
    theme: ThemeId | null;
    mode: ModeId | null;
  };
}): Promise<OutboundAttachment | null> {
  try {
    const logo = await loadInvoiceLogo(input.brand.logo_url);
    const facts = invoicePdfFacts(
      {
        number: input.number,
        customerName: input.customerName,
        companyName: input.companyName,
        issueDate: input.issueDate,
        dueDate: input.dueDate,
        currency: input.currency,
        note: input.note,
        state: input.state,
        totalCents: input.totalCents,
        paidCents: input.paidCents,
        owedCents: input.owedCents,
        lines: input.lines,
      },
      {
        businessName: input.brand.business_name ?? "",
        logoUrl: input.brand.logo_url,
        theme: input.brand.theme,
        mode: input.brand.mode,
      },
      logo,
    );
    const bytes = await buildInvoicePdf(facts);
    return {
      filename: invoicePdfFilename(input.number, input.customerName ?? input.companyName),
      contentType: PDF_ATTACHMENT_TYPE,
      content: bytes,
    };
  } catch {
    return null;
  }
}

/**
 * Read one invoice in one business and draw its PDF. An invoice id from
 * another business is not found, so it can never produce that PDF.
 */
export async function buildInvoicePdfForBusiness(
  supabase: SupabaseClient,
  tenant: Pick<Tenant, "id" | "business_name" | "logo_url" | "theme" | "mode">,
  invoiceId: string,
  today: string,
): Promise<Result<InvoicePdfDownload | null>> {
  const found = await getCustomerInvoice(supabase, tenant.id, invoiceId, today);
  if (!found.ok) return found;
  if (!found.data) return { ok: true, data: null };

  try {
    const data = found.data;
    const logo = await loadInvoiceLogo(tenant.logo_url);
    const facts = invoicePdfFacts(
      {
        number: data.number,
        customerName: data.customerName,
        companyName: data.companyName,
        issueDate: data.issueDate,
        dueDate: data.dueDate,
        currency: data.currency,
        note: data.note,
        state: data.state,
        totalCents: data.totalCents,
        paidCents: data.paidCents,
        owedCents: data.owedCents,
        lines: data.lines.map((line) => ({
          id: line.id,
          description: line.description,
          quantity: line.quantity,
          unitPriceCents: line.unitPriceCents,
          position: line.position,
          lineTotalCents: line.amountCents,
        })),
      },
      {
        businessName: tenant.business_name,
        logoUrl: tenant.logo_url,
        theme: tenant.theme,
        mode: tenant.mode,
      },
      logo,
    );
    const bytes = await buildInvoicePdf(facts);
    return {
      ok: true,
      data: {
        fileName: invoicePdfFilename(data.number, data.customerName ?? data.companyName),
        bytes,
      },
    };
  } catch (cause) {
    return {
      ok: false,
      error: new AppError("CRM_DATA_FAILED", {
        detail: { stage: "invoice-pdf", thrown: cause instanceof Error ? cause.message : "unknown" },
      }),
    };
  }
}

export type ContactStatementPdfFacts = {
  businessName: string;
  contactName: string | null;
  rows: ContactStatement["rows"];
  refunds: ContactStatement["refunds"];
  totalOwedWords: string;
  theme: ThemeId;
  mode: ModeId;
  logo: Uint8Array | null;
};

export function contactStatementPdfFacts(
  statement: ContactStatement,
  brand: InvoicePdfBrand,
  logo: Uint8Array | null = null,
): ContactStatementPdfFacts {
  return {
    businessName: statement.businessName || brand.businessName,
    contactName: statement.contactName,
    rows: statement.rows,
    refunds: statement.refunds,
    totalOwedWords: statement.totalOwedWords,
    theme: chosenTheme(brand.theme),
    mode: chosenMode(brand.mode),
    logo,
  };
}

/** Draw one contact statement PDF using the same palette, fonts and card chrome as an invoice. */
export function buildContactStatementPdf(facts: ContactStatementPdfFacts): Promise<Buffer> {
  const palette = paletteFor(facts.theme, facts.mode);
  const loadedFonts = fonts();

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 0,
      bufferPages: true,
      compress: true,
      info: {
        Title: `${facts.businessName} ${CONTACT_STATEMENT.title.toLowerCase()}`,
        Author: facts.businessName,
        Subject: CONTACT_STATEMENT.title,
        Creator: "pr-axis",
      },
    });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    try {
      doc.registerFont("regular", loadedFonts.regular);
      doc.registerFont("medium", loadedFonts.medium);
      doc.registerFont("semibold", loadedFonts.semibold);

      const columns = {
        invoice: { x: X, w: 90 },
        issue: { x: X + 90, w: 68 },
        due: { x: X + 158, w: 78 },
        total: { x: X + 236, w: 72 },
        paid: { x: X + 308, w: 68 },
        owed: { x: X + 376, w: W - 376 },
      } as const;
      let y = TOP;
      let pages = 1;

      const drawRunningHeader = () => {
        doc.rect(X, TOP, 28, 3).fill(palette.accent);
        const heading = `${facts.businessName} · ${CONTACT_STATEMENT.continued}`;
        const lines = wrapLines(doc, heading, W, "medium", 9);
        drawLines(doc, lines, X, TOP + 12, "medium", 9, palette.muted, 13);
        y = TOP + 12 + lines.length * 13 + 10;
      };

      const drawTableHeader = () => {
        const labels: Array<[string, number, number, "left" | "right"]> = [
          [CONTACT_STATEMENT.invoice, columns.invoice.x, columns.invoice.w, "left"],
          [CONTACT_STATEMENT.issueDate, columns.issue.x, columns.issue.w, "left"],
          [CONTACT_STATEMENT.dueDate, columns.due.x, columns.due.w, "left"],
          [CONTACT_STATEMENT.total, columns.total.x, columns.total.w, "right"],
          [CONTACT_STATEMENT.paid, columns.paid.x, columns.paid.w, "right"],
          [CONTACT_STATEMENT.stillOwed, columns.owed.x, columns.owed.w, "right"],
        ];
        for (const [label, x, width, align] of labels) {
          drawLines(
            doc,
            wrapLines(doc, label, width, "medium", 8.5),
            x,
            y,
            "medium",
            8.5,
            palette.muted,
            12,
            align,
            width,
          );
        }
        y += 16;
        drawHairline(doc, palette, y);
        y += 7;
      };

      const pageBreak = (withTableHeader = false) => {
        doc.addPage();
        pages += 1;
        roundedCard(doc, palette);
        drawRunningHeader();
        if (withTableHeader) drawTableHeader();
      };

      const drawFirstHeader = () => {
        roundedCard(doc, palette);
        doc.rect(X, TOP, 28, 3).fill(palette.accent);
        let cursor = TOP + 14;

        let logoW = 0;
        let logoH = 0;
        if (facts.logo) {
          try {
            const imageBytes = Buffer.from(facts.logo);
            const image = (
              doc as unknown as {
                openImage(src: Buffer): { width: number; height: number };
              }
            ).openImage(imageBytes);
            if (image.width > 0 && image.height > 0) {
              const scale = Math.min(96 / image.width, 42 / image.height);
              logoW = image.width * scale;
              logoH = image.height * scale;
              doc.image(imageBytes, X + W - logoW, cursor, { width: logoW, height: logoH });
            }
          } catch {
            logoW = 0;
            logoH = 0;
          }
        }

        const nameWidth = W - (logoW > 0 ? logoW + 16 : 0);
        const nameLines = wrapLines(doc, facts.businessName, nameWidth, "semibold", 20);
        drawLines(doc, nameLines, X, cursor, "semibold", 20, palette.text, 24);
        const nameEnd = cursor + nameLines.length * 24;
        const logoEnd = logoW > 0 ? cursor + logoH : cursor;
        cursor = Math.max(nameEnd, logoEnd) + 2;

        const introLines = wrapLines(
          doc,
          CONTACT_STATEMENT.forCustomer(facts.contactName),
          W,
          "medium",
          11,
        );
        drawLines(doc, introLines, X, cursor, "medium", 11, palette.text, 15);
        cursor += introLines.length * 15 + 8;

        drawHairline(doc, palette, cursor);
        y = cursor + 10;
        drawTableHeader();
      };

      const drawWrappedText = (
        text: string,
        font: FontKey,
        size: number,
        color: string,
        lineHeight: number,
      ) => {
        let lines = wrapLines(doc, text, W, font, size);
        while (lines.length > 0) {
          const capacity = Math.floor((BOTTOM - y) / lineHeight);
          if (capacity < 1) {
            pageBreak(false);
            continue;
          }
          const take = Math.min(lines.length, capacity);
          drawLines(doc, lines.slice(0, take), X, y, font, size, color, lineHeight);
          y += take * lineHeight;
          lines = lines.slice(take);
          if (lines.length > 0) pageBreak(false);
        }
      };

      const drawStatementRow = (row: ContactStatement["rows"][number]) => {
        const lineHeight = 14;
        const padTop = 7;
        const padBottom = 7;
        const cells: Array<{
          x: number;
          w: number;
          lines: string[];
          font: FontKey;
          size: number;
          color: string;
          align: "left" | "right";
        }> = [
          {
            x: columns.invoice.x,
            w: columns.invoice.w,
            lines: wrapLines(doc, row.number, columns.invoice.w, "medium", 10),
            font: "medium",
            size: 10,
            color: palette.text,
            align: "left",
          },
          {
            x: columns.issue.x,
            w: columns.issue.w,
            lines: wrapLines(doc, row.issueDateWords, columns.issue.w, "regular", 9.5),
            font: "regular",
            size: 9.5,
            color: palette.muted,
            align: "left",
          },
          {
            x: columns.due.x,
            w: columns.due.w,
            lines: [
              ...wrapLines(doc, row.dueDateWords, columns.due.w, "regular", 9.5),
              ...(row.overdueWords
                ? wrapLines(doc, row.overdueWords, columns.due.w, "medium", 9.5)
                : []),
            ],
            font: "regular",
            size: 9.5,
            color: row.overdueWords ? palette.accent : palette.muted,
            align: "left",
          },
          {
            x: columns.total.x,
            w: columns.total.w,
            lines: wrapLines(doc, row.totalWords, columns.total.w, "regular", 9.5),
            font: "regular",
            size: 9.5,
            color: palette.muted,
            align: "right",
          },
          {
            x: columns.paid.x,
            w: columns.paid.w,
            lines: wrapLines(doc, row.paidWords, columns.paid.w, "regular", 9.5),
            font: "regular",
            size: 9.5,
            color: palette.muted,
            align: "right",
          },
          {
            x: columns.owed.x,
            w: columns.owed.w,
            lines: wrapLines(doc, row.owedWords, columns.owed.w, "medium", 10),
            font: "medium",
            size: 10,
            color: palette.text,
            align: "right",
          },
        ];
        const totalLines = Math.max(...cells.map((cell) => cell.lines.length));
        const available = () => Math.floor((BOTTOM - y - padTop - padBottom) / lineHeight);
        if (totalLines > available() && totalLines <= 55) pageBreak(true);

        while (cells.some((cell) => cell.lines.length > 0)) {
          const capacity = available();
          if (capacity < 1) {
            pageBreak(true);
            continue;
          }
          const mostLines = Math.max(...cells.map((cell) => cell.lines.length));
          const take = Math.min(mostLines, capacity);
          y += padTop;
          for (const cell of cells) {
            const chunk = cell.lines.slice(0, take);
            if (chunk.length > 0) {
              drawLines(
                doc,
                chunk,
                cell.x,
                y,
                cell.font,
                cell.size,
                cell.color,
                lineHeight,
                cell.align,
                cell.w,
              );
            }
            cell.lines = cell.lines.slice(take);
          }
          y += take * lineHeight;
          y += padBottom;
          if (cells.some((cell) => cell.lines.length > 0)) pageBreak(true);
        }

        drawHairline(doc, palette, y);
        y += 0.5;
      };

      const drawTotal = () => {
        if (y + 18 > BOTTOM) pageBreak(false);
        y += 10;
        drawHairline(doc, palette, y);
        y += 10;
        const valueWidth = W * 0.45;
        const valueLines = wrapLines(doc, facts.totalOwedWords, valueWidth, "semibold", 12);
        const rowHeight = Math.max(1, valueLines.length) * 16;
        if (y + rowHeight > BOTTOM) pageBreak(false);
        drawLines(
          doc,
          [CONTACT_STATEMENT.totalOwed],
          X,
          y,
          "semibold",
          11,
          palette.text,
          16,
        );
        drawLines(
          doc,
          valueLines,
          X + W - valueWidth,
          y,
          "semibold",
          12,
          palette.text,
          16,
          "right",
          valueWidth,
        );
        y += rowHeight;
      };

      drawFirstHeader();

      if (facts.rows.length === 0) {
        drawWrappedText(CONTACT_STATEMENT.empty, "regular", 10, palette.muted, 14);
      } else {
        for (const row of facts.rows) drawStatementRow(row);
      }

      if (facts.refunds.length > 0) {
        const heading = wrapLines(doc, CONTACT_STATEMENT.refunds, W, "medium", 9);
        if (y + 26 > BOTTOM) pageBreak(false);
        y += 12;
        drawLines(doc, heading, X, y, "medium", 9, palette.muted, 12);
        y += heading.length * 12 + 2;
        for (const refund of facts.refunds) {
          const lines = wrapLines(doc, refund.lineWords, W, "regular", 9.5);
          if (y + lines.length * 13 + 6 > BOTTOM) pageBreak(false);
          y += 4;
          drawLines(doc, lines, X, y, "regular", 9.5, palette.muted, 13);
          y += lines.length * 13;
        }
      }

      drawTotal();

      const range = doc.bufferedPageRange();
      const total = range.count || pages;
      for (let index = 0; index < total; index += 1) {
        doc.switchToPage(range.start + index);
        doc.font("regular").fontSize(8.5).fillColor(palette.muted);
        doc.text(`${facts.businessName} · ${CONTACT_STATEMENT.title}`, X, FOOTER_Y, {
          width: W - 78,
          height: 11,
          ellipsis: true,
        });
        if (total > 1) {
          const label = `Page ${index + 1} of ${total}`;
          const labelWidth = doc.widthOfString(label);
          doc.text(label, X + W - labelWidth, FOOTER_Y, { lineBreak: false });
        }
      }

      doc.end();
    } catch (error) {
      reject(error);
    }
  });
}

/** Read one contact's open invoices in one business and draw the statement PDF. */
export async function buildContactStatementPdfForBusiness(
  supabase: SupabaseClient,
  tenant: Pick<Tenant, "id" | "business_name" | "logo_url" | "theme" | "mode">,
  contactId: string,
  today: string,
): Promise<Result<InvoicePdfDownload | null>> {
  const found = await getContactStatement(supabase, tenant.id, contactId, today);
  if (!found.ok) return found;
  if (!found.data) return { ok: true, data: null };

  try {
    const data = found.data;
    const logo = await loadInvoiceLogo(tenant.logo_url);
    const facts = contactStatementPdfFacts(
      data,
      {
        businessName: tenant.business_name,
        logoUrl: tenant.logo_url,
        theme: tenant.theme,
        mode: tenant.mode,
      },
      logo,
    );
    const bytes = await buildContactStatementPdf(facts);
    return {
      ok: true,
      data: {
        fileName: invoicePdfFilename("statement", data.contactName),
        bytes,
      },
    };
  } catch (cause) {
    return {
      ok: false,
      error: new AppError("CRM_DATA_FAILED", {
        detail: {
          stage: "statement-pdf",
          thrown: cause instanceof Error ? cause.message : "unknown",
        },
      }),
    };
  }
}

/**
 * One A4 period page: a business name, a period, plain label and value lines,
 * then one list of named amounts. The month page and the year page both draw
 * through here, so one layout serves both and neither copies the other.
 */
export type PeriodPageFacts = {
  businessName: string;
  title: string;
  periodLabel: string;
  lines: Array<{ label: string; value: string }>;
  listHeading: string;
  list: Array<{ label: string; value: string }>;
  footer: string;
  infoTitle: string;
};

export function buildPeriodPagePdf(facts: PeriodPageFacts, brand: MonthPageBrand): Promise<Buffer> {
  const palette = paletteFor(brand.theme ?? defaultTheme, brand.mode ?? defaultMode);
  const loadedFonts = fonts();

  return new Promise<Buffer>((resolve, reject) => {
    const doc = new PDFDocument({
      size: "A4",
      margin: 0,
      bufferPages: true,
      compress: true,
      info: {
        Title: `${facts.businessName} ${facts.infoTitle}`,
        Author: facts.businessName,
        Creator: "pr-axis",
      },
    });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);

    doc.registerFont("regular", loadedFonts.regular);
    doc.registerFont("medium", loadedFonts.medium);
    doc.registerFont("semibold", loadedFonts.semibold);

    roundedCard(doc, palette);
    doc.rect(X, TOP, 28, 3).fill(palette.accent);
    let y = TOP + 16;

    let logoW = 0;
    let logoH = 0;
    if (brand.logo) {
      try {
        const imageBytes = Buffer.from(brand.logo);
        const image = (
          doc as unknown as { openImage(src: Buffer): { width: number; height: number } }
        ).openImage(imageBytes);
        if (image.width > 0 && image.height > 0) {
          const scale = Math.min(96 / image.width, 42 / image.height);
          logoW = image.width * scale;
          logoH = image.height * scale;
          doc.image(imageBytes, X + W - logoW, y, { width: logoW, height: logoH });
        }
      } catch {
        logoW = 0;
        logoH = 0;
      }
    }

    const nameWidth = W - (logoW > 0 ? logoW + 16 : 0);
    const nameLines = wrapLines(doc, facts.businessName, nameWidth, "semibold", 20);
    drawLines(doc, nameLines, X, y, "semibold", 20, palette.text, 24);
    y = Math.max(y + nameLines.length * 24, y + logoH) + 4;

    drawLines(doc, [facts.title], X, y, "medium", 11, palette.text, 15);
    y += 17;
    drawLines(doc, [facts.periodLabel], X, y, "regular", 10.5, palette.muted, 14);
    y += 24;
    drawHairline(doc, palette, y);
    y += 12;

    for (const line of facts.lines) {
      drawLines(doc, wrapLines(doc, line.label, W - 160, "regular", 10.5), X, y, "regular", 10.5, palette.muted, 14);
      drawLines(doc, [line.value], X + W - 160, y, "medium", 10.5, palette.text, 14, "right", 160);
      y += 20;
    }

    if (facts.list.length > 0) {
      y += 8;
      drawHairline(doc, palette, y);
      y += 12;
      drawLines(doc, [facts.listHeading], X, y, "medium", 10.5, palette.text, 14);
      y += 20;
      for (const row of facts.list) {
        drawLines(doc, wrapLines(doc, row.label, W - 160, "regular", 10.5), X, y, "regular", 10.5, palette.muted, 14);
        drawLines(doc, [row.value], X + W - 160, y, "medium", 10.5, palette.text, 14, "right", 160);
        y += 20;
      }
    }

    drawLines(doc, wrapLines(doc, facts.footer, W, "regular", 8.5), X, FOOTER_Y, "regular", 8.5, palette.muted, 12);

    doc.end();
  });
}

/** The tax pack draws its parts and categories through the same period page. */
export async function buildTaxPackPdfForBusiness(
  facts: TaxPackFacts,
  tenant: { logo_url: string | null; theme: ThemeId | null; mode: ModeId | null },
): Promise<Buffer> {
  const logo = await loadInvoiceLogo(tenant.logo_url);
  return buildPeriodPagePdf(
    {
      businessName: facts.businessName,
      title: facts.title,
      periodLabel: facts.periodLabel,
      lines: facts.lines,
      listHeading: facts.listHeading,
      list: facts.list,
      footer: facts.footer,
      infoTitle: facts.infoTitle,
    },
    { theme: tenant.theme, mode: tenant.mode, logo },
  );
}

/** The month page draws its own facts through the one period page. */
export function buildMonthPagePdf(
  facts: MonthPageFacts,
  brand: MonthPageBrand,
  madeOn: string,
): Promise<Buffer> {
  return buildPeriodPagePdf(
    {
      businessName: facts.businessName,
      title: MONTH_PAGE.title,
      periodLabel: facts.monthLabel,
      lines: monthPageLines(facts),
      listHeading: MONTH_PAGE.clients,
      list: facts.clients.map((client) => ({
        label: client.name || MONTH_PAGE.noName,
        value: monthPageMoney(client.cents, facts.currency),
      })),
      footer: `${facts.businessName} · Made on ${formatDate(madeOn, "UTC")}`,
      infoTitle: facts.monthLabel,
    },
    brand,
  );
}

/** The year page draws its own facts through the same period page. */
export function buildYearPagePdf(
  facts: YearPageFacts,
  brand: MonthPageBrand,
): Promise<Buffer> {
  return buildPeriodPagePdf(
    {
      businessName: facts.businessName,
      title: YEAR_PAGE.title,
      periodLabel: facts.yearLabel,
      lines: yearPageLines(facts),
      listHeading: YEAR_PAGE.clients,
      list: yearPageClientLines(facts),
      footer: `${facts.businessName} · Made on ${formatDate(facts.madeOn, "UTC")}`,
      infoTitle: facts.yearLabel,
    },
    brand,
  );
}

/** Loads the business logo once and draws the year page. */
export async function buildYearPagePdfForBusiness(
  facts: YearPageFacts,
  tenant: { logo_url: string | null; theme: ThemeId | null; mode: ModeId | null },
): Promise<Buffer> {
  const logo = await loadInvoiceLogo(tenant.logo_url);
  return buildYearPagePdf(facts, { theme: tenant.theme, mode: tenant.mode, logo });
}

export type MonthPageBrand = {
  theme: ThemeId | null | undefined;
  mode: ModeId | null | undefined;
  logo: Buffer | null;
};

/** Loads the business logo once and draws the month page. */
export async function buildMonthPagePdfForBusiness(
  facts: MonthPageFacts,
  tenant: { logo_url: string | null; theme: ThemeId | null; mode: ModeId | null },
): Promise<Buffer> {
  const logo = await loadInvoiceLogo(tenant.logo_url);
  return buildMonthPagePdf(facts, { theme: tenant.theme, mode: tenant.mode, logo }, facts.madeOn);
}
