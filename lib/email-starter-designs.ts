import type { EmailBlock, EmailTemplateDraft } from "@/lib/email-templates";

export const EMAIL_STARTER_DESIGNS_COPY = {
  title: "Starter designs",
  description:
    "Fill the email with blocks for one kind of message. Your template name, kind and subject stay as they are. Change any words before you save.",
  use: "Use design",
  notice: (name: string) =>
    `${name} design applied. Your name, kind and subject stay as they are. Press Save template to keep it.`,
} as const;

export type EmailStarterDesign = {
  id:
    | "simple-invoice"
    | "friendly-reminder"
    | "invoice-receipt"
    | "quote-follow-up"
    | "plain-receipt";
  name: string;
  when: string;
  blocks: EmailBlock[];
};

export const EMAIL_STARTER_DESIGNS: readonly EmailStarterDesign[] = [
  {
    id: "simple-invoice",
    name: "Simple invoice",
    when: "Send a new invoice with the number, total and a link to view it.",
    blocks: [
      { type: "logo" },
      { type: "heading", text: "Invoice {{invoice.number}} from {{business.name}}" },
      {
        type: "text",
        text: "Hi {{customer.name}},\n\nHere is invoice {{invoice.number}} from {{business.name}} for {{invoice.amount}}. Open the invoice link below to see the full details and how to pay.",
      },
      { type: "button", label: "View invoice", url: "{{invoice.link}}" },
      { type: "divider" },
      {
        type: "footer",
        text: "You received this invoice from {{business.name}}. Questions? Call {{business.phone}} or reply to this email.",
      },
    ],
  },
  {
    id: "friendly-reminder",
    name: "Friendly reminder",
    when: "Nudge a customer when an invoice is still unpaid after the due day.",
    blocks: [
      { type: "logo" },
      { type: "heading", text: "A friendly reminder about invoice {{invoice.number}}" },
      {
        type: "text",
        text: "Hi {{customer.name}},\n\nThis is a friendly reminder that invoice {{invoice.number}} from {{business.name}} for {{invoice.amount}} is still open. If you already paid, thank you and please ignore this note.\n\nYou can open the invoice below to check the details or pay.",
      },
      { type: "button", label: "Open invoice", url: "{{invoice.link}}" },
      { type: "spacer", size: "small" },
      { type: "footer", text: "Thank you,\n{{business.name}}\n{{business.phone}}" },
    ],
  },
  {
    id: "invoice-receipt",
    name: "Invoice receipt",
    when: "Send proof of a paid invoice with its number, the total paid and the paid day.",
    blocks: [
      { type: "logo" },
      { type: "heading", text: "Receipt for invoice {{invoice.number}}" },
      {
        type: "text",
        text: "Hi {{customer.name}},\n\nThank you for your payment of {{invoice.amount}} to {{business.name}} on {{payment.date}}.\n\nInvoice {{invoice.number}} is paid in full. This is your receipt. Keep it for your records.",
      },
      { type: "divider" },
      { type: "footer", text: "{{business.name}}\n{{business.email}}\n{{business.phone}}" },
    ],
  },
  {
    id: "quote-follow-up",
    name: "Quote follow up",
    when: "Check in on a quote that is waiting for an answer.",
    blocks: [
      { type: "logo" },
      { type: "heading", text: "About your quote {{quote.number}}" },
      {
        type: "text",
        text: "Hi {{customer.name}},\n\nI wanted to follow up on quote {{quote.number}} from {{business.name}} for {{quote.amount}}. If you have any questions, just reply to this email.\n\nOpen the quote below when you are ready to review it or accept it.",
      },
      { type: "button", label: "View quote", url: "{{quote.link}}" },
      { type: "divider" },
      { type: "footer", text: "Thank you,\n{{business.name}}\n{{business.phone}}" },
    ],
  },
  {
    id: "plain-receipt",
    name: "Plain receipt",
    when: "Confirm a payment with a short, plain receipt.",
    blocks: [
      { type: "logo" },
      { type: "heading", text: "Payment received" },
      {
        type: "text",
        text: "Hi {{customer.name}},\n\nThank you for your payment of {{payment.amount}} to {{business.name}} on {{payment.date}}.\n\nThis is your receipt. Keep it for your records.",
      },
      { type: "divider" },
      { type: "footer", text: "{{business.name}}\n{{business.email}}\n{{business.phone}}" },
    ],
  },
];

export function starterDesignNeedsConfirm(blocks: ReadonlyArray<EmailBlock>): boolean {
  return blocks.length > 0;
}

/** Replace only the unsaved draft blocks; name, kind and subject stay as typed. */
export function applyEmailStarterDesign(
  draft: EmailTemplateDraft,
  design: EmailStarterDesign,
): EmailTemplateDraft {
  return {
    ...draft,
    blocks: design.blocks.map((block) => ({ ...block })),
  };
}
