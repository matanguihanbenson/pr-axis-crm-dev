/**
 * A quote template keeps the shape of a quote: its line descriptions, their
 * quantities and their prices. It holds no customer, number or date. This file
 * has no database call, so the screen and the action share the words and the
 * reading of what was stored.
 */

import { z } from "zod";

export const QUOTE_TEMPLATE_LIMITS = {
  nameMax: 80,
  maxTemplates: 20,
  maxLines: 60,
} as const;

export const QUOTE_TEMPLATE_COPY = {
  save: "Save as a template",
  saveTitle: "Save these lines as a template",
  saveBody:
    "The template keeps the lines, their descriptions, their quantities and their prices. It keeps no customer, no number and no dates.",
  nameLabel: "Template name",
  nameHint: "Filled from the quote title. Change it if you like.",
  savePress: "Save template",
  saving: "Saving the template...",
  saved: "Template saved",
  savedDetail: (name: string) => `${name} is ready to use on a new quote.`,
  saveFailed: "The template was not saved. Try again.",
  nameMissing: "Add a name for the template.",
  nameTooLong: "Use 80 characters or fewer for the name.",
  noLines: "This quote has no lines to keep.",
  full: "You have 20 templates. Remove one before you save another.",
  unavailable: "Templates are not available for this business right now.",
  newFrom: "New from a template",
  pickTitle: "New quote from a template",
  pickBody: "Pick a template. The quote opens as a draft with its lines filled, and you choose the person.",
  pickEmpty: "No template is saved yet. Open a quote and press Save as a template.",
  use: "Use this template",
  remove: "Remove",
  removeTitle: (name: string) => `Remove the template ${name}?`,
  removeBody:
    "This removes the template only. Quotes already made from it keep their lines.",
  removePress: "Remove template",
  removeDone: "Template removed",
  removeDoneDetail: (name: string) => `${name} is no longer in your templates.`,
  removeFailed: "The template was not removed. Nothing changed. Try again.",
  countOne: "1 template",
  countMany: (count: number) => `${count} templates`,
  lineCount: (count: number) => (count === 1 ? "1 line" : `${count} lines`),
} as const;

export type QuoteTemplateLine = {
  description: string;
  quantity: number;
  unitPriceCents: number;
};

export type QuoteTemplate = {
  id: string;
  name: string;
  lines: QuoteTemplateLine[];
  createdAt: string;
};

const lineSchema = z.object({
  description: z.string().trim().min(1).max(200),
  quantity: z.number().min(1).max(100000),
  unitPriceCents: z.number().int().min(0).max(100000000),
});

const templateSchema = z.object({
  id: z.string().min(1).max(64),
  name: z.string().trim().min(1).max(QUOTE_TEMPLATE_LIMITS.nameMax),
  lines: z.array(lineSchema).min(1).max(QUOTE_TEMPLATE_LIMITS.maxLines),
  createdAt: z.string().min(1).max(40),
});

const listSchema = z.array(templateSchema).max(QUOTE_TEMPLATE_LIMITS.maxTemplates);

/** What a stored config value holds. A bad row is dropped, never shown broken. */
export function parseQuoteTemplates(raw: unknown): QuoteTemplate[] {
  const parsed = listSchema.safeParse(raw);
  return parsed.success ? parsed.data : [];
}

export function templateNameProblem(name: string): string | null {
  const trimmed = name.trim();
  if (!trimmed) return QUOTE_TEMPLATE_COPY.nameMissing;
  if (trimmed.length > QUOTE_TEMPLATE_LIMITS.nameMax) return QUOTE_TEMPLATE_COPY.nameTooLong;
  return null;
}

/** A price the quote form types, from the stored cents. */
export function priceFromCents(cents: number): string {
  return (cents / 100).toFixed(2);
}

export function templateSeed(template: QuoteTemplate): {
  title: string;
  lines: Array<{ description: string; quantity: string; price: string }>;
} {
  return {
    title: template.name,
    lines: template.lines.map((line) => ({
      description: line.description,
      quantity: String(Number(line.quantity)),
      price: priceFromCents(line.unitPriceCents),
    })),
  };
}
