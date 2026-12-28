import { z } from "zod";
import { defaultBrandColor, themeIds, themeLabels, themes } from "@/lib/themes";

export const EMAIL_TEMPLATE_KINDS = ["general", "new_leads", "receipt", "invoice"] as const;
export type EmailTemplateKind = (typeof EMAIL_TEMPLATE_KINDS)[number];

export const EMAIL_TEMPLATE_KIND_LABELS: Record<EmailTemplateKind, string> = {
  general: "General message",
  new_leads: "New leads notice",
  receipt: "Payment receipt",
  invoice: "Invoice email",
};

export const EMAIL_FONTS = [
  {
    id: "sans",
    label: "App sans",
    stack:
      "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
  },
  {
    id: "serif",
    label: "Serif",
    stack: "Georgia, 'Times New Roman', Times, serif",
  },
  {
    id: "mono",
    label: "Mono",
    stack: "'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace",
  },
  {
    id: "rounded",
    label: "Rounded sans",
    stack: "'Arial Rounded MT Bold', 'Trebuchet MS', Verdana, Arial, sans-serif",
  },
] as const;

export const EMAIL_FONT_IDS = ["sans", "serif", "mono", "rounded"] as const;
export type EmailFont = (typeof EMAIL_FONT_IDS)[number];

export const EMAIL_WIDTH_IDS = ["narrow", "wide"] as const;
export type EmailWidth = (typeof EMAIL_WIDTH_IDS)[number];
export const EMAIL_WIDTHS = [
  { id: "narrow", label: "Narrow (600)", width: 600 },
  { id: "wide", label: "Wide (640)", width: 640 },
] as const;
export const EMAIL_WIDTH_PX: Record<EmailWidth, number> = { narrow: 600, wide: 640 };

export type EmailColorSettingKey =
  | "pageBackground"
  | "contentBackground"
  | "textColor"
  | "accentColor";

export const EMAIL_COLOR_SETTINGS = [
  { key: "pageBackground", label: "Page background" },
  { key: "contentBackground", label: "Content background" },
  { key: "textColor", label: "Text colour" },
  { key: "accentColor", label: "Button colour" },
] as const satisfies ReadonlyArray<{
  key: EmailColorSettingKey;
  label: string;
}>;

export type EmailColorSwatch = { label: string; value: string };

export const EMAIL_DESIGN_DEFAULTS = {
  pageBackground: "#F4F5F6",
  contentBackground: "#FFFFFF",
  textColor: "#17191D",
  accentColor: defaultBrandColor,
  font: "sans",
  width: "narrow",
} as const;

export const EMAIL_DESIGN_SWATCHES: Record<
  EmailColorSettingKey,
  readonly EmailColorSwatch[]
> = {
  pageBackground: [
    { label: "Light page", value: themes.charcoal.light.bg },
    { label: "White", value: themes.charcoal.light.surface },
    { label: "Dark page", value: themes.charcoal.dark.bg },
    { label: "Dark surface", value: themes.charcoal.dark.surface },
  ],
  contentBackground: [
    { label: "White", value: themes.charcoal.light.surface },
    { label: "Light page", value: themes.charcoal.light.bg },
    { label: "Dark surface", value: themes.charcoal.dark.surface },
    { label: "Dark raised", value: themes.charcoal.dark.raised },
  ],
  textColor: [
    { label: "Charcoal text", value: themes.charcoal.light.text },
    { label: "Muted text", value: themes.charcoal.light.muted },
    { label: "Light text", value: themes.charcoal.dark.text },
    { label: "White", value: themes.charcoal.light.surface },
  ],
  accentColor: themeIds.map((id) => ({ label: themeLabels[id], value: themes[id].light.accent })),
};

export const EMAIL_DESIGN_COPY = {
  title: "Design",
  description:
    "Set the colours, font and width for this whole email. These settings save with the template and show in the preview and sent email.",
  reset: "Reset to default",
  lowContrast: "The text may be hard to read on the content background.",
} as const;

export const EMAIL_IMAGE_WIDTH_IDS = ["full", "half"] as const;
export type EmailImageWidth = (typeof EMAIL_IMAGE_WIDTH_IDS)[number];
export const EMAIL_IMAGE_WIDTHS = [
  { id: "full", label: "Full width" },
  { id: "half", label: "Half width" },
] as const;

export const EMAIL_SPACER_SIZE_IDS = ["small", "medium", "large"] as const;
export type EmailSpacerSize = (typeof EMAIL_SPACER_SIZE_IDS)[number];
export const EMAIL_SPACER_SIZES = [
  { id: "small", label: "Small" },
  { id: "medium", label: "Medium" },
  { id: "large", label: "Large" },
] as const;
export const EMAIL_SPACER_HEIGHTS: Record<EmailSpacerSize, number> = {
  small: 8,
  medium: 16,
  large: 32,
};

export const EMAIL_BLOCK_TYPES = [
  "heading",
  "text",
  "button",
  "logo",
  "image",
  "spacer",
  "divider",
  "footer",
] as const;
export type EmailBlockType = (typeof EMAIL_BLOCK_TYPES)[number];

export type EmailHeadingBlock = { type: "heading"; text: string };
export type EmailTextBlock = { type: "text"; text: string };
export type EmailButtonBlock = { type: "button"; label: string; url: string };
export type EmailLogoBlock = { type: "logo" };
export type EmailImageBlock = {
  type: "image";
  url: string;
  alt: string;
  width: EmailImageWidth;
  link: string;
};
export type EmailSpacerBlock = { type: "spacer"; size: EmailSpacerSize };
export type EmailDividerBlock = { type: "divider" };
export type EmailFooterBlock = { type: "footer"; text: string };

export type EmailBlock =
  | EmailHeadingBlock
  | EmailTextBlock
  | EmailButtonBlock
  | EmailLogoBlock
  | EmailImageBlock
  | EmailSpacerBlock
  | EmailDividerBlock
  | EmailFooterBlock;

export type EmailTemplateDraft = {
  name: string;
  kind: EmailTemplateKind;
  subject: string;
  blocks: EmailBlock[];
  pageBackground: string;
  contentBackground: string;
  textColor: string;
  accentColor: string;
  font: EmailFont;
  width: EmailWidth;
};

export type EmailTemplateRecord = EmailTemplateDraft & {
  id: string;
  tenantId: string;
  createdAt: string;
  updatedAt: string;
};

export type EmailBusinessFacts = {
  name: string;
  phone: string;
  email: string;
  bookingLink: string;
  logoUrl: string | null;
};

export type EmailCustomerSample = {
  name: string;
  email: string;
};

export const SAMPLE_CUSTOMER: EmailCustomerSample = {
  name: "Ana Cruz",
  email: "ana.cruz@example.com",
};

export const EMAIL_PREVIEW_SAMPLE = {
  name: "Maria Santos",
  email: "maria.santos@example.com",
  businessName: "Northline Studio",
} as const;

export const EMAIL_PREVIEW_SAMPLE_LINE =
  "Sample details are used: Maria Santos, Northline Studio.";

export const EMAIL_TEMPLATE_NAME_MAX_LENGTH = 80;
export const EMAIL_COPY_PREFIX = "Copy of ";

export function copyEmailTemplateName(name: string): string {
  const room = EMAIL_TEMPLATE_NAME_MAX_LENGTH - EMAIL_COPY_PREFIX.length;
  return `${EMAIL_COPY_PREFIX}${name.trim().slice(0, room).trimEnd()}`;
}

export const EMAIL_SUBJECT_MAX_LENGTH = 200;
export const EMAIL_SUBJECT_RECOMMENDED_LENGTH = 60;
export const EMAIL_SUBJECT_HINT =
  "One line. Keep it short, about 60 characters or fewer. Tags work here too.";
export const EMAIL_SUBJECT_LONG_NOTE = "Long subject. Shorten it if you can.";

export function emailSubjectCountLabel(subject: string): string {
  return `${subject.length} of ${EMAIL_SUBJECT_MAX_LENGTH} characters`;
}

export function emailSubjectIsLong(subject: string): boolean {
  return subject.length > EMAIL_SUBJECT_RECOMMENDED_LENGTH;
}

export const EMAIL_PREVIEW_WIDTHS = [
  { id: "phone", label: "Phone", width: 375, className: "w-[375px]" },
  { id: "desktop", label: "Desktop", width: 600, className: "w-[600px]" },
] as const;

export type EmailPreviewWidth = (typeof EMAIL_PREVIEW_WIDTHS)[number]["id"];

export const EMAIL_PREVIEW_EMPTY = {
  noSelection: "No template selected.",
  noBody: "This template is empty.",
  noSubject: "No subject yet. Add a subject in the editor.",
} as const;

export type EmailPreviewField = { tag: string; label: string };

export type EmailTemplatePreviewData = {
  subject: string;
  text: string;
  html: string;
  unknownTags: string[];
  missingFields: EmailPreviewField[];
};

export function emailPreviewMissingLine(fields: EmailPreviewField[]): string | null {
  if (fields.length === 0) return null;
  const names = fields.map((field) => `${field.label} (${field.tag})`).join(", ");
  return `No value for ${names}. ${fields.length === 1 ? "It shows" : "They show"} blank in the preview.`;
}

export const MERGE_TAGS = [
  {
    tag: "{{customer.name}}",
    key: "customer.name",
    label: "Customer name",
    description: "The person's full name.",
  },
  {
    tag: "{{customer.email}}",
    key: "customer.email",
    label: "Customer email",
    description: "The person's email address.",
  },
  {
    tag: "{{lead.note}}",
    key: "lead.note",
    label: "What the lead needs",
    description: "The note a new lead sent from your page.",
  },
  {
    tag: "{{lead.link}}",
    key: "lead.link",
    label: "Lead link",
    description: "The link to the new lead.",
  },
  {
    tag: "{{business.name}}",
    key: "business.name",
    label: "Business name",
    description: "Your business name.",
  },
  {
    tag: "{{business.phone}}",
    key: "business.phone",
    label: "Business phone",
    description: "Your business phone.",
  },
  {
    tag: "{{business.email}}",
    key: "business.email",
    label: "Business email",
    description: "Your contact email.",
  },
  {
    tag: "{{business.booking_link}}",
    key: "business.booking_link",
    label: "Booking link",
    description: "Your booking page link.",
  },
  {
    tag: "{{payment.amount}}",
    key: "payment.amount",
    label: "Payment amount",
    description: "The amount paid, with currency.",
  },
  {
    tag: "{{payment.plan}}",
    key: "payment.plan",
    label: "Payment plan",
    description: "The plan or slot that was bought.",
  },
  {
    tag: "{{payment.date}}",
    key: "payment.date",
    label: "Payment date",
    description: "The day the payment was confirmed.",
  },
  {
    tag: "{{invoice.number}}",
    key: "invoice.number",
    label: "Invoice number",
    description: "The invoice number, such as INV-1042.",
  },
  {
    tag: "{{invoice.amount}}",
    key: "invoice.amount",
    label: "Invoice amount",
    description: "The invoice total, with currency.",
  },
  {
    tag: "{{invoice.link}}",
    key: "invoice.link",
    label: "Invoice link",
    description: "The customer's public invoice link.",
  },
  {
    tag: "{{quote.number}}",
    key: "quote.number",
    label: "Quote number",
    description: "The quote number, such as QT-2048.",
  },
  {
    tag: "{{quote.amount}}",
    key: "quote.amount",
    label: "Quote amount",
    description: "The quote total, with currency.",
  },
  {
    tag: "{{quote.link}}",
    key: "quote.link",
    label: "Quote link",
    description: "The customer's public quote link.",
  },
] as const;

export type MergeTag = (typeof MERGE_TAGS)[number];

export type SampleEmailTemplate = {
  id: string;
  name: string;
  kind: EmailTemplateKind;
  subject: string;
  blocks: EmailBlock[];
};

export const SAMPLE_TEMPLATES: readonly SampleEmailTemplate[] = [
  {
    id: "invoice",
    name: "An invoice email",
    kind: "invoice",
    subject: "Your invoice from {{business.name}}",
    blocks: [
      { type: "logo" },
      { type: "heading", text: "Your invoice from {{business.name}}" },
      {
        type: "text",
        text: "Hi {{customer.name}},\n\nYour invoice from {{business.name}} is ready. Open the invoice link below to see the invoice and how to pay.\n\nWhen your plan sends PDFs, the invoice PDF is attached to this email. If no PDF is attached, the invoice link has everything you need.",
      },
      {
        type: "button",
        label: "View invoice",
        url: "{{invoice.link}}",
      },
      { type: "footer", text: "You received this invoice from {{business.name}}." },
    ],
  },
  {
    id: "new-lead",
    name: "A new lead notice",
    kind: "new_leads",
    subject: "New lead from your page: {{customer.name}}",
    blocks: [
      { type: "logo" },
      { type: "heading", text: "A new lead came in" },
      {
        type: "text",
        text: "{{customer.name}} sent you a message from your page.\n\nEmail: {{customer.email}}\n\nWhat they need:\n{{lead.note}}",
      },
      { type: "button", label: "Open the lead", url: "{{lead.link}}" },
      { type: "footer", text: "This notice goes to your business." },
    ],
  },
  {
    id: "general",
    name: "A quote or follow-up",
    kind: "general",
    subject: "A quick follow-up from {{business.name}}",
    blocks: [
      { type: "logo" },
      { type: "heading", text: "Hello {{customer.name}}" },
      {
        type: "text",
        text: "Thank you for taking the time to talk with {{business.name}}. I wanted to follow up on your quote and see if you have any questions.\n\nIf you are ready, book a time below.",
      },
      { type: "button", label: "Book a time", url: "{{business.booking_link}}" },
      { type: "divider" },
      { type: "footer", text: "You received this message from {{business.name}}." },
    ],
  },
  {
    id: "receipt",
    name: "A payment receipt",
    kind: "receipt",
    subject: "Your receipt from {{business.name}}",
    blocks: [
      { type: "logo" },
      { type: "heading", text: "Payment received" },
      {
        type: "text",
        text: "Thank you for your payment.\n\nAmount: {{payment.amount}}\nPlan: {{payment.plan}}\nDate: {{payment.date}}",
      },
      { type: "footer", text: "You received this receipt from {{business.name}}." },
    ],
  },
] as const;

export const DEFAULT_EMAIL_BLOCKS: EmailBlock[] = [
  { type: "logo" },
  { type: "heading", text: "Hello {{customer.name}}" },
  { type: "text", text: "Write your message here." },
  { type: "footer", text: "You received this message from {{business.name}}." },
];

const blockSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("heading"),
    text: z.string().trim().min(1, "Write a heading.").max(160, "The heading is too long."),
  }),
  z.object({
    type: z.literal("text"),
    text: z.string().trim().min(1, "Write the message.").max(4000, "The message is too long."),
  }),
  z.object({
    type: z.literal("button"),
    label: z.string().trim().min(1, "Write the button label.").max(80, "The button label is too long."),
    url: z
      .string()
      .trim()
      .min(1, "Add a button link.")
      .max(500, "The button link is too long.")
      .refine(isSafeButtonUrl, "Use a full link, starting with https://, mailto: or tel:."),
  }),
  z.object({ type: z.literal("logo") }),
  z.object({
    type: z.literal("image"),
    url: z
      .string()
      .trim()
      .min(1, "Choose a PNG, JPEG or WebP image.")
      .max(1000, "The image link is too long.")
      .refine(isSafeImageUrl, "The image link is not valid. Upload the image again."),
    alt: z
      .string()
      .trim()
      .min(1, "Write one line of alt text for the image.")
      .max(160, "The alt text is too long.")
      .refine((value) => !/[\r\n]/.test(value), "Keep the alt text to one line."),
    width: z.enum(EMAIL_IMAGE_WIDTH_IDS),
    link: z
      .string()
      .trim()
      .max(500, "The image link is too long.")
      .refine(
        (value) => !value || isSafeButtonUrl(value),
        "Use a full link, starting with https://, mailto: or tel:.",
      ),
  }),
  z.object({ type: z.literal("spacer"), size: z.enum(EMAIL_SPACER_SIZE_IDS) }),
  z.object({ type: z.literal("divider") }),
  z.object({
    type: z.literal("footer"),
    text: z.string().trim().min(1, "Write the footer.").max(500, "The footer is too long."),
  }),
]);

// Previewing a saved template must not fail on an old empty body, so the
// preview schema is lenient. Save and test keep the strict schema above.
const previewBlockSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("heading"), text: z.string().max(160, "The heading is too long.") }),
  z.object({ type: z.literal("text"), text: z.string().max(4000, "The message is too long.") }),
  z.object({
    type: z.literal("button"),
    label: z.string().max(80, "The button label is too long."),
    url: z.string().max(500, "The button link is too long."),
  }),
  z.object({ type: z.literal("logo") }),
  z.object({
    type: z.literal("image"),
    url: z.string().max(1000, "The image link is too long."),
    alt: z.string().max(160, "The alt text is too long."),
    width: z.enum(EMAIL_IMAGE_WIDTH_IDS),
    link: z.string().max(500, "The image link is too long."),
  }),
  z.object({ type: z.literal("spacer"), size: z.enum(EMAIL_SPACER_SIZE_IDS) }),
  z.object({ type: z.literal("divider") }),
  z.object({ type: z.literal("footer"), text: z.string().max(500, "The footer is too long.") }),
]);

const emailColorSchema = z
  .string()
  .trim()
  .regex(/^#[0-9a-fA-F]{6}$/, "Choose a color in the format #60a5fa.");

export const emailTemplateDraftSchema = z.object({
  name: z.string().trim().min(1, "Name the template.").max(80, "The template name is too long."),
  kind: z.enum(EMAIL_TEMPLATE_KINDS),
  subject: z
    .string()
    .trim()
    .min(1, "Write a subject.")
    .max(EMAIL_SUBJECT_MAX_LENGTH, "The subject is too long.")
    .refine((value) => !/[\r\n]/.test(value), "The subject must be one line."),
  blocks: z
    .array(blockSchema)
    .min(1, "Add at least one block.")
    .max(20, "An email can have at most 20 blocks."),
  accentColor: emailColorSchema,
  font: z.enum(EMAIL_FONT_IDS),
  pageBackground: emailColorSchema.default(EMAIL_DESIGN_DEFAULTS.pageBackground),
  contentBackground: emailColorSchema.default(EMAIL_DESIGN_DEFAULTS.contentBackground),
  textColor: emailColorSchema.default(EMAIL_DESIGN_DEFAULTS.textColor),
  width: z.enum(EMAIL_WIDTH_IDS).default(EMAIL_DESIGN_DEFAULTS.width),
});

export const emailTemplatePreviewSchema = z.object({
  name: z.string().max(80, "The template name is too long."),
  kind: z.enum(EMAIL_TEMPLATE_KINDS),
  subject: z
    .string()
    .max(EMAIL_SUBJECT_MAX_LENGTH, "The subject is too long.")
    .refine((value) => !/[\r\n]/.test(value), "The subject must be one line."),
  blocks: z.array(previewBlockSchema).max(20, "An email can have at most 20 blocks."),
  accentColor: emailColorSchema,
  font: z.enum(EMAIL_FONT_IDS),
  pageBackground: emailColorSchema.default(EMAIL_DESIGN_DEFAULTS.pageBackground),
  contentBackground: emailColorSchema.default(EMAIL_DESIGN_DEFAULTS.contentBackground),
  textColor: emailColorSchema.default(EMAIL_DESIGN_DEFAULTS.textColor),
  width: z.enum(EMAIL_WIDTH_IDS).default(EMAIL_DESIGN_DEFAULTS.width),
});

export const emailTemplateSaveSchema = emailTemplateDraftSchema.extend({
  id: z.string().uuid().optional(),
});

export type EmailTemplateSaveInput = z.infer<typeof emailTemplateSaveSchema>;

export function emailTemplateFieldErrors(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    fields[key] ??= issue.message;
  }
  return fields;
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const TAG_PATTERN = /\{\{\s*([a-z][a-z0-9_.]*)\s*\}\}/g;
const ANY_TAG_PATTERN = /\{\{\s*([^{}]+?)\s*\}\}/g;
const KNOWN_TAG_KEYS = new Set<string>(MERGE_TAGS.map((tag) => tag.key));

export const SAMPLE_RECEIPT_VALUES: Record<string, string> = {
  "payment.amount": "$19",
  "payment.plan": "Growth",
  "payment.date": "16 December 2026",
};

export const SAMPLE_INVOICE_VALUES: Record<string, string> = {
  "invoice.number": "INV-1042",
  "invoice.amount": "$1,250",
  "invoice.link": "https://example.com/i/sample-invoice",
};

export const SAMPLE_LEAD_VALUES: Record<string, string> = {
  "lead.note": "I need a logo for my shop, and a price for a flyer.",
  "lead.link": "https://example.com/leads/sample-lead",
};

export const SAMPLE_QUOTE_VALUES: Record<string, string> = {
  "quote.number": "QT-2048",
  "quote.amount": "$2,400",
  "quote.link": "https://example.com/q/sample-quote",
};

export function mergeValues(
  business: EmailBusinessFacts,
  customer: EmailCustomerSample = SAMPLE_CUSTOMER,
  extraValues: Record<string, string> = {},
): Record<string, string> {
  return {
    "customer.name": customer.name,
    "customer.email": customer.email,
    "business.name": business.name,
    "business.phone": business.phone,
    "business.email": business.email,
    "business.booking_link": business.bookingLink,
    ...SAMPLE_RECEIPT_VALUES,
    ...SAMPLE_INVOICE_VALUES,
    ...SAMPLE_QUOTE_VALUES,
    ...SAMPLE_LEAD_VALUES,
    ...extraValues,
  };
}

export function fillMergeTags(
  text: string,
  values: Record<string, string>,
  mode: "html" | "text" | "subject",
): string {
  return text.replace(TAG_PATTERN, (match, key: string) => {
    const value = values[key];
    if (value === undefined) return match;
    if (mode === "html") return escapeHtml(value);
    if (mode === "subject") return value.replace(/[\r\n]+/g, " ");
    return value;
  });
}

export function insertMergeTag(
  value: string,
  start: number,
  end: number,
  tag: string,
): { value: string; caret: number } {
  const from = Number.isFinite(start)
    ? Math.max(0, Math.min(Math.trunc(start), value.length))
    : value.length;
  const to = Number.isFinite(end)
    ? Math.max(from, Math.min(Math.trunc(end), value.length))
    : from;
  return {
    value: `${value.slice(0, from)}${tag}${value.slice(to)}`,
    caret: from + tag.length,
  };
}

export function emailTemplateBodyIsEmpty(
  template: Pick<EmailTemplateDraft, "blocks">,
): boolean {
  return !template.blocks.some((block) => {
    if (block.type === "heading" || block.type === "text" || block.type === "footer") {
      return block.text.trim().length > 0;
    }
    if (block.type === "button") {
      return block.label.trim().length > 0 || block.url.trim().length > 0;
    }
    if (block.type === "image") {
      return block.url.trim().length > 0 || block.alt.trim().length > 0;
    }
    return false;
  });
}

/**
 * The tags the owner typed that no saved fact fills in. They stay as typed in
 * the preview and the preview lists them so a typo is easy to spot.
 */
function templateTexts(template: EmailTemplateDraft): string[] {
  const texts: string[] = [template.subject];
  for (const block of template.blocks) {
    if (block.type === "heading" || block.type === "text" || block.type === "footer") {
      texts.push(block.text);
    } else if (block.type === "button") {
      texts.push(block.label, block.url);
    } else if (block.type === "image") {
      texts.push(block.alt, block.link);
    }
  }
  return texts;
}

export function unknownMergeTags(template: EmailTemplateDraft): string[] {
  const found = new Set<string>();
  for (const text of templateTexts(template)) {
    for (const match of text.matchAll(ANY_TAG_PATTERN)) {
      const key = match[1]?.trim() ?? "";
      if (key && !KNOWN_TAG_KEYS.has(key)) found.add(`{{${key}}}`);
    }
  }
  return [...found];
}

export function missingMergeFields(
  template: EmailTemplateDraft,
  values: Record<string, string>,
): EmailPreviewField[] {
  const found = new Map<string, EmailPreviewField>();
  for (const text of templateTexts(template)) {
    for (const match of text.matchAll(TAG_PATTERN)) {
      const key = match[1] ?? "";
      if (!KNOWN_TAG_KEYS.has(key) || found.has(key)) continue;
      if ((values[key] ?? "").trim().length > 0) continue;
      const field = MERGE_TAGS.find((tag) => tag.key === key);
      if (field) found.set(key, { tag: `{{${key}}}`, label: field.label });
    }
  }
  return [...found.values()];
}

/** The one plain line shown while the sending domain is not verified yet. */
export function sendingDomainFallbackLine(domain: string | null): string {
  return domain
    ? `Email sends from PR-AXIS with the business name until your domain (${domain}) is verified.`
    : "Email sends from PR-AXIS with the business name until your own domain is verified.";
}

export function isSafeButtonUrl(value: string): boolean {
  const resolved = value.replace(TAG_PATTERN, "https://example.com");
  try {
    const url = new URL(resolved);
    return ["http:", "https:", "mailto:", "tel:"].includes(url.protocol);
  } catch {
    return false;
  }
}

export function isSafeImageUrl(value: string): boolean {
  const raw = value.trim();
  if (!raw) return false;
  try {
    const url = new URL(raw);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export const EMAIL_TEXT_MIN_CONTRAST = 4.5;

export type ResolvedEmailDesign = {
  pageBackground: string;
  contentBackground: string;
  textColor: string;
  accentColor: string;
  font: EmailFont;
  width: EmailWidth;
};

function safeEmailColor(value: string | null | undefined, fallback: string): string {
  if (typeof value !== "string") return fallback;
  const trimmed = value.trim();
  return /^#[0-9a-fA-F]{6}$/.test(trimmed) ? trimmed : fallback;
}

export function isEmailHexColor(value: string): boolean {
  return /^#[0-9a-fA-F]{6}$/.test(value.trim());
}

function colorChannel(value: number): number {
  const channel = value / 255;
  return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
}

function relativeLuminance(hex: string): number {
  const trimmed = hex.trim();
  const red = colorChannel(Number.parseInt(trimmed.slice(1, 3), 16));
  const green = colorChannel(Number.parseInt(trimmed.slice(3, 5), 16));
  const blue = colorChannel(Number.parseInt(trimmed.slice(5, 7), 16));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

export function emailTextContrastRatio(textColor: string, contentBackground: string): number {
  if (!isEmailHexColor(textColor) || !isEmailHexColor(contentBackground)) return 21;
  const first = relativeLuminance(textColor);
  const second = relativeLuminance(contentBackground);
  const lighter = Math.max(first, second);
  const darker = Math.min(first, second);
  return (lighter + 0.05) / (darker + 0.05);
}

export function emailTextTooClose(textColor: string, contentBackground: string): boolean {
  return emailTextContrastRatio(textColor, contentBackground) < EMAIL_TEXT_MIN_CONTRAST;
}

export function resolveEmailDesign(template: {
  pageBackground?: string | null;
  contentBackground?: string | null;
  textColor?: string | null;
  accentColor?: string | null;
  font?: string | null;
  width?: string | null;
}): ResolvedEmailDesign {
  const font = (EMAIL_FONT_IDS as readonly string[]).includes(template.font ?? "")
    ? (template.font as EmailFont)
    : EMAIL_DESIGN_DEFAULTS.font;
  return {
    pageBackground: safeEmailColor(
      template.pageBackground,
      EMAIL_DESIGN_DEFAULTS.pageBackground,
    ),
    contentBackground: safeEmailColor(
      template.contentBackground,
      EMAIL_DESIGN_DEFAULTS.contentBackground,
    ),
    textColor: safeEmailColor(template.textColor, EMAIL_DESIGN_DEFAULTS.textColor),
    accentColor: safeEmailColor(template.accentColor, EMAIL_DESIGN_DEFAULTS.accentColor),
    font,
    width: template.width === "wide" ? "wide" : "narrow",
  };
}

export function defaultEmailDesign(
  accentColor: string = EMAIL_DESIGN_DEFAULTS.accentColor,
): ResolvedEmailDesign {
  return {
    pageBackground: EMAIL_DESIGN_DEFAULTS.pageBackground,
    contentBackground: EMAIL_DESIGN_DEFAULTS.contentBackground,
    textColor: EMAIL_DESIGN_DEFAULTS.textColor,
    accentColor: safeEmailColor(accentColor, EMAIL_DESIGN_DEFAULTS.accentColor),
    font: EMAIL_DESIGN_DEFAULTS.font,
    width: EMAIL_DESIGN_DEFAULTS.width,
  };
}

function contrastText(hex: string): string {
  const red = Number.parseInt(hex.slice(1, 3), 16);
  const green = Number.parseInt(hex.slice(3, 5), 16);
  const blue = Number.parseInt(hex.slice(5, 7), 16);
  const luminance = (0.299 * red + 0.587 * green + 0.114 * blue) / 255;
  return luminance > 0.62 ? "#08090B" : "#FFFFFF";
}

function fontStack(font: EmailFont): string {
  return EMAIL_FONTS.find((entry) => entry.id === font)?.stack ?? EMAIL_FONTS[0].stack;
}

function textBlock(text: string, values: Record<string, string>): string {
  // Escape the typed words first, then fill the tags with escaped values, so a
  // value is never escaped twice and a literal angle bracket is still safe.
  return fillMergeTags(escapeHtml(text), values, "html").replace(/\r?\n/g, "<br />");
}

type EmailRenderDesign = ResolvedEmailDesign & {
  contentWidth: number;
  footerColor: string;
};

function blockMjml(
  block: EmailBlock,
  values: Record<string, string>,
  business: EmailBusinessFacts,
  design: EmailRenderDesign,
  attributes = "",
): string {
  if (block.type === "logo") {
    if (business.logoUrl) {
      return `<mj-image${attributes} src="${escapeHtml(business.logoUrl)}" alt="${escapeHtml(business.name)}" width="120px" align="left" padding="0 0 16px 0" />`;
    }
    return `<mj-text${attributes} font-size="18px" font-weight="700" color="${design.textColor}" padding="0 0 16px 0">${escapeHtml(business.name)}</mj-text>`;
  }
  if (block.type === "heading") {
    return `<mj-text${attributes} font-size="24px" font-weight="700" line-height="1.3" color="${design.textColor}" padding="0 0 12px 0">${textBlock(block.text, values)}</mj-text>`;
  }
  if (block.type === "text") {
    return `<mj-text${attributes} font-size="15px" line-height="1.6" color="${design.textColor}" padding="0 0 12px 0">${textBlock(block.text, values)}</mj-text>`;
  }
  if (block.type === "button") {
    const url = fillMergeTags(block.url, values, "text").trim();
    const label = textBlock(block.label, values);
    if (!url || !isSafeButtonUrl(url)) {
      return `<mj-text${attributes} font-size="15px" line-height="1.6" color="${design.textColor}" padding="0 0 12px 0">${label}</mj-text>`;
    }
    const href = escapeHtml(url);
    return `<mj-button${attributes} href="${href}" background-color="${design.accentColor}" color="${contrastText(design.accentColor)}" border-radius="4px" font-size="15px" font-weight="600" inner-padding="12px 20px" padding="8px 0 16px 0">${label}</mj-button>`;
  }
  if (block.type === "image") {
    const url = block.url.trim();
    const alt = fillMergeTags(escapeHtml(block.alt), values, "html")
      .replace(/\r?\n/g, " ")
      .trim();
    const rawLink = fillMergeTags(block.link, values, "text").trim();
    const link = rawLink && isSafeButtonUrl(rawLink) ? escapeHtml(rawLink) : "";
    if (!url || !isSafeImageUrl(url)) {
      const label = alt || "Image";
      if (link) {
        return `<mj-text${attributes} font-size="15px" line-height="1.6" color="${design.textColor}" padding="0 0 12px 0"><a href="${link}" style="color:${design.textColor};">${label}</a></mj-text>`;
      }
      return `<mj-text${attributes} font-size="15px" line-height="1.6" color="${design.textColor}" padding="0 0 12px 0">${label}</mj-text>`;
    }
    const width = block.width === "half" ? `${Math.round(design.contentWidth / 2)}px` : `${design.contentWidth}px`;
    const href = link ? ` href="${link}"` : "";
    return `<mj-image${attributes}${href} src="${escapeHtml(url)}" alt="${alt}" width="${width}" align="center" padding="0 0 16px 0" />`;
  }
  if (block.type === "spacer") {
    const height = EMAIL_SPACER_HEIGHTS[block.size] ?? EMAIL_SPACER_HEIGHTS.medium;
    return `<mj-spacer${attributes} height="${height}px" />`;
  }
  if (block.type === "divider") {
    return `<mj-divider${attributes} border-color="#E5E7EB" padding="8px 0 16px 0" />`;
  }
  return `<mj-text${attributes} font-size="12px" line-height="1.5" color="${design.footerColor}" align="center" padding="16px 0 0 0">${textBlock(block.text, values)}</mj-text>`;
}

export type EmailTemplateBuildOptions = { markBlocks?: boolean };

export function buildEmailTemplate(
  template: EmailTemplateDraft,
  business: EmailBusinessFacts,
  customer: EmailCustomerSample = SAMPLE_CUSTOMER,
  extraValues: Record<string, string> = {},
  options: EmailTemplateBuildOptions = {},
): { subject: string; text: string; mjml: string } {
  const values = mergeValues(business, customer, extraValues);
  const subject = fillMergeTags(template.subject, values, "subject");
  const resolved = resolveEmailDesign(template);
  const widthPx = EMAIL_WIDTH_PX[resolved.width];
  const design: EmailRenderDesign = {
    ...resolved,
    contentWidth: widthPx - 64,
    footerColor:
      resolved.textColor.toLowerCase() === EMAIL_DESIGN_DEFAULTS.textColor.toLowerCase()
        ? "#5B5F66"
        : resolved.textColor,
  };
  const stack = fontStack(design.font);
  const blocks = template.blocks
    .map((block, index) =>
      blockMjml(
        block,
        values,
        business,
        design,
        options.markBlocks ? ` css-class="email-block-${index}"` : "",
      ),
    )
    .join("");

  const mjml = `<mjml><mj-head><mj-attributes><mj-all font-family="${escapeHtml(stack)}" /></mj-attributes></mj-head><mj-body background-color="${design.pageBackground}" width="${widthPx}px"><mj-section background-color="${design.contentBackground}" padding="32px 32px 24px 32px"><mj-column>${blocks}</mj-column></mj-section></mj-body></mjml>`;

  const textParts: string[] = [];
  for (const block of template.blocks) {
    if (block.type === "logo") {
      textParts.push(business.name);
    } else if (block.type === "heading" || block.type === "text" || block.type === "footer") {
      textParts.push(fillMergeTags(block.text, values, "text"));
    } else if (block.type === "button") {
      const url = fillMergeTags(block.url, values, "text").trim();
      const label = fillMergeTags(block.label, values, "text");
      textParts.push(url ? `${label}: ${url}` : label);
    } else if (block.type === "image") {
      const alt = fillMergeTags(block.alt, values, "text").trim();
      const rawLink = fillMergeTags(block.link, values, "text").trim();
      const link = rawLink && isSafeButtonUrl(rawLink) ? rawLink : "";
      const words = alt || "Image";
      textParts.push(link ? `${words}: ${link}` : words);
    } else if (block.type === "spacer") {
      textParts.push("");
    } else {
      textParts.push("---");
    }
  }

  return { subject, text: textParts.join("\n\n").trim(), mjml };
}

export function draftFromTemplate(template: EmailTemplateRecord): EmailTemplateDraft {
  const design = resolveEmailDesign(template);
  return {
    name: template.name,
    kind: template.kind,
    subject: template.subject,
    blocks: template.blocks.map((block) => ({ ...block })),
    ...design,
  };
}

export function newEmailTemplateDraft(accentColor: string): EmailTemplateDraft {
  return {
    name: "",
    kind: "general",
    subject: "",
    blocks: DEFAULT_EMAIL_BLOCKS.map((block) => ({ ...block })),
    ...defaultEmailDesign(accentColor),
  };
}
