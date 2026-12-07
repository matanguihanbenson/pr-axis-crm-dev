/** The eight categories are shared with the Help centre, so they live here once. */
export const TICKET_CATEGORIES = [
  "Billing",
  "Technical",
  "Account",
  "Automation",
  "Data",
  "Integration",
  "Onboarding",
  "General",
] as const;

export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

export const TICKET_STATUSES = [
  "Open",
  "In progress",
  "Waiting on client",
  "Resolved",
  "Closed",
] as const;

export type TicketStatus = (typeof TICKET_STATUSES)[number];

/** The statuses a client owns. In progress and Waiting on client belong to the admin. */
export const CLIENT_TICKET_STATUSES: readonly TicketStatus[] = ["Open", "Resolved", "Closed"];

export const TICKET_PRIORITIES = ["Low", "Normal", "High", "Urgent"] as const;

export type TicketPriority = (typeof TICKET_PRIORITIES)[number];

export type TicketTone = "neutral" | "ok" | "warn" | "danger";

export function ticketStatusTone(status: TicketStatus): TicketTone {
  if (status === "Resolved") return "ok";
  if (status === "In progress") return "warn";
  return "neutral";
}

export function ticketPriorityTone(priority: TicketPriority): TicketTone {
  if (priority === "Urgent") return "danger";
  if (priority === "High") return "warn";
  return "neutral";
}

/** A target, not a contractual SLA (spec §2). */
export const RESPONSE_TARGET: Record<TicketPriority, string> = {
  Urgent: "4 hours",
  High: "1 business day",
  Normal: "2 business days",
  Low: "3 business days",
};

/** One set of limits for the picker and the upload, so the two cannot drift. */
export const TICKET_ATTACHMENT_TYPES: readonly string[] = [
  "image/png",
  "image/jpeg",
  "image/webp",
  "image/gif",
  "application/pdf",
  "text/csv",
  "text/plain",
];

export const TICKET_ATTACHMENT_LIMITS = { maxFiles: 5, maxBytes: 10 * 1024 * 1024 } as const;

export const TICKET_AUDIT_FAILURE_MESSAGE =
  "Your ticket exists and this change is saved. You do not need to do anything else. An admin needs to record it, and we have flagged it for the team.";
