import type { BookingSettings } from "@/lib/booking";
import { businessHoursFrom, DAYS } from "@/lib/onboarding-fields";

export type BookingSettingsFormInput = {
  slotMinutes: string;
  maxPerHour: string;
  maxPerDay: string;
  windowStart: string;
  windowEnd: string;
};

export type BookingSettingsParse =
  | { ok: true; values: BookingSettings }
  | { ok: false; error: string; fields: Record<string, string> };

const TIME_OF_DAY = /^([01]\d|2[0-3]):[0-5]\d$/;

function clockMinutes(value: string): number {
  const [hours = 0, minutes = 0] = value.split(":").map(Number);
  return hours * 60 + minutes;
}

function overlapsOpeningHours(storedHours: unknown, start: number, end: number): boolean {
  const hours = businessHoursFrom(storedHours);
  const openDays = DAYS.map(({ key }) => hours[key]).filter((day) => {
    if (day.closed) return false;
    if (!TIME_OF_DAY.test(day.open) || !TIME_OF_DAY.test(day.close)) return false;
    return clockMinutes(day.close) > clockMinutes(day.open);
  });
  // A tenant with no open day has nothing for the window to be clamped to, so
  // there is no opening time this window could contradict.
  if (openDays.length === 0) return true;
  return openDays.some(
    (day) => start < clockMinutes(day.close) && end > clockMinutes(day.open),
  );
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

  if (
    windowStart &&
    windowEnd &&
    !overlapsOpeningHours(storedHours, clockMinutes(windowStart), clockMinutes(windowEnd))
  ) {
    const message = "Choose a window that overlaps your opening hours.";
    return { ok: false, error: message, fields: { windowStart: message, windowEnd: message } };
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

export function bookingSettingsForAudit(settings: BookingSettings) {
  return {
    slotMinutes: settings.slotMinutes,
    maxPerHour: settings.maxPerHour,
    maxPerDay: settings.maxPerDay,
    windowStart: settings.windowStart,
    windowEnd: settings.windowEnd,
  };
}
