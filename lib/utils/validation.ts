import { z } from "zod";
import { MODULE_IDS } from "@/lib/modules";
import { defaultBrandColor, modeIds, themeIds } from "@/lib/themes";

const phone = z
  .string()
  .trim()
  .min(7, "Phone number must include a country code, e.g. +1 for the US.")
  .max(20, "Phone number is too long.")
  .regex(/^\+?[0-9][0-9\s().-]{6,19}$/, "Phone number must include a country code, e.g. +1 for the US.");

export const contactInputSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(120, "Name is too long."),
  phone,
  email: z
    .union([z.string().trim().email("Enter a valid email address."), z.literal("")])
    .transform((value) => (value === "" ? null : value)),
  notes: z
    .union([z.string().trim().max(2000, "Notes are too long."), z.literal("")])
    .transform((value) => (value === "" ? null : value)),
  companyName: z
    .union([z.string().trim().max(120, "Company name is too long."), z.literal("")])
    .optional()
    .transform((value) => (value ? value : null)),
});

export type ContactInput = z.infer<typeof contactInputSchema>;

export const messageInputSchema = z.object({
  contactId: z.string().uuid("Choose a contact."),
  channel: z.enum(["sms", "email"]),
  subject: z.string().trim().max(160, "Subject is too long.").optional(),
  body: z
    .string()
    .trim()
    .min(1, "Write a message before sending.")
    .max(1600, "A single message may be at most 1600 characters."),
});

export const tenantSettingsSchema = z.object({
  businessName: z.string().trim().min(1, "Business name is required.").max(120),
  currencyCode: z
    .union([
      z.string().trim().regex(/^[A-Z]{3}$/, "Choose a currency from the list."),
      z.literal(""),
    ])
    .optional(),
  contactName: z.string().trim().max(120).optional(),
  contactEmail: z.union([z.string().trim().email("Enter a valid email address."), z.literal("")]),
  contactPhone: z.union([phone, z.literal("")]),
  notifyEmail: z.union([z.string().trim().email("Enter a valid email address."), z.literal("")]),
  notifyPhone: z.union([phone, z.literal("")]),
  bookingLink: z.union([z.string().trim().url("Enter a full link, starting with https://"), z.literal("")]),
  /** The client's Google review link, edited in their own Settings, not by the admin. */
  reviewLink: z
    .union([z.string().trim().url("Enter a full link, starting with https://"), z.literal("")])
    .optional(),
  businessAddress: z.string().trim().max(200, "Business address is too long.").optional(),
  logoUrl: z
    .union([z.string().trim().url("Enter a full link, starting with https://"), z.literal("")])
    .optional(),
  businessPhone: z.union([phone, z.literal("")]).optional(),
  messageName: z.string().trim().max(120, "Message name is too long.").optional(),
  timezone: z.string().trim().max(60, "Choose a timezone from the list.").optional(),
  /** JSON text; the action parses it with businessHoursSchema. */
  businessHours: z.string().max(4000, "Business hours are too long.").optional(),
  brandColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, `Choose a color in the format ${defaultBrandColor}.`),
  workWord: z.enum(["visit", "session", "call", "project", "booking"]).optional(),
});

const dayHours = z.object({
  closed: z.boolean(),
  open: z.string().regex(/^\d{2}:\d{2}$/, "Enter a time as HH:MM."),
  close: z.string().regex(/^\d{2}:\d{2}$/, "Enter a time as HH:MM."),
});

export const businessHoursSchema = z.object({
  monday: dayHours,
  tuesday: dayHours,
  wednesday: dayHours,
  thursday: dayHours,
  friday: dayHours,
  saturday: dayHours,
  sunday: dayHours,
});

export const tenantServiceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name the service before adding it.")
    .max(120, "A service name may be at most 120 characters."),
});

export const messageCopySchema = z.object({
  copy: z.string().trim().max(1600, "A message may be at most 1600 characters."),
});

export const requestChangesSchema = z.object({
  note: z
    .string()
    .trim()
    .min(1, "Write what needs to change.")
    .max(2000, "The note may be at most 2000 characters."),
});

export const tenantSettingsAdminSchema = tenantSettingsSchema.extend({
  theme: z.enum(themeIds, {
    message: "Choose one of the four theme families.",
  }),
  mode: z.enum(modeIds, { message: "Choose Light or Dark." }),
});

/** The Add client form (Clients and onboarding spec section 3). */
export const createClientSchema = z
  .object({
    businessName: z
      .string()
      .trim()
      .min(1, "Business name is required.")
      .max(120, "Business name is too long."),
    businessAddress: z.string().trim().max(200, "Business address is too long."),
    timezone: z.string().trim().max(60, "Choose a timezone from the list."),
    contactName: z
      .string()
      .trim()
      .min(1, "Contact name is required.")
      .max(120, "Contact name is too long."),
    contactEmail: z.string().trim().email("Enter a valid email address."),
    contactPhone: phone,
    plan: z.enum(["starter", "crm_system", "full_automate"], { message: "Choose a plan." }),
    modules: z
      .array(z.string())
      .min(1, "Choose at least one module.")
      .refine(
        (ids) => ids.every((id) => (MODULE_IDS as readonly string[]).includes(id)),
        "One of those modules is not in the registry.",
      ),
    phoneMode: z.enum(["new", "existing"], { message: "Choose how the number is handled." }),
    phoneNumber: z.union([phone, z.literal("")]),
    adminNote: z.string().trim().max(2000, "The note is too long."),
  })
  .superRefine((value, ctx) => {
    if (value.phoneMode === "existing" && value.phoneNumber === "") {
      ctx.addIssue({
        code: "custom",
        path: ["phoneNumber"],
        message: "Enter the client's current business number.",
      });
    }
  });

export type CreateClientInput = z.infer<typeof createClientSchema>;

export const n8nLogSchema = z.object({
  tenantId: z.string().uuid(),
  /** The run the app minted before the call. A repeat is refused (SEC-303). */
  runId: z.string().uuid(),
  leadId: z.string().uuid().nullable().optional(),
  event: z.string().min(1),
  workflow: z.string().min(1),
  channel: z.enum(["sms", "email"]).nullable().optional(),
  to: z.string().nullable().optional(),
  body: z.string().nullable().optional(),
  subject: z.string().nullable().optional(),
  status: z.enum(["ok", "skipped", "failed"]),
  sentAt: z.string().datetime().nullable().optional(),
  durationMs: z.number().int().nonnegative().nullable().optional(),
  n8nExecutionId: z.string().nullable().optional(),
  providerMessageId: z.string().nullable().optional(),
  providerError: z.string().nullable().optional(),
});

export const telephonyWebhookSchema = z.object({
  /** Plivo's per-call id. */
  CallUUID: z.string().optional(),
  /** Twilio's per-call id. Both survive a provider retry of the same call. */
  CallSid: z.string().optional(),
  CallStatus: z.string().optional(),
  From: z.string().optional(),
  To: z.string().optional(),
  CallDuration: z.string().optional(),
  Direction: z.string().optional(),
  tenant: z.string().optional(),
});

/** The same pattern as the check constraint on guides.slug. */
const guideSlug = z
  .string()
  .trim()
  .max(100, "That guide address is too long.")
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "That guide address is not valid.");

export const guideVoteSchema = z.object({
  slug: guideSlug,
  helpful: z.boolean(),
});

export const guideViewSchema = z.object({
  slug: guideSlug,
  source: z.enum(["help_centre", "ticket_form", "direct"]),
  sessionId: z.string().uuid("A ticket form session must be a UUID.").nullable(),
});

/** Turn a Zod failure into the field-level message the form shows. */
export function firstIssue(error: z.ZodError): string {
  return error.issues[0]?.message ?? "Check the highlighted field and try again.";
}
