export const BOOKING_LINK_INACTIVE = "This booking link is not active.";
export const BOOKING_CONFIRMATION = "Booked. You will get a message from us before the visit.";
export const BOOKING_SLOT_TAKEN = "That time is no longer available. Choose another time.";
export const BOOKING_NO_HOURS = "The owner has not set hours yet. Ask them for a time.";
export const BOOKING_NO_FIT = "No times fit the owner's hours in this range. Try another day.";
export const BOOKING_HOURS_SAVING = "Saving your hours...";
export const BOOKING_HOURS_SAVED = "Your hours are saved";
export const BOOKING_SERVICES_EMPTY = "No services are open for booking right now.";
export const BOOKING_SERVICE_UNAVAILABLE =
  "That service is no longer available. Choose another service.";
export const BOOKING_FORM_TOO_FAST = "Please wait a moment, then try again.";

/** A submitted form older than this is a stale page, not a person. */
export const BOOKING_FORM_MAX_AGE_MS = 24 * 60 * 60 * 1000;
export const MIN_BOOKING_SUBMIT_MS = 1500;

export function bookingFormElapsed(startedAt: string, now = Date.now()): number {
  const started = Date.parse(startedAt);
  if (!Number.isFinite(started)) return Number.NaN;
  return now - started;
}
