/** Onboarding links, one place (onboarding spec section 6). */

import { DAYS, type BusinessHours, type DayHours } from "./onboarding-fields";
import { STEP_LABEL } from "./onboarding-flow";

/** The admin app. The onboarding stepper, the review link and the booking page share it. */
export const APP_ORIGIN = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

/** The invited path's link; the stepper lives at /onboarding on the app origin. */
export function onboardingLink(slug: string): string {
  return `${APP_ORIGIN.replace(/\/+$/, "")}/onboarding/${slug}`;
}

/** The self-serve entry; the tenant resolves from the signed-in session. */
export function onboardingEntryLink(): string {
  return `${APP_ORIGIN.replace(/\/+$/, "")}/onboarding`;
}

export function reviewLink(slug: string, reviewToken: string): string {
  return `${APP_ORIGIN}/preview/${slug}?token=${reviewToken}`;
}

export function clientPreviewLink(slug: string, previewToken: string): string {
  return `${APP_ORIGIN}/client-preview/${slug}?token=${previewToken}`;
}

/** The tenant's public booking page, the value `tenants.booking_link` stores. */
export function bookingPageLink(slug: string, origin = APP_ORIGIN): string {
  return `${origin.replace(/\/+$/, "")}/booking/${slug}`;
}

/** Seven days, from the invite's creation. */
export const ONBOARDING_CODE_TTL_DAYS = 7;

/** The states the details page shows for the onboarding card (section 4.2). */
export const ONBOARDING_STATUS_LABEL = {
  not_sent: "Not sent",
  sent: "Sent",
  in_progress: "In progress",
  submitted: "Submitted",
  approved: "Approved",
} as const;

/** The four steps, in order, as the details page names them (section 4.2). */
export const ONBOARDING_STEP_LABEL = {
  business: STEP_LABEL.business,
  hours: STEP_LABEL.hours,
  contact: STEP_LABEL.contact,
  services: STEP_LABEL.services,
  brand: STEP_LABEL.brand,
} as const;

/** One label for the details page, from the tenant status and the invite state. */
export function onboardingStatusLabel(
  tenantStatus: string,
  state: keyof typeof ONBOARDING_STATUS_LABEL,
): string {
  if (tenantStatus === "ready_for_review") return "Ready for review";
  if (tenantStatus === "active" || tenantStatus === "paused") {
    return ONBOARDING_STATUS_LABEL.approved;
  }
  return ONBOARDING_STATUS_LABEL[state];
}

const SHORT_DAY: Record<string, string> = {
  monday: "Mon",
  tuesday: "Tue",
  wednesday: "Wed",
  thursday: "Thu",
  friday: "Fri",
  saturday: "Sat",
  sunday: "Sun",
};

function dayText(day: DayHours): string {
  return day.closed ? "Closed" : `${day.open}-${day.close}`;
}

/** "Mon-Fri 9:00-17:00, Sat 9:00-13:00, Sun Closed" (section 4.1). */
export function formatBusinessHours(hours: BusinessHours): string {
  const runs: Array<{ days: string[]; text: string }> = [];
  for (const { key } of DAYS) {
    const text = dayText(hours[key]);
    const short = SHORT_DAY[key] ?? key;
    const last = runs[runs.length - 1];
    if (last && last.text === text) last.days.push(short);
    else runs.push({ days: [short], text });
  }

  return runs
    .map((run) => {
      const span =
        run.days.length > 1
          ? `${run.days[0]}-${run.days[run.days.length - 1]}`
          : run.days[0];
      return `${span} ${run.text}`;
    })
    .join(", ");
}
