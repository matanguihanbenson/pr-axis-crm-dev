/**
 * The words and the type rules of a custom field. Pure, so a client component
 * can read the list of types and check a typed value without a server import.
 */

export type FieldType = "text" | "number" | "money" | "date" | "yesno" | "choice";
export type RecordType = "person" | "deal" | "company" | "visit" | "task";

export type FieldDef = {
  id: string;
  record_type: RecordType;
  label: string;
  type: FieldType;
  choices: string[];
  is_required: boolean;
  position: number;
  retired_at: string | null;
};

export type FieldWithValue = FieldDef & { value: string | null };

export const FIELD_TYPES: Array<{ value: FieldType; label: string }> = [
  { value: "text", label: "Text" },
  { value: "number", label: "Number" },
  { value: "money", label: "Money" },
  { value: "date", label: "Date" },
  { value: "yesno", label: "Yes or no" },
  { value: "choice", label: "Pick one" },
];

export const FIELD_LIMIT = 20;
export const RETIRED_DAYS = 30;
export const FIELDS_EMPTY = {
  none: "No field yet. Press Add a field to keep one of your own facts on a person.",
  values: "No field has a value yet. Add a field in Settings, then fill it here.",
  emptyValue: "Not filled in",
} as const;
export const FIELD_LIMIT_SENTENCE = `This business has ${FIELD_LIMIT} fields for a person. Set one aside to add another.`;

export function fieldRoomSentence(needed: number, room: number): string {
  if (room <= 0) {
    return `This file needs ${needed} new ${needed === 1 ? "field" : "fields"} and you have no room for a new field. Set a field aside, or skip these columns.`;
  }
  return `This file needs ${needed} new ${needed === 1 ? "field" : "fields"} and you have room for ${room}. Pick ${room} ${room === 1 ? "column" : "columns"}, or set a field aside.`;
}

export function typeLabel(type: FieldType): string {
  return FIELD_TYPES.find((entry) => entry.value === type)?.label ?? "Text";
}

/** A field label is one line, at most 60 characters. */
export function cleanLabel(label: string): string {
  return label.replace(/\s+/g, " ").trim().slice(0, 60);
}

export function cleanChoices(choices: string[]): string[] {
  const seen = new Set<string>();
  const kept: string[] = [];
  for (const choice of choices) {
    const flat = choice.replace(/\s+/g, " ").trim();
    if (!flat || seen.has(flat)) continue;
    seen.add(flat);
    kept.push(flat);
    if (kept.length === 20) break;
  }
  return kept;
}

const MONEY_GUESS = /^(?:[$€£¥₱]|PHP|USD|EUR|GBP|AUD|CAD|SGD|JPY|INR)\s*-?[\d,]+(?:\.\d{1,2})?$/i;
const NUMBER_GUESS = /^-?\d+(?:\.\d+)?$/;
const DATE_GUESS = /^\d{4}-\d{2}-\d{2}$/;

function realDay(value: string): boolean {
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

/** The type a welcome screen starts on, read from the first rows of a column. */
export function guessFieldType(values: string[]): { type: FieldType; choices: string[] } {
  const clean = values.map((value) => value.trim()).filter(Boolean);
  if (clean.length === 0) return { type: "text", choices: [] };
  if (clean.every((value) => MONEY_GUESS.test(value))) return { type: "money", choices: [] };
  if (clean.every((value) => NUMBER_GUESS.test(value) && Number.isFinite(Number(value)))) {
    return { type: "number", choices: [] };
  }
  if (clean.every((value) => DATE_GUESS.test(value) && realDay(value))) return { type: "date", choices: [] };
  if (clean.every((value) => ["yes", "no"].includes(value.toLowerCase()))) {
    return { type: "yesno", choices: [] };
  }
  const distinct = [...new Set(clean)];
  if (distinct.length <= 20 && distinct.every((value) => value.length <= 40)) {
    return { type: "choice", choices: distinct };
  }
  return { type: "text", choices: [] };
}

export function moneyWords(cents: number, currency: string | null): string {
  const code = currency?.toUpperCase() || "USD";
  try {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: code,
      minimumFractionDigits: cents % 100 === 0 ? 0 : 2,
      maximumFractionDigits: cents % 100 === 0 ? 0 : 2,
    }).format(cents / 100);
  } catch {
    return `${code} ${(cents / 100).toFixed(2)}`;
  }
}

export function dateWords(value: string): string {
  const parsed = new Date(`${value}T12:00:00Z`);
  return new Intl.DateTimeFormat("en-GB", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(parsed);
}

/** What a filled value reads as, in the words its type uses. */
export function valueWords(field: Pick<FieldDef, "type">, value: string | null, currency: string | null): string {
  if (value === null || value.trim() === "") return FIELDS_EMPTY.emptyValue;
  switch (field.type) {
    case "money":
      return moneyWords(Number(value), currency);
    case "date":
      return dateWords(value);
    case "yesno":
      return value === "yes" ? "Yes" : "No";
    default:
      return value;
  }
}

export type ValueCheck = { ok: true; data: string | null } | { ok: false; error: string };

/**
 * One type, one meaning. The value is stored in the form it reads as: cents for
 * money, an ISO day for a date, "yes" or "no" for that type, the exact choice.
 */
export function checkValue(field: Pick<FieldDef, "type" | "label" | "choices" | "is_required">, raw: string | null | undefined): ValueCheck {
  const typed = (raw ?? "").trim();
  if (typed === "") {
    if (field.is_required) {
      return { ok: false, error: `Add a value for ${field.label}, or set the field aside.` };
    }
    return { ok: true, data: null };
  }

  switch (field.type) {
    case "number":
      return Number.isFinite(Number(typed)) && /^-?\d+(\.\d+)?$/.test(typed)
        ? { ok: true, data: typed }
        : { ok: false, error: `Enter a number for ${field.label}.` };
    case "money": {
      const match = /^(\d{0,9})(?:\.(\d{1,2}))?$/.exec(
        typed.replace(/^(?:[$€£¥₱]|PHP|USD|EUR|GBP|AUD|CAD|SGD|JPY|INR)\s*/i, "").replace(/,/g, ""),
      );
      if (!match) return { ok: false, error: `Enter a price for ${field.label}, such as 180 or 180.50.` };
      const cents = Number(match[1] || "0") * 100 + Number((match[2] ?? "").padEnd(2, "0") || "0");
      return { ok: true, data: String(cents) };
    }
    case "date": {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(typed)) {
        return { ok: false, error: `Enter a date for ${field.label}, such as 18 Dec 2026.` };
      }
      const parsed = new Date(`${typed}T12:00:00Z`);
      if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== typed) {
        return { ok: false, error: `Enter a date for ${field.label}, such as 18 Dec 2026.` };
      }
      return { ok: true, data: typed };
    }
    case "yesno":
      const lower = typed.toLowerCase();
      if (lower === "yes" || lower === "no") return { ok: true, data: lower };
      if (["true", "1", "on"].includes(lower)) return { ok: true, data: "yes" };
      if (["false", "0", "off"].includes(lower)) return { ok: true, data: "no" };
      return { ok: false, error: `Choose Yes or No for ${field.label}.` };
    case "choice":
      if (field.choices.length === 0) {
        return { ok: false, error: `Add choices for ${field.label} before you save a value.` };
      }
      return field.choices.includes(typed)
        ? { ok: true, data: typed }
        : { ok: false, error: `Choose one of the choices for ${field.label}.` };
    default:
      return { ok: true, data: typed.slice(0, 2000) };
  }
}

