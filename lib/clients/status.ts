import type { TenantStatus } from "@/lib/db/types";

/**
 * One label and one tone per tenant status. The list page, the client details
 * page and the CSV export all read these, so a new status cannot show up as a
 * raw snake_case value in one of them.
 */
export const STATUS_LABEL: Record<TenantStatus, string> = {
  onboarding: "Onboarding",
  ready_for_review: "Ready for review",
  active: "Active",
  paused: "Paused",
  offboarded: "Offboarded",
};

export type StatusTone = "neutral" | "ok" | "warn" | "danger";

export function statusTone(status: string): StatusTone {
  if (status === "active") return "ok";
  if (status === "ready_for_review") return "warn";
  if (status === "onboarding") return "neutral";
  if (status === "paused") return "warn";
  return "neutral";
}
