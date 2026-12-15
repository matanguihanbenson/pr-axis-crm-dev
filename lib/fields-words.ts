/**
 * The words and the type rules of a custom field. Pure, so a client component
 * can read the list of types and check a typed value without a server import.
 */

export type FieldType = "text" | "number" | "money" | "date" | "yesno" | "choice";
export type RecordType = "person" | "deal" | "company" | "visit" | "task";
export type FieldRecordType = "person" | "deal" | "company";

export const FIELD_RECORDS: Array<{ value: FieldRecordType; label: string; noun: string }> = [
  { value: "person", label: "Person", noun: "person" },
  { value: "deal", label: "Deal", noun: "deal" },
  { value: "company", label: "Company", noun: "company" },
];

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
export function fieldNoun(recordType: FieldRecordType): string {
  return FIELD_RECORDS.find((entry) => entry.value === recordType)?.noun ?? "person";
}

export function noFieldsSentence(recordType: FieldRecordType = "person"): string {
  return `No field yet. Press Add a field to keep one of your own facts on a ${fieldNoun(recordType)}.`;
}

export function fieldLimitSentence(recordType: FieldRecordType = "person"): string {
  return `This business has ${FIELD_LIMIT} fields for a ${fieldNoun(recordType)}. Set one aside to add another.`;
}

export const FIELD_LIMIT_SENTENCE = fieldLimitSentence("person");

/** Form inputs show money in whole units, while storage keeps cents. */
export function fieldInputValues(fields: FieldWithValue[]): Record<string, string> {
  const values: Record<string, string> = {};
  for (const field of fields) {
    values[field.id] =
      field.type === "money" && field.value ? String(Number(field.value) / 100) : (field.value ?? "");
  }
  return values;
}

export function fieldsWithValues(
  fields: FieldDef[],
  values: Record<string, string> | undefined,
): FieldWithValue[] {
  return fields.map((field) => ({ ...field, value: values?.[field.id] ?? null }));
}

/**
 * One list of field names and kinds that must never become a custom field:
 * health data and identity documents. The field form and the importer both call
 * this list, so there is one rule and one sentence.
 */
export type RefusedFieldKind = "health" | "identity";
export type RefusedFieldTerm = { term: string; kind: RefusedFieldKind };

export const REFUSED_FIELD_TERMS: readonly RefusedFieldTerm[] = [
  // Health, English and common spellings.
  { term: "blood type", kind: "health" },
  { term: "bloodtype", kind: "health" },
  { term: "blood group", kind: "health" },
  { term: "bloodgroup", kind: "health" },
  { term: "blood pressure", kind: "health" },
  { term: "blood sugar", kind: "health" },
  { term: "blood test", kind: "health" },
  { term: "allergy", kind: "health" },
  { term: "allergies", kind: "health" },
  { term: "allergic", kind: "health" },
  { term: "diagnosis", kind: "health" },
  { term: "diagnoses", kind: "health" },
  { term: "diagnose", kind: "health" },
  { term: "diagnostic", kind: "health" },
  { term: "medical", kind: "health" },
  { term: "medical history", kind: "health" },
  { term: "medical condition", kind: "health" },
  { term: "medical notes", kind: "health" },
  { term: "medical record", kind: "health" },
  { term: "health", kind: "health" },
  { term: "health notes", kind: "health" },
  { term: "health condition", kind: "health" },
  { term: "health information", kind: "health" },
  { term: "health insurance", kind: "health" },
  { term: "patient", kind: "health" },
  { term: "prescription", kind: "health" },
  { term: "prescriptions", kind: "health" },
  { term: "medication", kind: "health" },
  { term: "medications", kind: "health" },
  { term: "medicine", kind: "health" },
  { term: "treatment", kind: "health" },
  { term: "treatment plan", kind: "health" },
  { term: "therapy", kind: "health" },
  { term: "therapist", kind: "health" },
  { term: "symptom", kind: "health" },
  { term: "symptoms", kind: "health" },
  { term: "illness", kind: "health" },
  { term: "disease", kind: "health" },
  { term: "disability", kind: "health" },
  { term: "doctor", kind: "health" },
  { term: "doctors notes", kind: "health" },
  { term: "hospital", kind: "health" },
  { term: "surgery", kind: "health" },
  { term: "pregnancy", kind: "health" },
  { term: "pregnant", kind: "health" },
  { term: "hiv", kind: "health" },
  { term: "cancer", kind: "health" },
  { term: "diabetes", kind: "health" },
  { term: "asthma", kind: "health" },
  { term: "mental health", kind: "health" },
  { term: "vaccine", kind: "health" },
  { term: "vaccination", kind: "health" },
  { term: "immunization", kind: "health" },
  { term: "lab result", kind: "health" },
  { term: "lab results", kind: "health" },
  { term: "x ray", kind: "health" },
  { term: "ecg", kind: "health" },
  { term: "ekg", kind: "health" },
  { term: "bmi", kind: "health" },
  { term: "haemoglobin", kind: "health" },
  { term: "hemoglobin", kind: "health" },
  { term: "insurance claim", kind: "health" },
  // Health, other languages and spellings.
  { term: "golongan darah", kind: "health" },
  { term: "kumpulan darah", kind: "health" },
  { term: "jenis darah", kind: "health" },
  { term: "tekanan darah", kind: "health" },
  { term: "darah", kind: "health" },
  { term: "penyakit", kind: "health" },
  { term: "ubat", kind: "health" },
  { term: "preskripsi", kind: "health" },
  { term: "rawatan", kind: "health" },
  { term: "alergi", kind: "health" },
  { term: "gejala", kind: "health" },
  { term: "doktor", kind: "health" },
  { term: "uri ng dugo", kind: "health" },
  { term: "pangkat ng dugo", kind: "health" },
  { term: "presyon ng dugo", kind: "health" },
  { term: "sakit", kind: "health" },
  { term: "karamdaman", kind: "health" },
  { term: "gamot", kind: "health" },
  { term: "reseta", kind: "health" },
  { term: "ospital", kind: "health" },
  { term: "pasaporte", kind: "health" },
  { term: "alergya", kind: "health" },
  { term: "sintomas", kind: "health" },
  { term: "pagbubuntis", kind: "health" },
  { term: "tipo de sangre", kind: "health" },
  { term: "grupo sanguineo", kind: "health" },
  { term: "presion arterial", kind: "health" },
  { term: "diagnostico", kind: "health" },
  { term: "alergia", kind: "health" },
  { term: "medicamento", kind: "health" },
  { term: "medicamentos", kind: "health" },
  { term: "receta", kind: "health" },
  { term: "tratamiento", kind: "health" },
  { term: "enfermedad", kind: "health" },
  { term: "sintoma", kind: "health" },
  { term: "seguro social", kind: "identity" },
  // Identity documents and numbers.
  { term: "mykad", kind: "identity" },
  { term: "my kad", kind: "identity" },
  { term: "ic number", kind: "identity" },
  { term: "ic no", kind: "identity" },
  { term: "no ic", kind: "identity" },
  { term: "no kp", kind: "identity" },
  { term: "kad pengenalan", kind: "identity" },
  { term: "nric", kind: "identity" },
  { term: "fin number", kind: "identity" },
  { term: "identity card", kind: "identity" },
  { term: "identity number", kind: "identity" },
  { term: "identity document", kind: "identity" },
  { term: "proof of identity", kind: "identity" },
  { term: "id card", kind: "identity" },
  { term: "national id", kind: "identity" },
  { term: "national identity", kind: "identity" },
  { term: "government id", kind: "identity" },
  { term: "citizen id", kind: "identity" },
  { term: "passport", kind: "identity" },
  { term: "passport number", kind: "identity" },
  { term: "driver license", kind: "identity" },
  { term: "drivers license", kind: "identity" },
  { term: "driving license", kind: "identity" },
  { term: "driving licence", kind: "identity" },
  { term: "license number", kind: "identity" },
  { term: "licence number", kind: "identity" },
  { term: "ssn", kind: "identity" },
  { term: "social security", kind: "identity" },
  { term: "sss number", kind: "identity" },
  { term: "sss", kind: "identity" },
  { term: "philhealth", kind: "identity" },
  { term: "phil health", kind: "identity" },
  { term: "gsis", kind: "identity" },
  { term: "pag ibig", kind: "identity" },
  { term: "umid", kind: "identity" },
  { term: "tin", kind: "identity" },
  { term: "tax id", kind: "identity" },
  { term: "aadhaar", kind: "identity" },
  { term: "aadhar", kind: "identity" },
  { term: "pan card", kind: "identity" },
  { term: "ktp", kind: "identity" },
  { term: "nik number", kind: "identity" },
  { term: "cccd", kind: "identity" },
  { term: "cmnd", kind: "identity" },
  { term: "national insurance", kind: "identity" },
  { term: "tax file number", kind: "identity" },
  { term: "tfn", kind: "identity" },
  { term: "medicare number", kind: "identity" },
  { term: "health card", kind: "identity" },
  { term: "insurance number", kind: "identity" },
  { term: "birth certificate", kind: "identity" },
  { term: "voter id", kind: "identity" },
  { term: "voters id", kind: "identity" },
  { term: "residence permit", kind: "identity" },
  { term: "alien registration", kind: "identity" },
];

function fieldTermWords(value: string): string[] {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['\u2019]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

const REFUSED_FIELD_MATCHERS = REFUSED_FIELD_TERMS.map((entry) => {
  const words = fieldTermWords(entry.term);
  return { kind: entry.kind, words, compact: words.join("") };
});

/** The kind of refused information a field name names, or null when it is allowed. */
export function refusedFieldKind(label: string): RefusedFieldKind | null {
  const words = fieldTermWords(label);
  if (words.length === 0) return null;
  const compact = words.join("");
  for (const entry of REFUSED_FIELD_MATCHERS) {
    if (entry.compact.length >= 4 && compact.includes(entry.compact)) return entry.kind;
    for (let start = 0; start <= words.length - entry.words.length; start += 1) {
      if (entry.words.every((word, offset) => words[start + offset] === word)) return entry.kind;
    }
  }
  return null;
}

/** The one plain refusal sentence for a column or a field the app will not keep. */
export function refusedFieldSentence(label: string, noun: "column" | "field" = "field"): string {
  const action = noun === "column" ? "imported" : "added";
  return `The ${noun} named ${label} was not ${action}. This kind of information is not kept.`;
}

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

