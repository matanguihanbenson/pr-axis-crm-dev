/**
 * The words, the token rule and the input rule of the one public website form.
 * No database call lives here, so the page, the action and the tests share one
 * set of rules.
 */

import { z } from "zod";

export const WEBSITE_FORM = {
  title: "Send a message",
  unavailable: "This form is not available.",
  intro: "Send a message to",
  name: "Your name",
  email: "Email",
  phone: "Phone (optional)",
  message: "Message (optional)",
  send: "Send",
  sending: "Sending…",
  sent: "Thank you. We will get back to you.",
  refused: "Your message was not sent. Try again.",
  tooLong: "That field is too long.",
  spam: "Your message was not sent. Try again.",
  cardTitle: "Website form",
  cardBody: "Put this form on your own website. A new message becomes a lead here.",
  makeLink: "Make form link",
  copyLabel: "Copy form link",
  off: "Turn the form off",
  offTitle: "Turn the form off",
  offBody: "This form will stop working. Turn it on again later if you need it.",
  offConfirm: "Turn off",
  offDone: "The form is off.",
  offFailed: "The form could not be turned off.",
  linkFailed: "The link could not be made.",
} as const;

/** The only token shape the page reads, checked before any database call. */
const TOKEN_LENGTH = 48;
const TOKEN_PATTERN = new RegExp(`^[0-9a-f]{${TOKEN_LENGTH}}$`, "i");

export function isWebsiteFormToken(value: string | null | undefined): boolean {
  return typeof value === "string" && value.length === TOKEN_LENGTH && TOKEN_PATTERN.test(value);
}

export function websiteFormLink(token: string, origin?: string): string {
  const base = (origin ?? process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/+$/, "");
  return `${base}/f/${token}`;
}

export const WEBSITE_FORM_LIMITS = {
  name: 120,
  email: 254,
  phone: 40,
  message: 2000,
} as const;

/**
 * Every field has a cap, and the honeypot is a field a person never sees. A
 * filled honeypot is refused before the lead writer runs.
 */
export const websiteFormSchema = z.object({
  token: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(WEBSITE_FORM_LIMITS.name),
  email: z.string().trim().max(WEBSITE_FORM_LIMITS.email).email(),
  phone: z.string().trim().max(WEBSITE_FORM_LIMITS.phone).optional(),
  message: z.string().trim().max(WEBSITE_FORM_LIMITS.message).optional(),
  company: z.string().max(200).optional(),
  turnstileToken: z.string().max(2048).optional(),
});

export type WebsiteFormInput = z.infer<typeof websiteFormSchema>;

/** The note a new lead carries: the message, in the lead's own words. */
export function websiteFormNote(message: string | null | undefined): string | null {
  const text = (message ?? "").trim();
  return text ? text : null;
}
