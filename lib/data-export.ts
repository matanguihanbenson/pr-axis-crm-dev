/**
 * The whole-business export: one JSON object with the business settings and
 * one plainly named array per kind. These rules are shared by the server
 * streamer, the browser card and the tests.
 */

export const DATA_EXPORT_PAGE_SIZE = 500;

export const DATA_EXPORT_ARRAY_NAMES = [
  "team",
  "contacts",
  "companies",
  "deals",
  "leads",
  "quotes",
  "invoices",
  "payments",
  "visits",
  "tasks",
  "projects",
  "time_entries",
  "expenses",
  "services",
  "templates",
  "custom_field_defs",
  "custom_field_values",
  "automations",
  "modules_bought",
  "files",
] as const;

export type DataExportArrayName = (typeof DATA_EXPORT_ARRAY_NAMES)[number];

export const DATA_EXPORT_COPY = {
  title: "Data",
  description:
    "Download a copy of this business. The zip holds one spreadsheet per kind; the one file holds everything in JSON.",
  download: "Download my data",
  formatLegend: "File format",
  formatZip: "Spreadsheet files (zip)",
  formatJson: "One file (JSON)",
  holdsZip:
    "The zip holds one CSV per kind: clients, companies, quotes, invoices, invoice lines, payments, projects, tasks, tracked time, expenses and the rest.",
  holdsJson: "The one file holds every record and the business settings in one JSON file.",
  ownerOnly: "Only the business owner can download the data.",
  loading: "Building your file...",
  failed: "The file could not be made. Try again.",
  readyTitle: "Data exported",
  readyMessage: (filename: string) => `${filename} downloaded.`,
} as const;

export type DataExportFormat = "zip" | "json";

/** pr-axis-<business-slug>-<YYYY-MM-DD>.json */
export function dataExportFilename(slug: string, date: string): string {
  return `pr-axis-${slug}-${date}.json`;
}

/**
 * Keys that name a secret or a way to download a private file never enter the
 * file. The mappers name only the fields they export; this is the second lock.
 */
const SECRET_KEY =
  /token|secret|passw|api[_-]?key|apikey|private[_-]?key|access[_-]?key|credential|authorization|storage[_-]?path|download[_-]?url|signed[_-]?url|provider[_-]?account|(^|[_-])key([_-]|$)/i;

const SECRET_VALUE_PATTERNS: readonly RegExp[] = [
  /\bsk_(?:live|test)_[A-Za-z0-9]{8,}/,
  /\brk_(?:live|test)_[A-Za-z0-9]{8,}/,
  /\bre_[A-Za-z0-9]{20,}/,
  /\bgh[pousr]_[A-Za-z0-9]{20,}/,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/,
  /\bxox[abprs]-[A-Za-z0-9-]{10,}/,
  /\bAKIA[0-9A-Z]{16}\b/,
  /\bwhsec_[A-Za-z0-9]{16,}/,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
  /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/i,
];

export const SECRET_REDACTION = "[removed]";

function isSecretShapedValue(value: string): boolean {
  return SECRET_VALUE_PATTERNS.some((pattern) => pattern.test(value));
}

/** Drops secret-shaped keys and replaces secret-shaped string values. */
export function scrubSecrets(value: unknown): unknown {
  if (typeof value === "string") {
    return isSecretShapedValue(value) ? SECRET_REDACTION : value;
  }
  if (Array.isArray(value)) return value.map(scrubSecrets);
  if (value && typeof value === "object") {
    if (value instanceof Date) return value;
    const clean: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (SECRET_KEY.test(key)) continue;
      clean[key] = scrubSecrets(entry);
    }
    return clean;
  }
  return value;
}

/** One safe JSON fragment for the stream. */
export function exportJson(value: unknown): string {
  return JSON.stringify(scrubSecrets(value));
}
