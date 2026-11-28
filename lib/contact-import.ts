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
  name: string;
  reason: string;
};

export type ImportReport = {
  total: number;
  ready: number;
  skipped: ImportSkipped[];
  /** The first five rows as they will be imported, for the preview step. */
  sample: ImportContact[];
};

export type ContactPick = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
};

export type ContactMergeInfo = {
  contact: ContactPick & { stage: string; created_at: string };
  messages: number;
  appointments: number;
};
