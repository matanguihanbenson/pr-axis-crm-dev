/** The kind of work a row belongs to, used by the inbox tabs and filters. */
export type NotificationKind = "decision" | "email" | "notice";

/** Where a row sits in the inbox. A row starts open. */
export type NotificationStatus = "open" | "snoozed" | "done" | "archived";

/** One unread inbox row the bell lists. */
export type AppNotification = {
  id: string;
  href: string;
  label: string;
  detail?: string;
  time?: string;
};

/** One real notification the inbox lists. */
export type NotificationItem = {
  id: string;
  href: string;
  label: string;
  detail: string;
  kind: NotificationKind;
  /** The screen the row opens, used by the filters. */
  source: string;
  /** A server-formatted time, so the server and the client render the same text. */
  time?: string;
  /** The full text a message carries, when the detail should show more than `detail`. */
  body?: string;
  /** Labeled facts for the detail, such as a booking's date, time and contact. */
  fields?: Array<{ label: string; value: string }>;
  unread: boolean;
  status?: NotificationStatus;
};

export const CLIENT_NOTIFICATIONS_HREF = "/notifications";
export const ADMIN_NOTIFICATIONS_HREF = "/admin/notifications";

export type TeamNoticeKind = "role_changed" | "handover" | "removed" | "left";
export type TeamNoticeAudience = "affected" | "owner";
export type TeamNoticeRole = "client_admin" | "client_user" | null;

export type TeamNotice = {
  kind: TeamNoticeKind;
  audience: TeamNoticeAudience;
  businessName: string;
  role: TeamNoticeRole;
  reason: string | null;
};

/** A notice opens the team page for people who still belong, or the business picker after a removal or leave. */
export function teamNoticeHref(kind: TeamNoticeKind, audience: TeamNoticeAudience): string {
  if (audience === "owner") return "/settings/users";
  if (kind === "handover" || kind === "role_changed") return "/settings/users";
  return "/choose-business";
}

/** Plain notice words: only the business name, the change and an optional reason. */
export function teamNoticeCopy(notice: TeamNotice): { label: string; detail: string } {
  const business = notice.businessName.trim() || "this business";
  if (notice.kind === "removed") {
    if (notice.audience === "affected") {
      return {
        label: `You were removed from ${business}.`,
        detail: notice.reason
          ? `You were removed from ${business}. Reason: ${notice.reason}`
          : `You were removed from ${business}. You no longer have access to this business.`,
      };
    }
    return {
      label: `A team member was removed from ${business}.`,
      detail: `A team member was removed from ${business}.`,
    };
  }

  if (notice.kind === "left") {
    if (notice.audience === "affected") {
      return {
        label: `You left ${business}.`,
        detail: `You left ${business}. Your work stays.`,
      };
    }
    return {
      label: `An owner left ${business}.`,
      detail: `An owner left ${business}.`,
    };
  }

  if (notice.kind === "handover") {
    if (notice.audience === "affected") {
      const roleLine =
        notice.role === "client_admin"
          ? `You are now the Owner of ${business}.`
          : `You are now Staff at ${business}.`;
      return { label: roleLine, detail: roleLine };
    }
    return {
      label: `An Owner was added at ${business}.`,
      detail: `A new Owner was added at ${business}.`,
    };
  }

  if (notice.audience === "affected") {
    const roleLine =
      notice.role === "client_admin"
        ? `You are now the Owner of ${business}.`
        : `You are now Staff at ${business}.`;
    return { label: `Your role at ${business} changed.`, detail: roleLine };
  }
  return {
    label: `A role changed at ${business}.`,
    detail: `A team member's role changed at ${business}.`,
  };
}

function formatter(options: Intl.DateTimeFormatOptions, timeZone?: string | null) {
  try {
    return new Intl.DateTimeFormat("en-US", timeZone ? { ...options, timeZone } : options);
  } catch {
    return new Intl.DateTimeFormat("en-US", options);
  }
}

export function notificationTime(iso: string, timeZone?: string | null): string {
  return formatter({ month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }, timeZone).format(
    new Date(iso),
  );
}

export function notificationDay(iso: string, timeZone?: string | null): string {
  return formatter({ weekday: "short", month: "short", day: "numeric", year: "numeric" }, timeZone).format(
    new Date(iso),
  );
}

export function notificationClock(iso: string, timeZone?: string | null): string {
  return formatter({ hour: "numeric", minute: "2-digit" }, timeZone).format(new Date(iso));
}

export function bookingDay(date: string): string {
  return formatter({ weekday: "short", month: "short", day: "numeric", year: "numeric" }, "UTC").format(
    new Date(`${date}T00:00:00Z`),
  );
}

/**
 * The bell lists open rows the signed-in user has not read, so its number and
 * its panel agree with the inbox screen and both drop when a row is read.
 */
export function bellNotifications(items: readonly NotificationItem[]): AppNotification[] {
  return items
    .filter((item) => item.unread && (item.status ?? "open") === "open")
    .map(({ id, href, label, detail, time }) => ({ id, href, label, detail, time }));
}
