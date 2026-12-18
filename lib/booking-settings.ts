import {
  bookingAvailabilityFromHours,
  BOOKING_BUFFER_OPTIONS,
  BOOKING_DAY_OFF_NOTE_MAX,
  BOOKING_DAYS_OFF_MAX,
  BOOKING_INTRO_MAX,
  BOOKING_MIN_NOTICE_OPTIONS,
  MEETING_DETAILS_MAX,
  MEETING_LABEL_MAX,
  MEETING_METHODS,
  meetingEnabledName,
  meetingFieldName,
  type BookingAvailability,
  type BookingAvailabilitySettings,
  type BookingCapacitySettings,
  type BookingDayOff,
  type MeetingMethod,
  type MeetingMethodId,
} from "@/lib/booking";
import { businessHoursFrom, DAYS } from "@/lib/onboarding-fields";

export type BookingSettingsFormInput = {
  slotMinutes: string;
  maxPerHour: string;
  maxPerDay: string;
  windowStart: string;
  windowEnd: string;
};

export type BookingSettingsParse =
  | { ok: true; values: BookingCapacitySettings }
  | { ok: false; error: string; fields: Record<string, string> };

export function bookingSettingsInputFrom(formData: FormData): BookingSettingsFormInput {
  return {
    slotMinutes: String(formData.get("slotMinutes") ?? "30"),
    maxPerHour: String(formData.get("maxPerHour") ?? ""),
    maxPerDay: String(formData.get("maxPerDay") ?? ""),
    windowStart: String(formData.get("windowStart") ?? ""),
    windowEnd: String(formData.get("windowEnd") ?? ""),
  };
}

const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/;

function clockMinutes(value: string): number {
  const [hours = 0, minutes = 0] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

type OpeningFit = "ok" | "outside" | "closed";

// The window is the common bookable range, so every open day has to contain it.
// Wider stored values are still clamped per day for rows saved before E7.
function openingFit(storedHours: unknown, start: number, end: number): OpeningFit {
  const hours = businessHoursFrom(storedHours);
  const openDays = DAYS.map(({ key }) => hours[key]).filter((day) => {
    if (day.closed) return false;
    if (!TIME_OF_DAY.test(day.open) || !TIME_OF_DAY.test(day.close)) return false;
    return clockMinutes(day.close) > clockMinutes(day.open);
  });
  if (openDays.length === 0) return "closed";
  return openDays.every(
    (day) => start >= clockMinutes(day.open) && end <= clockMinutes(day.close),
  )
    ? "ok"
    : "outside";
}

/**
 * The one validation for booking capacity, used by the admin save and the
 * owner's save so the two sides cannot accept different numbers.
 */
export function parseBookingSettings(
  input: BookingSettingsFormInput,
  storedHours: unknown,
): BookingSettingsParse {
  const fields: Record<string, string> = {};

  if (input.slotMinutes !== "30" && input.slotMinutes !== "60") {
    fields.slotMinutes = "Choose 30 or 60 minutes.";
  }

  const limit = (raw: string, key: "maxPerHour" | "maxPerDay") => {
    if (raw === "") return null;
    if (!/^\d+$/.test(raw) || Number(raw) < 1) {
      fields[key] = "Enter a positive whole number, or leave it empty for no limit.";
      return null;
    }
    return Number(raw);
  };

  const maxPerHour = limit(input.maxPerHour, "maxPerHour");
  const maxPerDay = limit(input.maxPerDay, "maxPerDay");

  const windowStart = input.windowStart || null;
  const windowEnd = input.windowEnd || null;

  if ((windowStart && !windowEnd) || (!windowStart && windowEnd)) {
    fields.windowStart = "Set both the start and the end, or leave both empty.";
    fields.windowEnd = "Set both the start and the end, or leave both empty.";
  } else {
    if (windowStart && !TIME_OF_DAY.test(windowStart)) {
      fields.windowStart = "Enter a time as HH:MM.";
    }
    if (windowEnd && !TIME_OF_DAY.test(windowEnd)) {
      fields.windowEnd = "Enter a time as HH:MM.";
    }
    if (
      windowStart &&
      windowEnd &&
      TIME_OF_DAY.test(windowStart) &&
      TIME_OF_DAY.test(windowEnd) &&
      windowEnd <= windowStart
    ) {
      fields.windowEnd = "The end must be after the start.";
    }
  }

  if (Object.keys(fields).length > 0) {
    return { ok: false, error: "Check the highlighted fields and try again.", fields };
  }

  if (windowStart && windowEnd) {
    const fit = openingFit(storedHours, clockMinutes(windowStart), clockMinutes(windowEnd));
    if (fit !== "ok") {
      const message =
        fit === "closed"
          ? "Open at least one day before setting a bookable window."
          : "Choose a window inside every open day's hours.";
      return { ok: false, error: message, fields: { windowStart: message, windowEnd: message } };
    }
  }

  return {
    ok: true,
    values: {
      slotMinutes: Number(input.slotMinutes),
      maxPerHour,
      maxPerDay,
      windowStart,
      windowEnd,
    },
  };
}

export type BookingIntroParse =
  | { ok: true; value: string }
  | { ok: false; error: string; fields: Record<string, string> };

/** The one validation for the intro, used by both saves. */
export function parseBookingIntro(raw: string): BookingIntroParse {
  const value = raw.trim();
  if (value.length > BOOKING_INTRO_MAX) {
    const message = `Keep the introduction under ${BOOKING_INTRO_MAX} characters.`;
    return { ok: false, error: message, fields: { bookingIntro: message } };
  }
  return { ok: true, value };
}

export type MeetingMethodsInput = {
  enabled: Partial<Record<MeetingMethodId, boolean>>;
  details: Partial<Record<MeetingMethodId, string>>;
  customLabel: string;
};

export type MeetingMethodsParse =
  | { ok: true; values: MeetingMethod[] }
  | { ok: false; error: string; fields: Record<string, string> };

const LINK = /^https?:\/\/\S+$/i;

/**
 * The one validation for meeting options, used by the admin save and the
 * owner's save. A method is offered only when switched on and, apart from a
 * phone call, carries the address, link or name the visitor needs (E10).
 */
export function parseMeetingMethods(
  input: MeetingMethodsInput,
  defaultAddress: string | null,
): MeetingMethodsParse {
  const fields: Record<string, string> = {};
  const values: MeetingMethod[] = [];

  for (const method of MEETING_METHODS) {
    if (!input.enabled[method.id]) continue;

    if (method.id === "phone") {
      values.push({ id: method.id, label: method.label, details: "" });
      continue;
    }

    const field = meetingFieldName(method.id);
    const details = (input.details[method.id] ?? "").trim();
    if (details.length > MEETING_DETAILS_MAX) {
      fields[field] = `Keep this under ${MEETING_DETAILS_MAX} characters.`;
      continue;
    }

    if (method.id === "custom") {
      const label = input.customLabel.trim();
      if (!label) {
        fields.meeting_custom_label = "Give this method a name.";
        continue;
      }
      values.push({ id: method.id, label: label.slice(0, MEETING_LABEL_MAX), details });
      continue;
    }

    if (method.id === "in_person") {
      const address = details || (defaultAddress ?? "").trim();
      if (!address) {
        fields[field] = "Add the address customers should come to.";
        continue;
      }
      values.push({ id: method.id, label: method.label, details: address });
      continue;
    }

    if (!details) {
      fields[field] = `Add the ${method.label} link.`;
      continue;
    }
    if (!LINK.test(details)) {
      fields[field] = "Enter a link that starts with http.";
      continue;
    }
    values.push({ id: method.id, label: method.label, details });
  }

  if (Object.keys(fields).length > 0) {
    return { ok: false, error: "Check the meeting options and try again.", fields };
  }
  if (values.length === 0) {
    return { ok: false, error: "Turn on at least one way to meet.", fields: {} };
  }
  return { ok: true, values };
}

export function meetingMethodsInputFrom(formData: FormData): MeetingMethodsInput {
  const enabled: Partial<Record<MeetingMethodId, boolean>> = {};
  const details: Partial<Record<MeetingMethodId, string>> = {};
  for (const method of MEETING_METHODS) {
    enabled[method.id] = formData.get(meetingEnabledName(method.id)) !== null;
    details[method.id] = String(formData.get(meetingFieldName(method.id)) ?? "");
  }
  return {
    enabled,
    details,
    customLabel: String(formData.get("meeting_custom_label") ?? ""),
  };
}

export type BookingAvailabilityFormWeekday = {
  enabled: boolean;
  start: string;
  end: string;
};

export type BookingAvailabilityFormInput = {
  slotMinutes: string;
  bufferMinutes: string;
  minNoticeMinutes: string;
  weekdays: Record<string, BookingAvailabilityFormWeekday>;
  daysOff: Array<{ date: string; note: string }>;
  /** False when the owner changed only the other fields, so a null fallback stays null. */
  weekdaysChanged?: boolean;
};

function sameAvailability(a: BookingAvailability, b: BookingAvailability): boolean {
  return DAYS.every(({ key }) => {
    const left = a[key];
    const right = b[key];
    if (!left || !right) return !left && !right;
    return left.open === right.open && left.close === right.close;
  });
}

/**
 * A null availability means "keep using the business hours". Saving only the
 * buffer, notice, slot length or days off must not turn that fallback into an
 * explicit empty rule that closes every day.
 */
export function resolveSavedAvailability(input: {
  current: BookingAvailability | null;
  saved: BookingAvailability | null;
  businessHours: unknown;
  weekdaysChanged?: boolean;
}): BookingAvailability | null {
  if (input.saved === null) return input.current;
  if (input.weekdaysChanged === false) return input.current;
  if (input.weekdaysChanged === true) return input.saved;
  if (input.current === null) {
    if (Object.keys(input.saved).length === 0) return null;
    const fromHours = bookingAvailabilityFromHours(input.businessHours);
    if (fromHours && sameAvailability(input.saved, fromHours)) return null;
  }
  return input.saved;
}

export type BookingAvailabilityParse =
  | {
      ok: true;
      values: BookingAvailabilitySettings & { slotMinutes: number };
    }
  | { ok: false; error: string; fields: Record<string, string> };

export function parseBookingAvailability(
  input: BookingAvailabilityFormInput,
): BookingAvailabilityParse {
  const fields: Record<string, string> = {};

  if (input.slotMinutes !== "30" && input.slotMinutes !== "60") {
    fields.slotMinutes = "Choose 30 or 60 minutes.";
  }

  const buffer = Number(input.bufferMinutes);
  if (!(BOOKING_BUFFER_OPTIONS as readonly number[]).includes(buffer)) {
    fields.bufferMinutes = "Choose 0, 15, 30 or 60 minutes.";
  }

  const notice = Number(input.minNoticeMinutes);
  if (!(BOOKING_MIN_NOTICE_OPTIONS as readonly number[]).includes(notice)) {
    fields.minNoticeMinutes = "Choose a minimum notice option.";
  }

  const availability: BookingAvailability = {};
  for (const { key } of DAYS) {
    const day = input.weekdays[key];
    if (!day?.enabled) continue;
    const start = day.start;
    const end = day.end;
    if (!TIME_OF_DAY.test(start)) {
      fields[`${key}Start`] = "Enter a start time as HH:MM.";
    }
    if (!TIME_OF_DAY.test(end)) {
      fields[`${key}End`] = "Enter an end time as HH:MM.";
    }
    if (
      TIME_OF_DAY.test(start) &&
      TIME_OF_DAY.test(end) &&
      clockMinutes(end) <= clockMinutes(start)
    ) {
      fields[`${key}End`] = "The end must be after the start.";
    }
    if (!fields[`${key}Start`] && !fields[`${key}End`]) {
      availability[key] = { open: start, close: end };
    }
  }

  const daysOff: BookingDayOff[] = [];
  if (!Array.isArray(input.daysOff)) {
    fields.daysOff = "The days off could not be read.";
  } else if (input.daysOff.length > BOOKING_DAYS_OFF_MAX) {
    fields.daysOff = `Keep the days off list under ${BOOKING_DAYS_OFF_MAX} entries.`;
  } else {
    const seen = new Set<string>();
    for (const entry of input.daysOff) {
      const date = String(entry?.date ?? "").trim();
      const note = String(entry?.note ?? "").trim();
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !isRealDate(date)) {
        fields.daysOff = "Choose a valid date for each day off.";
        break;
      }
      if (seen.has(date)) {
        fields.daysOff = "Each day off needs its own date.";
        break;
      }
      if (note.length > BOOKING_DAY_OFF_NOTE_MAX) {
        fields.daysOff = `Keep the note under ${BOOKING_DAY_OFF_NOTE_MAX} characters.`;
        break;
      }
      seen.add(date);
      daysOff.push({ date, note });
    }
  }

  if (Object.keys(fields).length > 0) {
    return { ok: false, error: "Check the highlighted fields and try again.", fields };
  }

  daysOff.sort((a, b) => a.date.localeCompare(b.date));
  return {
    ok: true,
    values: {
      slotMinutes: Number(input.slotMinutes),
      bufferMinutes: buffer,
      minNoticeMinutes: notice,
      availability,
      daysOff,
    },
  };
}

function isRealDate(value: string): boolean {
  const parsed = new Date(`${value}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
}
