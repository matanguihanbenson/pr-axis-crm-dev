import { businessHoursFrom, DAYS, type BusinessHours } from "@/lib/onboarding-fields";

export const BOOKING_DAYS = 14;
const MINUTES_AHEAD = 30;

/**
 * The statuses that still take public bookings. An unapproved client may take
 * bookings, but a paused or offboarded one may not. This is an allow list, so a
 * status added later stays closed until this list names it.
 */
const OPEN_BOOKING_STATUSES: readonly string[] = ["active", "onboarding", "ready_for_review"];

/** One answer for the page, the public view rule and the booking write. */
export function isBookingOpen(tenant: { status: string }): boolean {
  return OPEN_BOOKING_STATUSES.includes(tenant.status);
}

export type BookingCapacitySettings = {
  slotMinutes: number;
  maxPerHour: number | null;
  maxPerDay: number | null;
  windowStart: string | null;
  windowEnd: string | null;
};

export const BOOKING_BUFFER_OPTIONS = [0, 15, 30, 60] as const;
export const BOOKING_MIN_NOTICE_OPTIONS = [30, 60, 120, 240, 480, 1440] as const;
export const BOOKING_DAY_OFF_NOTE_MAX = 120;
export const BOOKING_DAYS_OFF_MAX = 100;

export type BookingWeekday = keyof BusinessHours;
export type BookingAvailabilityDay = { open: string; close: string };
/** Only enabled weekdays are keys. An empty object is set with every day off. */
export type BookingAvailability = Partial<Record<BookingWeekday, BookingAvailabilityDay>>;
export type BookingDayOff = { date: string; note: string };

export type BookingAvailabilitySettings = {
  availability: BookingAvailability | null;
  bufferMinutes: number;
  minNoticeMinutes: number;
  daysOff: BookingDayOff[];
};

export type BookingSlotSettings = BookingSettings & BookingAvailabilitySettings;

export type BookingAvailabilityRow = {
  booking_availability?: unknown;
  booking_buffer_minutes?: number | null;
  booking_min_notice_minutes?: number | null;
  booking_days_off?: unknown;
};

/** The ways a business can meet a customer, in the order the page offers them. */
export const MEETING_METHODS = [
  { id: "in_person", label: "In person" },
  { id: "phone", label: "Phone call" },
  { id: "google_meet", label: "Google Meet" },
  { id: "zoom", label: "Zoom" },
  { id: "custom", label: "Custom" },
] as const;

export type MeetingMethodId = (typeof MEETING_METHODS)[number]["id"];

export const MEETING_DETAILS_MAX = 300;
export const MEETING_LABEL_MAX = 60;
export const BOOKING_INTRO_MAX = 300;

export type MeetingMethod = {
  id: MeetingMethodId;
  /** What the visitor sees: the catalog label, or the name a business typed. */
  label: string;
  /** The address, link or note the method hands over. Empty for a phone call. */
  details: string;
};

/**
 * A self-serve tenant never chose a way to meet, and the page refuses to take
 * bookings with none. The stepper requires a business phone, so the phone is
 * the one method that can be offered without asking for anything new.
 */
export function defaultBookingMeetingMethods(): MeetingMethod[] {
  const method = MEETING_METHODS.find((entry) => entry.id === "phone");
  return method ? [{ id: "phone", label: method.label, details: "" }] : [];
}

export type BookingSettings = BookingCapacitySettings & {
  meetingMethods: MeetingMethod[];
  intro: string;
};

export type BookingSettingsRow = {
  booking_slot_minutes: number | null;
  booking_max_per_hour: number | null;
  booking_max_per_day: number | null;
  booking_window_start: string | null;
  booking_window_end: string | null;
  booking_meeting_methods: unknown;
  booking_intro: string;
};

const MEETING_IDS = MEETING_METHODS.map((method) => method.id) as MeetingMethodId[];

export function meetingEnabledName(id: MeetingMethodId): string {
  return `${id}_enabled`;
}

export function meetingFieldName(id: MeetingMethodId): string {
  return `meeting_${id}`;
}

/**
 * The stored column is jsonb, so a row written by an older build or by hand is
 * read defensively: an entry without a known id or a label is dropped.
 */
export function meetingMethodsFrom(value: unknown): MeetingMethod[] {
  if (!Array.isArray(value)) return [];
  const methods: MeetingMethod[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const { id, label, details } = entry as Record<string, unknown>;
    if (typeof id !== "string" || !MEETING_IDS.includes(id as MeetingMethodId)) continue;
    if (typeof label !== "string" || !label.trim()) continue;
    methods.push({
      id: id as MeetingMethodId,
      label: label.trim(),
      details: typeof details === "string" ? details.trim() : "",
    });
  }
  return methods;
}

function clockOnly(value: string | null): string | null {
  if (!value) return null;
  const match = /^(\d{2}):(\d{2})/.exec(value);
  return match ? `${match[1]}:${match[2]}` : null;
}

export function bookingSettingsFrom(row: BookingSettingsRow): BookingSettings {
  const windowStart = clockOnly(row.booking_window_start);
  const windowEnd = clockOnly(row.booking_window_end);
  return {
    slotMinutes: row.booking_slot_minutes === 60 ? 60 : 30,
    maxPerHour: row.booking_max_per_hour ?? null,
    maxPerDay: row.booking_max_per_day ?? null,
    windowStart: windowStart && windowEnd ? windowStart : null,
    windowEnd: windowStart && windowEnd ? windowEnd : null,
    meetingMethods: meetingMethodsFrom(row.booking_meeting_methods),
    intro: row.booking_intro,
  };
}

function isDateKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}

function availabilityFrom(value: unknown): BookingAvailability | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const source = value as Record<string, unknown>;
  const availability: BookingAvailability = {};
  for (const { key } of DAYS) {
    const raw = source[key];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
    const day = raw as Record<string, unknown>;
    if (typeof day.open !== "string" || typeof day.close !== "string") continue;
    const open = minutesFromClock(day.open);
    const close = minutesFromClock(day.close);
    if (open === null || close === null || close <= open) continue;
    availability[key] = { open: day.open, close: day.close };
  }
  return availability;
}

function daysOffFrom(value: unknown): BookingDayOff[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const days: BookingDayOff[] = [];
  for (const entry of value) {
    if (!entry || typeof entry !== "object") continue;
    const { date, note } = entry as Record<string, unknown>;
    if (typeof date !== "string" || !isDateKey(date) || seen.has(date)) continue;
    seen.add(date);
    days.push({ date, note: typeof note === "string" ? note.trim() : "" });
  }
  return days.sort((a, b) => a.date.localeCompare(b.date));
}

export function bookingAvailabilityFrom(row: BookingAvailabilityRow): BookingAvailabilitySettings {
  const buffer = Number(row.booking_buffer_minutes);
  const notice = Number(row.booking_min_notice_minutes);
  return {
    availability: availabilityFrom(row.booking_availability),
    bufferMinutes: (BOOKING_BUFFER_OPTIONS as readonly number[]).includes(buffer) ? buffer : 0,
    minNoticeMinutes:
      Number.isFinite(notice) && notice >= 0 ? Math.floor(notice) : MINUTES_AHEAD,
    daysOff: daysOffFrom(row.booking_days_off),
  };
}

/** The weekday rule the booking link uses when no owner rule is set. */
export function bookingAvailabilityFromHours(storedHours: unknown): BookingAvailability | null {
  if (storedHours === null || storedHours === undefined) return null;
  const hours = businessHoursFrom(storedHours);
  const open: BookingAvailability = {};
  for (const { key } of DAYS) {
    const day = hours[key];
    if (day.closed) continue;
    const start = minutesFromClock(day.open);
    const end = minutesFromClock(day.close);
    if (start === null || end === null || end <= start) continue;
    open[key] = { open: day.open, close: day.close };
  }
  return Object.keys(open).length > 0 ? open : null;
}

function effectiveWeekHours(
  storedHours: unknown,
  availability: BookingAvailability | null,
): BookingAvailability | null {
  if (availability !== null) return availability;
  return bookingAvailabilityFromHours(storedHours);
}

function shortClock(value: string): string {
  const [hours = "0", minutes = "00"] = value.split(":");
  return `${Number(hours)}:${minutes}`;
}

/** A plain line for the public page, grouping days with the same hours. */
export function bookingHoursSummary(
  storedHours: unknown,
  availability: BookingAvailability | null,
): string | null {
  const hours = effectiveWeekHours(storedHours, availability);
  if (!hours) return null;
  const groups: Array<{ start: number; end: number; open: string; close: string }> = [];
  for (const { key } of DAYS) {
    const day = hours[key];
    if (!day) continue;
    const index = DAYS.findIndex((entry) => entry.key === key);
    const previous = groups.at(-1);
    if (
      previous &&
      previous.end === index - 1 &&
      previous.open === day.open &&
      previous.close === day.close
    ) {
      previous.end = index;
    } else {
      groups.push({ start: index, end: index, open: day.open, close: day.close });
    }
  }
  if (groups.length === 0) return null;
  const parts = groups.map((group) => {
    const label =
      group.start === 0 && group.end === DAYS.length - 1
        ? "every day"
        : group.start === group.end
          ? DAYS[group.start]?.label ?? ""
          : `${DAYS[group.start]?.label ?? ""} to ${DAYS[group.end]?.label ?? ""}`;
    return `${label}, ${shortClock(group.open)} to ${shortClock(group.close)}`;
  });
  return `Available ${parts.join("; ")}`;
}

export function upcomingBookingDaysOff(
  daysOff: BookingDayOff[],
  today: string,
): BookingDayOff[] {
  return daysOff
    .filter((entry) => entry.date >= today)
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function bookingDateLabel(date: string): string {
  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${date}T12:00:00Z`));
}

export function bookingSlotSettingsFrom(
  row: BookingSettingsRow & BookingAvailabilityRow,
): BookingSlotSettings {
  return { ...bookingSettingsFrom(row), ...bookingAvailabilityFrom(row) };
}

export type BookingSlot = {
  start: string;
  label: string;
  /** The clock hour's remaining count, and only when an hour cap above one is set. */
  remaining: number | null;
  full: boolean;
};
export type BookingHour = {
  hour: number;
  label: string;
  remaining: number | null;
  full: boolean;
  slots: BookingSlot[];
};
export type BookingDay = {
  date: string;
  label: string;
  longLabel: string;
  weekday: string;
  remaining: number | null;
  full: boolean;
  hourRequired: boolean;
  hours: BookingHour[];
  slots: BookingSlot[];
};

function parts(date: Date, timeZone: string): Record<string, string> {
  const formatted = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour12: false,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(date);
  return Object.fromEntries(
    formatted.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]),
  );
}

function offsetMinutes(date: Date, timeZone: string): number {
  const values = parts(date, timeZone);
  const asUtc = Date.UTC(
    Number(values.year),
    Number(values.month) - 1,
    Number(values.day),
    Number(values.hour) % 24,
    Number(values.minute),
    Number(values.second),
  );
  return (asUtc - date.getTime()) / 60_000;
}

/** A wall-clock date and time in the tenant's zone, as a real instant. */
export function zonedTimeToUtc(date: string, time: string, timeZone: string): Date {
  const guess = new Date(`${date}T${time}:00Z`);
  const first = offsetMinutes(guess, timeZone);
  const adjusted = new Date(guess.getTime() - first * 60_000);
  // A DST boundary changes the offset, so the answer is checked once more.
  const second = offsetMinutes(adjusted, timeZone);
  return new Date(guess.getTime() - second * 60_000);
}

/** A stored instant as the wall clock a datetime-local field shows. */
export function wallClockValue(value: string, timeZone: string): string {
  const values = parts(new Date(value), timeZone);
  const hour = values.hour === "24" ? "00" : values.hour;
  return `${values.year}-${values.month}-${values.day}T${hour}:${values.minute}`;
}

export function dateInZone(date: Date, timeZone: string): string {
  const values = parts(date, timeZone);
  return `${values.year}-${values.month}-${values.day}`;
}

export function hourInZone(date: Date, timeZone: string): number {
  return Number(parts(date, timeZone).hour) % 24;
}

export function addDays(date: string, days: number): string {
  const next = new Date(`${date}T12:00:00Z`);
  next.setUTCDate(next.getUTCDate() + days);
  return next.toISOString().slice(0, 10);
}

function minutesFromClock(value: string): number | null {
  const match = /^(\d{2}):(\d{2})$/.exec(value);
  if (!match) return null;
  return Number(match[1]) * 60 + Number(match[2]);
}

export function clockLabel(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  const suffix = hours >= 12 ? "PM" : "AM";
  const shown = hours % 12 === 0 ? 12 : hours % 12;
  return `${shown}:${String(rest).padStart(2, "0")} ${suffix}`;
}

export function longDateLabel(date: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone,
  }).format(new Date(`${date}T12:00:00Z`));
}

export function fullHourMessage(label: string): string {
  return `${label} has reached its limit. Please choose another hour.`;
}

export function fullDayMessage(label: string): string {
  return `${label} is fully booked. Please choose another day.`;
}

export type BookingCounts = {
  /** Live real booking starts inside the read window, as ISO instants. */
  starts: string[];
  /** Live real booking ends in the same order as starts; a missing end uses the slot length. */
  ends?: Array<string | null>;
  /** Live real date-only bookings, as YYYY-MM-DD. */
  dates: string[];
};

/**
 * The displayed month's dates, starting today when the month is the current
 * one, so a past day is never offered and the read window stays one month.
 */
function monthDates(month: string, today: string): string[] {
  const first = `${month}-01`;
  const next = new Date(`${first}T12:00:00Z`);
  next.setUTCMonth(next.getUTCMonth() + 1);
  const last = addDays(next.toISOString().slice(0, 10), -1);
  const dates: string[] = [];
  for (let date = first > today ? first : today; date <= last; date = addDays(date, 1)) {
    dates.push(date);
  }
  return dates;
}

/**
 * Every bookable day in the next two weeks, or in one month when `month` is
 * given, with its remaining count, its hours, and which slots are open. A
 * closed day, or a day whose opening hours fall entirely outside the bookable
 * window, is left out.
 */
export function buildBookingDays(
  storedHours: unknown,
  timeZone: string,
  counts: BookingCounts,
  settings: BookingCapacitySettings & Partial<BookingAvailabilitySettings>,
  now = new Date(),
  month?: string,
): BookingDay[] {
  const hours: BusinessHours = businessHoursFrom(storedHours);
  const availability = settings.availability ?? null;
  const bufferMinutes = settings.bufferMinutes ?? 0;
  const minNoticeMinutes = settings.minNoticeMinutes ?? MINUTES_AHEAD;
  const daysOff = new Set((settings.daysOff ?? []).map((entry) => entry.date));
  const slotMs = settings.slotMinutes * 60_000;
  const bufferMs = bufferMinutes * 60_000;
  const booked = counts.starts.map((value, index) => {
    const start = new Date(value);
    const rawEnd = counts.ends?.[index];
    const parsedEnd = rawEnd ? new Date(rawEnd) : null;
    return {
      startMs: start.getTime(),
      endMs: parsedEnd && !Number.isNaN(parsedEnd.getTime()) ? parsedEnd.getTime() : start.getTime() + slotMs,
    };
  });
  const takenStarts = new Set(booked.map((entry) => new Date(entry.startMs).toISOString()));
  const startsByDate = new Map<string, number>();
  const startsByDateHour = new Map<string, number>();
  for (const value of counts.starts) {
    const instant = new Date(value);
    const date = dateInZone(instant, timeZone);
    startsByDate.set(date, (startsByDate.get(date) ?? 0) + 1);
    const key = `${date}:${hourInZone(instant, timeZone)}`;
    startsByDateHour.set(key, (startsByDateHour.get(key) ?? 0) + 1);
  }
  const dateOnlyCounts = new Map<string, number>();
  for (const date of counts.dates) {
    dateOnlyCounts.set(date, (dateOnlyCounts.get(date) ?? 0) + 1);
  }

  const earliest = now.getTime() + minNoticeMinutes * 60_000;
  const today = dateInZone(now, timeZone);
  const days: BookingDay[] = [];
  const windowStart = settings.windowStart ? minutesFromClock(settings.windowStart) : null;
  const windowEnd = settings.windowEnd ? minutesFromClock(settings.windowEnd) : null;

  const dates = month
    ? monthDates(month, today)
    : Array.from({ length: BOOKING_DAYS }, (_, offset) => addDays(today, offset));
  for (const date of dates) {
    if (daysOff.has(date)) continue;
    const weekdayIndex = new Date(`${date}T12:00:00Z`).getUTCDay();
    // DAYS runs Monday first, while getUTCDay runs Sunday first.
    const key = DAYS[(weekdayIndex + 6) % 7]?.key ?? "monday";

    let open: number | null;
    let close: number | null;
    if (availability) {
      const rule = availability[key];
      open = rule ? minutesFromClock(rule.open) : null;
      close = rule ? minutesFromClock(rule.close) : null;
    } else {
      const day = hours[key];
      open = day.closed ? null : minutesFromClock(day.open);
      close = day.closed ? null : minutesFromClock(day.close);
    }
    if (open === null || close === null || close <= open) continue;

    const startMinute = Math.max(open, windowStart ?? open);
    const endMinute = Math.min(close, windowEnd ?? close);
    if (endMinute <= startMinute) continue;

    const dayBookingCount = (startsByDate.get(date) ?? 0) + (dateOnlyCounts.get(date) ?? 0);
    const dayRemaining =
      settings.maxPerDay === null ? null : Math.max(settings.maxPerDay - dayBookingCount, 0);

    const hoursByNumber = new Map<number, BookingHour & { open: number }>();
    const slots: BookingSlot[] = [];

    for (
      let minute = startMinute;
      minute + settings.slotMinutes + bufferMinutes <= endMinute;
      minute += settings.slotMinutes
    ) {
      const clock = `${String(Math.floor(minute / 60)).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
      const start = zonedTimeToUtc(date, clock, timeZone);
      if (start.getTime() < earliest) continue;

      const hour = Math.floor(minute / 60);
      const hourCount = startsByDateHour.get(`${date}:${hour}`) ?? 0;
      // A limit of 1 is the per-slot rule (D-156/D-163); only a number above 1
      // is a clock-hour cap.
      const hourRemaining =
        settings.maxPerHour !== null && settings.maxPerHour > 1
          ? Math.max(settings.maxPerHour - hourCount, 0)
          : null;
      const slotTaken = settings.maxPerHour === 1 && takenStarts.has(start.toISOString());
      const startMs = start.getTime();
      const endMs = startMs + slotMs;
      const bufferTaken = booked.some(
        (entry) => startMs < entry.endMs + bufferMs && endMs + bufferMs > entry.startMs,
      );
      const full = dayRemaining === 0 || hourRemaining === 0 || slotTaken || bufferTaken;

      let group = hoursByNumber.get(hour);
      if (!group) {
        group = {
          hour,
          label: clockLabel(hour * 60),
          remaining: hourRemaining,
          full: hourRemaining === 0,
          slots: [],
          open: 0,
        };
        hoursByNumber.set(hour, group);
      }

      const slot = {
        start: start.toISOString(),
        label: clockLabel(minute),
        remaining: hourRemaining,
        full,
      };
      group.slots.push(slot);
      if (!full) {
        group.open += 1;
        slots.push(slot);
      }
    }

    if (hoursByNumber.size === 0) continue;

    const noon = new Date(`${date}T12:00:00Z`);
    days.push({
      date,
      label: new Intl.DateTimeFormat("en-US", {
        month: "short",
        day: "numeric",
        timeZone,
      }).format(noon),
      longLabel: longDateLabel(date, timeZone),
      weekday: new Intl.DateTimeFormat("en-US", {
        weekday: "short",
        timeZone,
      }).format(noon),
      remaining: dayRemaining,
      full: dayRemaining === 0,
      hourRequired: settings.maxPerHour !== null,
      hours: [...hoursByNumber.values()]
        .map(({ open: openCount, ...entry }) => ({ ...entry, full: entry.full || openCount === 0 }))
        .sort((a, b) => a.hour - b.hour),
      slots,
    });
  }

  return days;
}

export function ordinal(value: number): string {
  const mod100 = value % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${value}th`;
  if (value % 10 === 1) return `${value}st`;
  if (value % 10 === 2) return `${value}nd`;
  if (value % 10 === 3) return `${value}rd`;
  return `${value}th`;
}
