/**
 * The six connections the owner can check, in plain words. A row carries only
 * a yes or no for its key, so no secret can reach the screen.
 */

export type ConnectionId =
  | "email"
  | "inbound-mail"
  | "whatsapp"
  | "telephony"
  | "file-storage"
  | "payments";

export type ConnectionFacts = Record<ConnectionId, boolean>;

export type ConnectionRow = {
  id: ConnectionId;
  name: string;
  does: string;
  actionHref: string;
  ready: boolean;
};

const DEFINITIONS: ReadonlyArray<Omit<ConnectionRow, "ready">> = [
  {
    id: "email",
    name: "Email sending",
    does: "Sends your follow-ups, quotes and invoices by email, with your verified from address.",
    actionHref: "/settings?tab=email",
  },
  {
    id: "inbound-mail",
    name: "Inbound mail webhook",
    does: "Brings a customer's email answer back into the CRM.",
    actionHref: "/support/guides/setup/the-address-customers-answer",
  },
  {
    id: "whatsapp",
    name: "WhatsApp",
    does: "Sends WhatsApp messages from your business number.",
    actionHref: "/settings?tab=connections",
  },
  {
    id: "telephony",
    name: "Telephony",
    does: "Sends and receives texts and calls on your business number.",
    actionHref: "/settings?tab=connections",
  },
  {
    id: "file-storage",
    name: "File storage",
    does: "Keeps the files you upload on a person, a company or an invoice.",
    actionHref: "/support/guides/contacts-companies/the-contact-page",
  },
  {
    id: "payments",
    name: "Payments",
    does: "Takes plan payments and sends the receipt back to the app.",
    actionHref: "/settings/plan",
  },
];

export function connectionRows(facts: ConnectionFacts): ConnectionRow[] {
  return DEFINITIONS.map((row) => ({ ...row, ready: facts[row.id] === true }));
}

/** "4 of 6 connections are ready." and the plain line when the list is empty. */
export function readinessLine(rows: ConnectionRow[]): string {
  if (rows.length === 0) return "No connections to check.";
  const ready = rows.filter((row) => row.ready).length;
  return `${ready} of ${rows.length} ${rows.length === 1 ? "connection is" : "connections are"} ready.`;
}

export const CONNECTION_STATUS = {
  ready: "Connected",
  missing: "Not set up",
  action: "Set it up",
} as const;
