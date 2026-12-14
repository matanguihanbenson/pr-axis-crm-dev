/** Shared by the Data group dialogs and the server-side import planner. */

export const IMPORT_ROW_LIMIT = 500;

export type ImportField = "name" | "email" | "phone" | "notes";
export type ImportMapping = Record<string, ImportField | "skip">;

export type ImportContact = {
  name: string;
  email: string | null;
  phone: string | null;
  notes: string | null;
};

export type ImportSkipped = {
  /** The spreadsheet row, counting the header as row 1. */
  row: number;
  reason: string;
};

/**
 * D-312: the report counts rows and names the row numbers. It never carries a
 * person's name, email or phone, because that screen is the staff face.
 */
export type ImportReport = {
  total: number;
  ready: number;
  skipped: ImportSkipped[];
};

const SKIP_REASON: Record<string, string> = {
  "Missing name": "had no name",
  "Invalid email": "had an email we could not read",
  "Duplicate email in the file": "had the same email as an earlier row",
  "Duplicate phone in the file": "had the same phone as an earlier row",
  "Email already on another contact": "had an email already on your list",
  "Phone already on another contact": "had a phone already on your list",
  "Already on your list": "were already on your list",
};

export function importSkipReason(reason: string): string {
  return SKIP_REASON[reason] ?? reason.toLowerCase();
}

/** The one plain sentence for an import result, grouped by reason with counts. */
export function importSummary(imported: number, skipped: ImportSkipped[]): string {
  const rows = `${imported} row${imported === 1 ? "" : "s"} imported.`;
  if (skipped.length === 0) return `${rows} Nothing skipped.`;
  const counts = new Map<string, number>();
  for (const row of skipped) {
    const reason = importSkipReason(row.reason);
    counts.set(reason, (counts.get(reason) ?? 0) + 1);
  }
  const parts = [...counts].map(([reason, count]) => `${count} ${reason}`);
  return `${rows} ${skipped.length} skipped: ${parts.join(", ")}.`;
}

export type ContactPick = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
};

export type ContactMergeInfo = {
  contact: ContactPick & { created_at: string };
  messages: number;
  appointments: number;
};
