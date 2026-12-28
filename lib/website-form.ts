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

/** The page name shape a link can carry: lower case words joined by hyphens. */
const PAGE_NAME_PATTERN = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;

export function isWebsiteFormPageName(value: string | null | undefined): boolean {
  return typeof value === "string" && PAGE_NAME_PATTERN.test(value);
}

export function isWebsiteFormToken(value: string | null | undefined): boolean {
  return typeof value === "string" && value.length === TOKEN_LENGTH && TOKEN_PATTERN.test(value);
}

export function websiteFormLink(token: string, origin?: string): string {
  const base = (origin ?? process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/+$/, "");
  return `${base}/f/${token}`;
}

/**
 * The short page link Ana can put in a bio. The page name is the business link
 * name, so one name covers the page and the booking link and no second name can
 * drift from it.
 */
export function websiteFormPageLink(pageName: string, origin?: string): string {
  const base = (origin ?? process.env.NEXT_PUBLIC_APP_URL ?? "").replace(/\/+$/, "");
  return `${base}/book/${pageName}`;
}

/**
 * The page name rules, written once and used before a save and before a render.
 * The name is the business's own word, so it may not take an app path.
 */
export const PAGE_NAME_RULES = {
  min: 3,
  max: 40,
} as const;

export const RESERVED_PAGE_NAMES = [
  "admin",
  "api",
  "app",
  "book",
  "booking",
  "dashboard",
  "f",
  "help",
  "i",
  "join",
  "login",
  "logout",
  "manage",
  "onboarding",
  "preview",
  "q",
  "review",
  "s",
  "settings",
  "signup",
] as const;

export const PAGE_NAME = {
  label: "Page name",
  hint: "3 to 40 characters. Lowercase letters, numbers and single dashes.",
  save: "Save page name",
  saving: "Saving the page name...",
  saved: "Page name saved",
  savedDetail: (link: string) => `Your page link is now ${link}.`,
  tooShort: "Use at least 3 characters.",
  tooLong: "Use 40 characters or fewer.",
  shape: "Use lowercase letters, numbers and dashes.",
  dashes: "Use single dashes, and no dash at either end.",
  taken: "That page name is already used.",
  reserved: "That page name is reserved. Choose another one.",
  failed: "The page name was not saved. Try again.",
  fallback: (businessLinkName: string) =>
    `Leave it empty to use your business link name, ${businessLinkName}.`,
} as const;

const PAGE_NAME_SHAPE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * What is wrong with a page name, in plain words, or null when it can be saved.
 * The order matches what a person reads first: length, then letters, then
 * dashes, then a word the app already uses.
 */
export function pageNameProblem(value: string): string | null {
  const name = value.trim();
  if (name.length < PAGE_NAME_RULES.min) return PAGE_NAME.tooShort;
  if (name.length > PAGE_NAME_RULES.max) return PAGE_NAME.tooLong;
  if (/[^a-z0-9-]/.test(name)) return PAGE_NAME.shape;
  if (!PAGE_NAME_SHAPE.test(name)) return PAGE_NAME.dashes;
  if ((RESERVED_PAGE_NAMES as readonly string[]).includes(name)) return PAGE_NAME.reserved;
  return null;
}

export const WEBSITE_FORM_PAGE = {
  title: "Talk to us",
  intro: "Send your name, your email and what you need. We will be in touch.",
  unavailable: "This page is not available.",
  linkLabel: "Your page link",
  formLinkLabel: "Website form link",
  copyLabel: "Copy link",
  pageNameLine: (pageName: string) =>
    `The page name is your business link name, ${pageName}. Change it with your business details.`,
  pageOff: "Turn the page on to share this link.",
  made: "The page is on.",
} as const;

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
  /** Set by the public page, so it takes the tighter one-a-minute budget. */
  via: z.enum(["page"]).optional(),
});

export type WebsiteFormInput = z.infer<typeof websiteFormSchema>;

/** The note a new lead carries: the message, in the lead's own words. */
export function websiteFormNote(message: string | null | undefined): string | null {
  const text = (message ?? "").trim();
  return text ? text : null;
}
