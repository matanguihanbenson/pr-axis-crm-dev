import type { MeetingMethod } from "@/lib/booking";

type BookingIcsInput = {
  appointmentId: string;
  startsAt: string;
  minutes: number;
  businessName: string;
  method: MeetingMethod;
};

function escapeText(value: string): string {
  return value
    .replace(/\\/g, "\\\\")
    .replace(/\r?\n/g, "\\n")
    .replace(/,/g, "\\,")
    .replace(/;/g, "\\;");
}

/** RFC 5545 wants a UTC stamp with no punctuation and no milliseconds. */
function stamp(value: string | Date): string {
  return new Date(value).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
}

/**
 * One VEVENT for a confirmed booking. The caller only builds one when a start
 * time exists; a date-only booking has none to put in a calendar.
 */
export function bookingIcs(input: BookingIcsInput): string {
  const start = stamp(input.startsAt);
  const end = stamp(new Date(new Date(input.startsAt).getTime() + input.minutes * 60_000));

  const location =
    (input.method.id === "in_person" || input.method.id === "custom") && input.method.details
      ? input.method.details
      : null;

  const details = `${input.method.label}${input.method.details ? `: ${input.method.details}` : ""}`;

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//pr-axis//Booking//EN",
    "CALSCALE:GREGORIAN",
    "BEGIN:VEVENT",
    `UID:${input.appointmentId}@pr-axis`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${start}`,
    `DTEND:${end}`,
    `SUMMARY:${escapeText(`Booking with ${input.businessName}`)}`,
  ];

  lines.push(`DESCRIPTION:${escapeText(details)}`);
  if (location) lines.push(`LOCATION:${escapeText(location)}`);

  lines.push("END:VEVENT", "END:VCALENDAR");
  return `${lines.join("\r\n")}\r\n`;
}
