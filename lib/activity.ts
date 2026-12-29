import { PLAN_LABEL } from "@/lib/plans";

/**
 * The actions the owner-visible Activity page records, in plain words. The
 * database stores the code; the page writes the sentence. No entry carries a
 * password, card value or full record contents, only the short target label.
 */
export const ACTIVITY_ACTIONS = [
  "lead.created",
  "form.submitted",
  "lead.notice_failed",
  "task.created",
  "task.completed",
  "contact.created",
  "contact.updated",
  "contact.deleted",
  "company.created",
  "company.updated",
  "company.deleted",
  "deal.created",
  "deal.updated",
  "deal.deleted",
  "quote.created",
  "quote.sent",
  "quote.updated",
  "quote.accepted",
  "quote.declined",
  "invoice.created",
  "invoice.copied",
  "invoice.updated",
  "invoice.repeated",
  "invoice.sent",
  "invoice.send_scheduled",
  "invoice.send_cancelled",
  "invoice.paid",
  "invoice.voided",
  "invoice.reminded",
  "invoice.receipt_sent",
  "email.sent",
  "message.sent",
  "payment.recorded",
  "expense.added",
  "expense.updated",
  "expense.deleted",
  "expense.repeat_stopped",
  "expense.repeat_started",
  "expense.repeat_paused",
  "expense.repeat_resumed",
  "expense.repeat_failed",
  "team.invited",
  "team.joined",
  "team.removed",
  "plan.changed",
  "module.bought",
  "webhook.created",
  "webhook.paused",
  "webhook.resumed",
  "webhook.failed",
] as const;

export type ActivityAction = (typeof ACTIVITY_ACTIONS)[number];

export const ACTIVITY_TARGET_TYPES = [
  "contact",
  "lead",
  "company",
  "deal",
  "task",
  "quote",
  "invoice",
  "expense",
  "team",
  "plan",
  "module",
  "webhook",
] as const;

export type ActivityTargetType = (typeof ACTIVITY_TARGET_TYPES)[number];

export type ActivityWords = {
  action: ActivityAction;
  actor: string;
  targetType: ActivityTargetType;
  targetLabel: string;
  /** The automation or workflow that made the change, when no person did. */
  source?: string | null;
};

function cleanActor(value: string): string {
  return value.trim() || "Someone";
}

function cleanLabel(value: string, fallback: string): string {
  const trimmed = value.trim().replace(/\.+$/, "");
  return trimmed || fallback;
}

/** One plain sentence for a stored activity row. */
export function activitySentence(entry: ActivityWords): string {
  const actor = cleanActor(entry.actor);
  const noun =
    entry.targetType === "team"
      ? "team member"
      : entry.targetType === "plan"
        ? "plan"
        : entry.targetType === "module"
          ? "module"
          : entry.targetType === "webhook"
            ? "webhook"
            : entry.targetType === "lead"
              ? "lead"
              : entry.targetType === "task"
                ? "task"
                : entry.targetType;
  const label = cleanLabel(entry.targetLabel, noun);
  const sentence = plainSentence(entry, actor, label);
  const source = entry.source?.trim().replace(/\.+$/, "") ?? "";
  return source
    ? `${sentence.replace(/\.$/, "")} by the ${source} automation.`
    : sentence;
}

function plainSentence(entry: ActivityWords, actor: string, label: string): string {
  switch (entry.action) {
    case "lead.created":
      return `${actor} added lead ${label}.`;
    case "form.submitted":
      return `${actor} sent the website form for ${label}.`;
    case "lead.notice_failed":
      return `The new lead email for lead ${label} did not go. The lead is saved.`;
    case "task.created":
      return `${actor} created task ${label}.`;
    case "email.sent":
      return `${actor} sent an email to ${label}.`;
    case "message.sent":
      return `${actor} sent a text message to ${label}.`;
    case "task.completed":
      return `${actor} completed task ${label}.`;
    case "contact.created":
      return `${actor} created contact ${label}.`;
    case "contact.updated":
      return `${actor} updated contact ${label}.`;
    case "contact.deleted":
      return `${actor} deleted contact ${label}.`;
    case "company.created":
      return `${actor} created company ${label}.`;
    case "company.updated":
      return `${actor} updated company ${label}.`;
    case "company.deleted":
      return `${actor} deleted company ${label}.`;
    case "deal.created":
      return `${actor} created deal ${label}.`;
    case "deal.updated":
      return `${actor} updated deal ${label}.`;
    case "deal.deleted":
      return `${actor} deleted deal ${label}.`;
    case "quote.created":
      return `${actor} created quote ${label}.`;
    case "quote.sent":
      return `${actor} sent quote ${label}.`;
    case "quote.updated":
      return `${actor} updated quote ${label}.`;
    case "quote.accepted":
      return `${actor} accepted quote ${label}.`;
    case "quote.declined":
      return `${actor} declined quote ${label}.`;
    case "invoice.created":
      return `${actor} created invoice ${label}.`;
    case "invoice.copied":
      return `${actor} made a draft from invoice ${label}.`;
    case "invoice.updated":
      return `${actor} updated invoice ${label}.`;
    case "invoice.repeated":
      return `${actor} made a repeat draft invoice ${label}.`;
    case "invoice.sent":
      return `${actor} sent invoice ${label}.`;
    case "invoice.send_scheduled":
      return `${actor} set invoice ${label} to send later.`;
    case "invoice.send_cancelled":
      return `${actor} cancelled the send of invoice ${label}.`;
    case "invoice.paid":
      return `${actor} marked invoice ${label} paid.`;
    case "invoice.voided":
      return `${actor} voided invoice ${label}.`;
    case "invoice.reminded":
      return `${actor} sent a reminder for invoice ${label}.`;
    case "invoice.receipt_sent":
      return `${actor} sent a receipt for invoice ${label}.`;
    case "payment.recorded":
      return `${actor} recorded a payment on invoice ${label}.`;
    case "expense.added":
      return `${actor} added an expense paid to ${label}.`;
    case "expense.updated":
      return `${actor} changed an expense paid to ${label}.`;
    case "expense.deleted":
      return `${actor} deleted an expense paid to ${label}.`;
    case "expense.repeat_stopped":
      return `${actor} stopped the repeat on the expense paid to ${label}.`;
    case "expense.repeat_started":
      return `${actor} started the repeat on the expense paid to ${label}.`;
    case "expense.repeat_paused":
      return `${actor} paused the repeating bill paid to ${label}.`;
    case "expense.repeat_resumed":
      return `${actor} resumed the repeating bill paid to ${label}.`;
    case "expense.repeat_failed":
      return `A repeat copy of the expense paid to ${label} could not be made. It is tried again on the next daily check.`;
    case "team.invited":
      return `${actor} invited team member ${label}.`;
    case "team.joined":
      return `${actor} joined the team as ${label}.`;
    case "team.removed":
      return `${actor} removed team member ${label}.`;
    case "plan.changed":
      return `${actor} changed the plan to ${label}.`;
    case "module.bought":
      return `${actor} bought module ${label}.`;
    case "webhook.created":
      return `${actor} added webhook ${label}.`;
    case "webhook.paused":
      return `${actor} turned webhook ${label} off.`;
    case "webhook.resumed":
      return `${actor} turned webhook ${label} on.`;
    case "webhook.failed":
      return `Webhook ${label} could not be sent.`;
  }
}

/** The closest matching actor row for a stored event, which has no actor column of its own. */
export function actorNear(
  rows: ReadonlyArray<{ actor_name: string; action: string; created_at: string }>,
  action: string,
  at: string | null,
): string | null {
  if (!at) return null;
  const target = Date.parse(at);
  const matches = rows
    .filter((row) => row.action === action)
    .toSorted((left, right) => {
      const leftGap = Math.abs(Date.parse(left.created_at) - target);
      const rightGap = Math.abs(Date.parse(right.created_at) - target);
      return leftGap - rightGap;
    });
  return matches[0]?.actor_name?.trim() || null;
}

/** "Growth" for a stored plan code, or the code itself when it is unknown. */
export function planActivityLabel(plan: string): string {
  return PLAN_LABEL[plan as keyof typeof PLAN_LABEL] ?? plan;
}
