export function formatDateTime(value: string | null | undefined, timeZone = "Asia/Manila"): string {
  if (!value) return "None yet";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(new Date(value));
}

export function formatDate(value: string | null | undefined, timeZone = "Asia/Manila"): string {
  if (!value) return "None yet";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone,
  }).format(new Date(value));
}

export function formatDayMonth(value: string | null | undefined, timeZone = "Asia/Manila"): string {
  if (!value) return "None yet";
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    timeZone,
  }).format(new Date(value));
}

/** "December 2026" for a `YYYY-MM` month param. */
export function formatMonth(month: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${month}-01T12:00:00Z`));
}

export function formatRelative(value: string | null | undefined): string {
  if (!value) return "No activity";
  const diff = Date.now() - new Date(value).getTime();
  const minutes = Math.round(diff / 60000);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hr ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? "" : "s"} ago`;
  return formatDate(value);
}

export function greeting(now = new Date(), timeZone = "Asia/Manila"): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-US", { hour: "numeric", hour12: false, timeZone }).format(now),
  );
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function titleCase(value: string): string {
  return value
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

/** A short, human label for a source value. */
export function sourceLabel(source: string): string {
  if (source === "missed_call") return "Missed call";
  if (source === "webchat") return "Web chat";
  if (source === "form") return "Website form";
  if (source === "booking_page") return "Booking page";
  return titleCase(source);
}
