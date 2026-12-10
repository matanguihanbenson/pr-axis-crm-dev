import { z } from "zod";
import { defaultBrandColor } from "@/lib/themes";
import { DAYS, TIMEZONE_NOT_SET, type BusinessHours } from "./onboarding-fields";

/**
 * One shape for the five-step stepper, shared by the pages, the actions and the
 * client form. The step keys match onboarding_progress.step.
 */

export const STEP_KEYS = ["business", "hours", "contact", "services", "brand"] as const;
export type StepKey = (typeof STEP_KEYS)[number];

export const STEP_LABEL: Record<StepKey | "done", string> = {
  business: "Business details",
  hours: "Opening hours",
  contact: "Contact info",
  services: "Services",
  brand: "Brand and messages",
  done: "Done",
};

export const TOTAL_STEPS = 5;

/** The two automations with editable copy in v1, approved 29 November 2026. */
export const DEFAULT_MESSAGE_COPY = {
  missedCallCopy:
    "Hi, this is {{business_name}}. Sorry we missed your call. How can we help? Reply here and we will get back to you shortly.",
  instantReplyCopy:
    "Hi, thanks for reaching out to {{business_name}}. We got your message and will reply shortly.",
} as const;

export const INTEGRATIONS_LINE =
  "We'll connect your Facebook, Instagram, WhatsApp, and calendar together on a quick call. No need to do it here.";

export const COPY_NOTE =
  "These are the defaults. Edit them to sound like you, or leave them as they are.";

export const SUBMIT_NOTICE =
  "Thanks, your onboarding is in. We'll review it and get you live shortly. Need to change something? Re-open onboarding any time before we approve you. After that, change it in your app Settings, or message us and we'll re-open it for you.";

export const HOURS_LATER_NOTE =
  "You can set these later. If they are still empty when you set up your booking page, we'll remind you to add them before taking bookings.";

export const CODE_ERRORS = {
  incorrect: "That code is incorrect. Check the code and try again.",
  expired: "That code expired. Ask pr-axis to send a new one.",
  submitted: "Onboarding is already submitted. If you need to change something, contact pr-axis.",
  locked: "Too many attempts. Try again in 15 minutes.",
} as const;

const dayHours = z.object({
  closed: z.boolean(),
  open: z.string().regex(/^\d{2}:\d{2}$/, "Enter a time as HH:MM."),
  close: z.string().regex(/^\d{2}:\d{2}$/, "Enter a time as HH:MM."),
});

export const businessStepSchema = z.object({
  template: z.enum(["standard", "appointment"]).optional(),
  businessName: z
    .string()
    .trim()
    .min(1, "Business name is required.")
    .max(120, "Business name is too long."),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .min(1, "The client URL is required.")
    .max(60, "The client URL is too long.")
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, "Use lowercase letters, numbers and single hyphens."),
  businessAddress: z.string().trim().max(200, "Business address is too long."),
  logoUrl: z
    .union([z.string().trim().url("The logo address is not a full link."), z.literal("")])
    .optional(),
});

export type BusinessStep = z.infer<typeof businessStepSchema>;

const hoursShape = z.object({
  timezone: z.string().trim().max(60, "Choose a timezone from the list."),
  businessHours: z
    .object({
      monday: dayHours,
      tuesday: dayHours,
      wednesday: dayHours,
      thursday: dayHours,
      friday: dayHours,
      saturday: dayHours,
      sunday: dayHours,
    })
    .nullable(),
  skipped: z.boolean().optional(),
});

export const hoursStepSchema = hoursShape;
export type HoursStep = z.infer<typeof hoursStepSchema>;

export const contactStepSchema = z.object({
  businessPhone: z
    .string()
    .trim()
    .min(1, "Business phone is required.")
    .max(20, "Phone number is too long."),
  replyEmail: z.string().trim().min(1, "Reply email is required.").email("Enter a valid email address."),
  ownerName: z.string().trim().min(1, "Owner name is required.").max(120, "Owner name is too long."),
});

export type ContactStep = z.infer<typeof contactStepSchema>;

export const servicesStepSchema = z.object({
  services: z
    .array(z.string().trim().min(1, "Name the service before adding it.").max(120))
    .max(50, "A list of 50 services or fewer."),
  missedCallCopy: z.string().trim().max(1600, "The message is too long."),
  instantReplyCopy: z.string().trim().max(1600, "The message is too long."),
});

export type ServicesStep = z.infer<typeof servicesStepSchema>;

export const brandStepSchema = z.object({
  brandColor: z
    .string()
    .trim()
    .regex(/^#[0-9a-fA-F]{6}$/, `Choose a color in the format ${defaultBrandColor}.`),
  messageName: z.string().trim().max(120, "Message name is too long."),
});

export type BrandStep = z.infer<typeof brandStepSchema>;

export type StepperTenantDefaults = {
  businessName: string;
  slug: string;
  businessAddress: string;
  timezone: string;
  businessPhone: string;
  contactEmail: string;
  contactName: string;
  logoUrl: string;
  brandColor: string;
  messageName: string;
  services: string[];
};

export type StepAnswers = {
  business: BusinessStep | null;
  hours: HoursStep | null;
  contact: ContactStep | null;
  services: ServicesStep | null;
  brand: BrandStep | null;
};

export type StepCompletion = Record<StepKey, boolean>;

export const EMPTY_STEP_ANSWERS: StepAnswers = {
  business: null,
  hours: null,
  contact: null,
  services: null,
  brand: null,
};

export function defaultBusinessHours(): BusinessHours {
  return Object.fromEntries(
    DAYS.map(({ key }) => [key, { closed: false, open: "09:00", close: "17:00" }]),
  ) as BusinessHours;
}

export function closedBusinessHours(): BusinessHours {
  return Object.fromEntries(
    DAYS.map(({ key }) => [key, { closed: true, open: "09:00", close: "17:00" }]),
  ) as BusinessHours;
}

export function nextStep(step: StepKey): StepKey | "done" {
  const index = STEP_KEYS.indexOf(step);
  return STEP_KEYS[index + 1] ?? "done";
}

export function previousStep(step: StepKey): StepKey | null {
  const index = STEP_KEYS.indexOf(step);
  return index > 0 ? (STEP_KEYS[index - 1] ?? null) : null;
}

export function firstIncompleteStep(completion: StepCompletion): StepKey | "done" {
  return STEP_KEYS.find((step) => !completion[step]) ?? "done";
}

export const TIMEZONE_DEFAULT = "America/New_York";

export function timezoneFrom(saved: string | null | undefined): string {
  if (!saved) return TIMEZONE_DEFAULT;
  return saved === null ? TIMEZONE_NOT_SET : saved;
}
