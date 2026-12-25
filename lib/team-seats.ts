import { dollarsFromCents } from "@/lib/business-words";
import { roleWord, type PendingInvite } from "@/lib/db/team";
import {
  checkLimit,
  formatCount,
  planLabel,
  type LimitValue,
  type PlanLimitState,
} from "@/lib/limits";
import type { PaymentCatalog } from "@/lib/payments/words";

/**
 * The Team screen numbers and pending-invite lines. The seat limit and used
 * count come from the same plan_limits_state()/checkLimit path the plan screen
 * uses; the pending list reads the same invite rows the screen fetches.
 */

export const TEAM_INVITE_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

export const TEAM_SEAT_WORDS = {
  includedLabel: "Seats included",
  inUseLabel: "Seats in use",
  notSet: "Not set",
  unlimited: "Unlimited staff seats",
  starterNote: (included: string) =>
    `Starter includes ${included} for the owner only. Team seats for staff are not included.`,
  extraLine: (monthlyCents: number, onceCents: number) =>
    `One more team seat: ${dollarsFromCents(monthlyCents)} a month and ${dollarsFromCents(onceCents)} once.`,
  extraNotSet: "The price for one more team seat is not set.",
  unread: "Your team seats could not be read. Reload the page. If it still fails, contact pr-axis.",
} as const;

export type TeamSeatsModel = {
  planLabel: string;
  includedText: string;
  usedText: string;
  extraLine: string | null;
  starterLine: string | null;
  limitLine: string | null;
  canAddSeat: boolean;
};

function includedWords(limit: LimitValue): string {
  if (limit === null) return TEAM_SEAT_WORDS.notSet;
  if (limit === "unlimited") return TEAM_SEAT_WORDS.unlimited;
  return `${formatCount(limit)} ${limit === 1 ? "staff seat" : "staff seats"}`;
}

function seatPriceLine(catalog: PaymentCatalog | null): string {
  // The plan rules hold one add-on price pair (`business_slot_monthly` and
  // `business_slot_price`) and no separate team-seat price. Use that pair, in
  // the same words the plan screen uses, until a seat price rule exists.
  const monthly = catalog?.slotMonthlyCents ?? null;
  const once = catalog?.slotOnceCents ?? null;
  if (monthly === null || once === null) return TEAM_SEAT_WORDS.extraNotSet;
  return TEAM_SEAT_WORDS.extraLine(monthly, once);
}

export function buildTeamSeatsModel(
  state: PlanLimitState,
  catalog: PaymentCatalog | null,
): TeamSeatsModel {
  const check = checkLimit(state, "staff_seats", { add: 1 });
  const includedText = includedWords(check.limit);
  const usedText = formatCount(Math.max(0, state.usage.staff_seats));
  return {
    planLabel: planLabel(state.plan),
    includedText,
    usedText,
    extraLine: state.plan === "starter" ? null : seatPriceLine(catalog),
    starterLine:
      state.plan === "starter" ? TEAM_SEAT_WORDS.starterNote(includedText) : null,
    limitLine: check.allowed ? null : check.refusal,
    canAddSeat: check.allowed,
  };
}

function dayWords(iso: string, timeZone: string): string {
  const when = new Date(iso);
  if (Number.isNaN(when.getTime())) return iso.slice(0, 10);
  try {
    return new Intl.DateTimeFormat("en-GB", {
      day: "numeric",
      month: "short",
      year: "numeric",
      timeZone,
    }).format(when);
  } catch {
    return iso.slice(0, 10);
  }
}

export type PendingInviteRow = PendingInvite & {
  roleLabel: string;
  sentLine: string;
  expiryLine: string;
  expired: boolean;
};

/** One row per invite that is not accepted, including an expired invite. */
export function pendingInviteRows(
  invites: PendingInvite[],
  timeZone: string,
  nowIso: string,
): PendingInviteRow[] {
  const now = Date.parse(nowIso);
  return invites.map((invite) => {
    const expiry = Date.parse(invite.expiresAt);
    const expired =
      Number.isFinite(now) && Number.isFinite(expiry) ? expiry <= now : false;
    const sent = dayWords(invite.sentAt, timeZone);
    const expires = dayWords(invite.expiresAt, timeZone);
    return {
      ...invite,
      roleLabel: roleWord(invite.role),
      sentLine: `Sent ${sent}`,
      expiryLine: expired ? `Expired ${expires}` : `Expires ${expires}`,
      expired,
    };
  });
}
