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
