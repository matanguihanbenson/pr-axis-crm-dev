/**
 * The contract in platform spec 14.1. Every trigger posts this body to the
 * tenant's parent workflow webhook, so the shared sub-workflows read one shape.
 */

export type N8nTriggerEvent =
  | "new-contact"
  | "inquiry"
  | "missed-call"
  | "booking-created"
  | "appointment-confirmed"
  | "appointment-cancelled"
  | "no-show"
  | "job-done";

/** A contact in the shape the sub-workflows expect. */
export type N8nLead = {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  source: string;
  lastActivityAt: string | null;
  replied: boolean;
  booked: boolean;
  noShow: boolean;
  jobDone: boolean;
  reviewLeft: boolean;
};

export type N8nBooking = {
  appointmentId: string;
  appointmentTime: string | null;
  endsAt: string | null;
  status: string;
};

/**
 * The body a caller passes to `postTrigger`. The client adds `runId` (T-110)
 * itself, so a caller cannot name or reuse a run.
 */
export type N8nTriggerPayload = {
  lead: N8nLead;
  event: N8nTriggerEvent;
  config: Record<string, unknown>;
  booking?: N8nBooking;
};

export type TriggerResult = {
  delivered: boolean;
  /** Why the trigger was skipped or failed. Never shown to a client. */
  reason: string | null;
};
