import { defaultBrandColor } from "@/lib/themes";

/**
 * One definition per field, shared by the Add client form, the Client details
 * edit form, and the onboarding form (onboarding spec section 7). A field that
 * appears in more than one place is defined here once, so a label, a
 * placeholder or a required flag cannot drift between the three forms.
 */

export type FieldType =
  | "text"
  | "email"
  | "tel"
  | "textarea"
  | "select"
  | "color"
  | "file"
  | "hours"
  | "list";

export type FieldDefinition = {
  name: string;
  label: string;
  type: FieldType;
  required: boolean;
  placeholder: string | null;
  defaultValue: string | null;
  help: string | null;
};

const field = (definition: Partial<FieldDefinition> & Pick<FieldDefinition, "name" | "label" | "type" | "required">): FieldDefinition => ({
  placeholder: null,
  defaultValue: null,
  help: null,
  ...definition,
});

/** Section 3, Business. */
export const BUSINESS_FIELDS: readonly FieldDefinition[] = [
  field({
    name: "businessName",
    label: "Business name",
    type: "text",
    required: true,
    placeholder: "e.g. Smith Plumbing",
  }),
  field({
    name: "businessAddress",
    label: "Business address",
    type: "text",
    required: false,
    placeholder: "Street, city, state, ZIP",
  }),
  field({
    name: "timezone",
    label: "Timezone",
    type: "select",
    required: false,
    defaultValue: "America/New_York",
  }),
  field({
    name: "businessHours",
    label: "Business hours",
    type: "hours",
    required: false,
  }),
];

/** Section 3, Contact. These are the owner's details, not the business number. */
export const CONTACT_FIELDS: readonly FieldDefinition[] = [
  field({
    name: "contactName",
    label: "Contact name",
    type: "text",
    required: true,
    placeholder: "The owner's full name",
  }),
  field({
    name: "contactEmail",
    label: "Contact email",
    type: "email",
    required: true,
    placeholder: "owner@business.com",
  }),
  field({
    name: "contactPhone",
    label: "Contact phone",
    type: "tel",
    required: true,
    placeholder: "(555) 123-4567",
  }),
];

/** Onboarding step 2, Branding. */
export const BRANDING_FIELDS: readonly FieldDefinition[] = [
  field({
    name: "logoUrl",
    label: "Logo",
    type: "file",
    required: false,
    help: "PNG or JPG, up to 2 MB.",
  }),
  field({
    name: "brandColor",
    label: "Brand color",
    type: "color",
    required: false,
    defaultValue: defaultBrandColor,
  }),
  field({
    name: "messageName",
    label: "Message name",
    type: "text",
    required: false,
    placeholder: "The name customers see on your messages",
  }),
];

/** Onboarding step 3, Contact info. */
export const ONBOARDING_CONTACT_FIELDS: readonly FieldDefinition[] = [
  field({ name: "businessPhone", label: "Business phone", type: "tel", required: false }),
  field({ name: "replyEmail", label: "Reply email", type: "email", required: false }),
  field({ name: "ownerName", label: "Owner name", type: "text", required: false }),
];

/** Onboarding step 4, Services and message copy. */
export const SERVICES_FIELDS: readonly FieldDefinition[] = [
  field({ name: "services", label: "Services", type: "list", required: false }),
  field({ name: "missedCallCopy", label: "Missed-call text-back message", type: "textarea", required: false }),
  field({ name: "instantReplyCopy", label: "Instant reply message", type: "textarea", required: false }),
];

export const ALL_FIELDS: readonly FieldDefinition[] = [
  ...BUSINESS_FIELDS,
  ...CONTACT_FIELDS,
  ...BRANDING_FIELDS,
  ...ONBOARDING_CONTACT_FIELDS,
  ...SERVICES_FIELDS,
];

export function getField(name: string): FieldDefinition | undefined {
  return ALL_FIELDS.find((definition) => definition.name === name);
}

export const TIMEZONE_NOT_SET = "not_set";

export const CURRENCY_OPTIONS = [
  { value: "USD", label: "USD - US dollar" },
  { value: "PHP", label: "PHP - Philippine peso" },
  { value: "EUR", label: "EUR - Euro" },
  { value: "GBP", label: "GBP - British pound" },
  { value: "AUD", label: "AUD - Australian dollar" },
  { value: "CAD", label: "CAD - Canadian dollar" },
  { value: "SGD", label: "SGD - Singapore dollar" },
  { value: "JPY", label: "JPY - Japanese yen" },
  { value: "INR", label: "INR - Indian rupee" },
] as const;

/**
 * The tenant timezone is optional. The picker lists the US zones first, then
 * every other zone the browser knows, so the list needs no copy of its own.
 */
export function timezoneOptions(): string[] {
  const zones = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("timeZone") : [];
  const us = zones.filter((zone) => zone.startsWith("America/") && US_ZONE_NAMES.includes(zone));
  const rest = zones.filter((zone) => !us.includes(zone));
  return [...us, ...rest];
}

const US_ZONE_NAMES = [
  "America/New_York",
  "America/Chicago",
  "America/Denver",
  "America/Phoenix",
  "America/Los_Angeles",
  "America/Anchorage",
  "Pacific/Honolulu",
];

export type BusinessHours = {
  monday: DayHours;
  tuesday: DayHours;
  wednesday: DayHours;
  thursday: DayHours;
  friday: DayHours;
  saturday: DayHours;
  sunday: DayHours;
};

export type DayHours = { closed: boolean; open: string; close: string };

/**
 * Read stored hours into the editor's shape. A tenant that never set them
 * starts closed on every day rather than pretending to open at a guessed time.
 */
export function businessHoursFrom(value: unknown): BusinessHours {
  const source = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const hours = {} as BusinessHours;
  for (const { key } of DAYS) {
    const raw = source[key];
    const day = typeof raw === "object" && raw !== null ? (raw as Record<string, unknown>) : {};
    hours[key] = {
      closed: day.closed === true,
      open: typeof day.open === "string" ? day.open : "09:00",
      close: typeof day.close === "string" ? day.close : "17:00",
    };
  }
  return hours;
}

export const DAYS: ReadonlyArray<{ key: keyof BusinessHours; label: string }> = [
  { key: "monday", label: "Monday" },
  { key: "tuesday", label: "Tuesday" },
  { key: "wednesday", label: "Wednesday" },
  { key: "thursday", label: "Thursday" },
  { key: "friday", label: "Friday" },
  { key: "saturday", label: "Saturday" },
  { key: "sunday", label: "Sunday" },
];
