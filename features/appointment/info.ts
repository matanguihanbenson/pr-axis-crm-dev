import type { ModuleInfo } from "@/lib/modules";

export const info = {
  id: "appointment",
  title: "Booking and reminders",
  body: "When someone books, they get a confirmation right away, a reminder 24 hours before, and another reminder 1 hour before. Bookings appear in Calendar, and the system keeps your Google Calendar in step.",
} satisfies ModuleInfo;
