/** Shared words and checks for outbound webhooks, used by the card and the server. */

/** The activity actions a business can send today. */
export const WEBHOOK_EVENTS = [
  "lead.created",
  "form.submitted",
  "contact.created",
  "company.created",
  "deal.created",
  "deal.updated",
  "quote.created",
  "quote.sent",
  "quote.accepted",
  "invoice.sent",
  "invoice.paid",
  "payment.recorded",
  "task.completed",
] as const;

export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export const WEBHOOK_EVENT_LABELS: Record<WebhookEvent, string> = {
  "lead.created": "New lead",
  "form.submitted": "Website form submitted",
  "contact.created": "Contact created",
  "company.created": "Company created",
  "deal.created": "Deal created",
  "deal.updated": "Deal moved",
  "quote.created": "Quote created",
  "quote.sent": "Quote sent",
  "quote.accepted": "Quote accepted",
  "invoice.sent": "Invoice sent",
  "invoice.paid": "Invoice paid",
  "payment.recorded": "Payment received",
  "task.completed": "Task completed",
};

export const WEBHOOK_SIGNATURE_HEADER = "X-PrAxis-Signature";

export const WEBHOOK_MAX_ATTEMPTS = 5;

export const WEBHOOK_TIMEOUT_MS = 10_000;

export const WEBHOOK = {
  cardTitle: "Webhooks",
  cardBody:
    "Send this business's events to Zapier, Make or your own script. Each endpoint gets a JSON request signed with its own secret.",
  info: "An endpoint is an https address that receives one JSON request for each event you pick. The request carries an X-PrAxis-Signature header, a hash of the body made with the endpoint secret, so the receiver can prove the request came from this business. A failed send is retried up to five times.",
  add: "Add an endpoint",
  modalTitle: "Add an endpoint",
  modalBody: "The address must start with https. The secret signs each request.",
  name: "Name",
  nameHint: "A short label, for example Zapier leads.",
  url: "Address",
  urlHint: "The https address that receives the events.",
  secret: "Secret",
  secretHint: "At least 16 characters. Use the same value in the receiver.",
  events: "Events",
  eventsHint: "Pick one or more. Only these arrive at this address.",
  save: "Save endpoint",
  saving: "Saving",
  saved: "Endpoint saved",
  savedDetail: "New events go out signed with this secret.",
  failed: "The endpoint was not saved. Try again.",
  badName: "Give the endpoint a name.",
  badUrl: "The address must start with https and name a public host.",
  badSecret: "The secret must have at least 16 characters.",
  badEvents: "Pick at least one event.",
  empty: "No endpoint is set up. Add one to send events out.",
  none: "No events picked.",
  active: "On",
  paused: "Off",
  lastSend: "Last send",
  never: "No send yet.",
  lastFailure: "Last failure",
  noFailure: "No failure recorded.",
  test: "Send test",
  testing: "Sending",
  testSent: "Test sent",
  testSentDetail: "The receiver took the test event.",
  testFailed: "The test was not accepted",
  toggleFailed: "The endpoint was not changed. Try again.",
  remove: "Remove",
  removeTitle: "Remove this endpoint?",
  removeBody: "It stops receiving events. Events already sent are not affected.",
  removeConfirm: "Remove endpoint",
  removed: "Endpoint removed",
  removeFailed: "The endpoint was not removed. Try again.",
  notFound: "That endpoint is not in this business.",
  missingEvents:
    "Every event above is recorded in the app today. The request carries the record id, so the receiver can open the record.",
} as const;

const PRIVATE_HOSTS = new Set(["localhost", "localhost.localdomain", "0.0.0.0", "::1"]);

function isPrivateIpv4(host: string): boolean {
  const parts = host.split(".");
  if (parts.length !== 4) return false;
  const numbers = parts.map((part) => Number(part));
  if (numbers.some((value) => !Number.isInteger(value) || value < 0 || value > 255)) return false;
  const [a, b] = numbers as [number, number, number, number];
  if (a === 10) return true;
  if (a === 127) return true;
  if (a === 0) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

/**
 * Only a public https address may receive an event. A private or loopback host
 * would let an endpoint reach the app's own network, so it is refused here as
 * well as in the database check.
 */
export function webhookUrlProblem(value: string): string | null {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return WEBHOOK.badUrl;
  }
  if (url.protocol !== "https:") return WEBHOOK.badUrl;
  if (!url.hostname || url.username || url.password) return WEBHOOK.badUrl;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (PRIVATE_HOSTS.has(host)) return WEBHOOK.badUrl;
  if (host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return WEBHOOK.badUrl;
  }
  if (isPrivateIpv4(host)) return WEBHOOK.badUrl;
  if (host.includes(":") && (host.startsWith("fe80") || host.startsWith("fc") || host.startsWith("fd"))) {
    return WEBHOOK.badUrl;
  }
  return null;
}

export function webhookFailureWords(reason: string | null): string {
  return reason && reason.trim() ? reason.trim() : WEBHOOK.noFailure;
}
