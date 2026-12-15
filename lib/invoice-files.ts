/** Copy and pure checks for files attached to an invoice. */

export const INVOICE_FILE_MAX_BYTES = 10 * 1024 * 1024;
export const INVOICE_FILE_TYPES = [
  "application/pdf",
  "image/png",
  "image/jpeg",
  "text/csv",
  "application/vnd.ms-excel",
] as const;
export const INVOICE_FILE_ACCEPT = ".pdf,.png,.jpg,.jpeg,.csv,application/pdf,image/png,image/jpeg,text/csv";

export const INVOICE_FILE = {
  title: "Files",
  add: "Add files",
  adding: "Adding",
  support: "You can add PDF, PNG, JPEG and CSV files up to 10 MB each.",
  empty: "No files are on this invoice yet.",
  download: "Download",
  remove: "Remove",
  removeTitle: "Remove this file?",
  removeConfirm: "Remove file",
  added: "Files added",
  addedDetail: "The files are saved on this invoice.",
  removed: "File removed",
  removedDetail: "The file is gone from this invoice and storage.",
  failed: "The files were not saved. Try again.",
  notConfigured: "File storage is not set up yet. Add the storage keys and try again.",
  unavailable: "This file is stored in the old storage and is not available. Add it again to use the new storage.",
  notInvoice: "That invoice is not in this business.",
  fileNotFound: "That file is not in this business.",
  choose: "Choose at least one file to add.",
  tooBig: "Each file must be 10 MB or smaller.",
  badType: "Only PDF, PNG, JPEG and CSV files can be added.",
  badName: "Use a file name of 255 characters or fewer.",
  emptyFile: "That file is empty, so only PDF, PNG, JPEG and CSV files up to 10 MB can be added.",
  removeFailed: "The file was not removed. Try again.",
  removeDescription: (name: string) =>
    `This removes ${name} from the invoice and deletes the stored file.`,
} as const;

const ALLOWED_BY_EXTENSION: Record<string, { mimeType: string; accepted: readonly string[] }> = {
  ".pdf": { mimeType: "application/pdf", accepted: ["application/pdf"] },
  ".png": { mimeType: "image/png", accepted: ["image/png"] },
  ".jpg": { mimeType: "image/jpeg", accepted: ["image/jpeg"] },
  ".jpeg": { mimeType: "image/jpeg", accepted: ["image/jpeg"] },
  ".csv": {
    mimeType: "text/csv",
    accepted: ["text/csv", "application/vnd.ms-excel"],
  },
};

export type InvoiceFileCheck =
  | { ok: true; mimeType: string }
  | { ok: false; error: string };

/**
 * Both the extension and the browser-supplied type must agree with one of the
 * four supported kinds. The size is checked before any byte is stored.
 */
export function validateInvoiceFile(file: {
  name: string;
  size: number;
  type: string;
}): InvoiceFileCheck {
  const name = file.name.trim();
  if (!name || name.length > 255) return { ok: false, error: INVOICE_FILE.badName };
  if (file.size <= 0) return { ok: false, error: INVOICE_FILE.emptyFile };
  if (file.size > INVOICE_FILE_MAX_BYTES) return { ok: false, error: INVOICE_FILE.tooBig };

  const dot = name.lastIndexOf(".");
  const extension = dot >= 0 ? name.slice(dot).toLowerCase() : "";
  const allowed = ALLOWED_BY_EXTENSION[extension];
  if (!allowed) return { ok: false, error: INVOICE_FILE.badType };
  const type = (file.type.split(";")[0] ?? "").trim().toLowerCase();
  if (!allowed.accepted.includes(type)) {
    return { ok: false, error: INVOICE_FILE.badType };
  }
  return { ok: true, mimeType: allowed.mimeType };
}

export function formatFileSize(bytes: number): string {
  const value = Math.max(0, Math.round(bytes));
  if (value < 1024) return `${value} B`;
  if (value < 1024 * 1024) {
    const kb = value / 1024;
    return `${Number.isInteger(kb) ? kb : kb.toFixed(1)} KB`;
  }
  const mb = value / (1024 * 1024);
  return `${Number.isInteger(mb) ? mb : mb.toFixed(1)} MB`;
}
