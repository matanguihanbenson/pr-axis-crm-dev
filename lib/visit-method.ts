export const WORK_METHOD_CHOICES = [
  { id: "in_person", label: "In person" },
  { id: "video_call", label: "Video call" },
  { id: "phone", label: "Phone" },
] as const;

export type WorkMethodId = (typeof WORK_METHOD_CHOICES)[number]["id"];

export const DEFAULT_WORK_METHOD: WorkMethodId = "in_person";

/** The person's phone number for a phone call, or an empty string when none is stored. */
export function contactPhoneNumber(
  contacts: Array<{ id: string; phone?: string | null }>,
  contactId: string,
): string {
  return contacts.find((contact) => contact.id === contactId)?.phone ?? "";
}

export const MEETING_LINK_ERROR = "Enter a full web address that starts with http:// or https://.";

export function workMethodFrom(value: unknown): WorkMethodId {
  return value === "video_call" || value === "phone" ? value : "in_person";
}

/** A plain web address with http or https and a host name. */
export function isWebAddress(value: string): boolean {
  const trimmed = value.trim();
  if (!/^https?:\/\/[^\s]+$/i.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return (parsed.protocol === "http:" || parsed.protocol === "https:") && parsed.hostname.includes(".");
  } catch {
    return false;
  }
}

export type WorkMethodPayload = {
  id: WorkMethodId;
  label: "In person" | "Video call" | "Phone call";
  details: string;
};

export function workMethodPayload({
  how,
  place,
  meetingLink,
  phoneNumber,
}: {
  how: unknown;
  place?: unknown;
  meetingLink?: unknown;
  phoneNumber?: unknown;
}): WorkMethodPayload {
  const method = workMethodFrom(how);
  if (method === "video_call") {
    return { id: method, label: "Video call", details: typeof meetingLink === "string" ? meetingLink.trim() : "" };
  }
  if (method === "phone") {
    return { id: method, label: "Phone call", details: typeof phoneNumber === "string" ? phoneNumber.trim() : "" };
  }
  return { id: method, label: "In person", details: typeof place === "string" ? place.trim() : "" };
}

export type WorkMethodDisplay = {
  id: string;
  label: string;
  link: string | null;
  place: string | null;
};

/** Reads a stored meeting_method for the calendar rows and the day panel. */
export function workMethodDisplay(value: unknown): WorkMethodDisplay {
  if (!value || typeof value !== "object") {
    return { id: "in_person", label: "In person", link: null, place: null };
  }
  const record = value as Record<string, unknown>;
  const id = typeof record.id === "string" ? record.id : "in_person";
  const label = typeof record.label === "string" && record.label.trim() ? record.label.trim() : "In person";
  const details = typeof record.details === "string" ? record.details.trim() : "";
  if (id === "phone") {
    return { id, label: "Phone call", link: null, place: null };
  }
  if (id === "video_call" || id === "google_meet" || id === "zoom") {
    return { id, label, link: isWebAddress(details) ? details : null, place: null };
  }
  return { id, label, link: null, place: details || null };
}

/** The form values an existing appointment opens with. */
export function workMethodFormValues(value: unknown): {
  how: WorkMethodId;
  place: string;
  meetingLink: string;
  phoneNumber: string;
} {
  const display = workMethodDisplay(value);
  if (display.id === "video_call") {
    const details = value && typeof value === "object" ? ((value as Record<string, unknown>).details as string | undefined) : undefined;
    return { how: "video_call", place: "", meetingLink: details ?? "", phoneNumber: "" };
  }
  if (display.id === "phone") {
    const details = value && typeof value === "object" ? ((value as Record<string, unknown>).details as string | undefined) : undefined;
    return { how: "phone", place: "", meetingLink: "", phoneNumber: details ?? "" };
  }
  return { how: "in_person", place: display.place ?? "", meetingLink: "", phoneNumber: "" };
}
