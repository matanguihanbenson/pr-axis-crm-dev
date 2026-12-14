import type { SupabaseClient } from "@supabase/supabase-js";
import { dateInZone } from "@/lib/booking";
import { query, type Result } from "./result";

/**
 * The four questions the top of the dashboard answers. Each block carries a
 * count and at most three rows; a row is one record with a link and the next
 * step in a few words. Every number is a real count from this tenant's rows.
 */
export type NowItem = {
  id: string;
  href: string;
  title: string;
  detail: string;
  action: string;
};

export type NowBlock = {
  count: number;
  items: NowItem[];
};

export type NowSnapshot = {
  bookings: Result<NowBlock>;
  waiting: Result<NowBlock>;
  leads: Result<NowBlock>;
  quiet: Result<NowBlock>;
};

type AppointmentRow = {
  id: string;
  starts_at: string;
  meeting_method: { label?: unknown } | null;
  contacts: { name: string } | { name: string }[] | null;
};

/** A joined contact comes back as one row or as a one-row list. */
function joinedName(value: { name: string } | { name: string }[] | null): string {
  if (!value) return "";
  return Array.isArray(value) ? (value[0]?.name ?? "") : value.name;
}

const DAY_MS = 24 * 60 * 60 * 1000;

/** The tenant's own midnight, as an instant, so "today" means their today. */
function localDayStart(now: Date, timeZone: string): Date {
  const day = dateInZone(now, timeZone);
  const utcMidnight = new Date(`${day}T00:00:00Z`).getTime();
  const offsetAt = (instant: number) => {
    const name = new Intl.DateTimeFormat("en-US", {
      timeZone,
      timeZoneName: "longOffset",
    })
      .formatToParts(new Date(instant))
      .find((part) => part.type === "timeZoneName")?.value;
    const match = /GMT([+-])(\d{2}):(\d{2})/.exec(name ?? "");
    if (!match) return 0;
    const minutes = Number(match[2]) * 60 + Number(match[3]);
    return (match[1] === "-" ? -1 : 1) * minutes;
  };
  let start = utcMidnight - offsetAt(utcMidnight) * 60_000;
  const corrected = utcMidnight - offsetAt(start) * 60_000;
  if (corrected !== start) start = corrected;
  return new Date(start);
}

export function firstName(name: string | null | undefined): string {
  const first = (name ?? "").trim().split(/\s+/)[0];
  return first || "Customer";
}

/** How a person arrived, in words a business owner reads. */
export function arrivedWords(source: string | null | undefined): string {
  switch (source) {
    case "booking":
      return "From the booking page";
    case "form":
      return "From the contact form";
    case "webchat":
      return "From the web chat";
    case "missed_call":
      return "From a missed call";
    case "phone":
      return "By phone";
    case "text":
      return "By text";
    case "email":
      return "By email";
    case "social":
      return "From social media";
    case "import":
      return "Imported";
    default:
      return "Added by hand";
  }
}

/** "Waiting 2 days" for a reply, from the last thing the customer did. */
export function waitedWords(since: string | null | undefined, now: Date): string {
  if (!since) return "Waiting";
  const minutes = Math.max(0, Math.round((now.getTime() - new Date(since).getTime()) / 60_000));
  if (minutes < 60) {
    return minutes <= 1 ? "Waiting 1 minute" : `Waiting ${minutes} minutes`;
  }
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "Waiting 1 hour" : `Waiting ${hours} hours`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "Waiting 1 day" : `Waiting ${days} days`;
}

function meetingWords(value: { label?: unknown } | null): string {
  const label = value && typeof value.label === "string" ? value.label.trim() : "";
  return label || "Appointment";
}

/** A count and its first three rows from one read, so the two never disagree. */
function readBlock<T>(
  run: () => PromiseLike<{
    data: T[] | null;
    count: number | null;
    error: { message: string; details?: string; code?: string; hint?: string } | null;
  }>,
  map: (row: T) => NowItem,
): Promise<Result<NowBlock>> {
  return query(async () => {
    const { data, count, error } = await run();
    if (error) return { data: null, error };
    return {
      data: { count: count ?? (data ?? []).length, items: (data ?? []).slice(0, 3).map(map) },
      error: null,
    };
  });
}

export async function getNeedsNow(
  supabase: SupabaseClient,
  tenantId: string,
  enabledModuleIds: readonly string[],
  timeZone: string,
  now = new Date(),
): Promise<NowSnapshot> {
  const appointmentOn = enabledModuleIds.includes("appointment");
  const pipelineOn = enabledModuleIds.includes("core_crm");
  const dayStart = localDayStart(now, timeZone);
  const dayEnd = new Date(dayStart.getTime() + DAY_MS);
  const weekStart = new Date(dayStart.getTime() - 6 * DAY_MS);
  const quietBefore = new Date(now.getTime() - 7 * DAY_MS);

  const bookings = appointmentOn
    ? await readBlock<AppointmentRow>(
        () =>
          supabase
            .from("appointments")
            .select("id, starts_at, meeting_method, contacts(name)", { count: "exact" })
            .eq("tenant_id", tenantId)
            .neq("status", "cancelled")
            .eq("is_test", false)
            .gte("starts_at", dayStart.toISOString())
            .lt("starts_at", dayEnd.toISOString())
            .order("starts_at", { ascending: true })
            .limit(3),
        (row) => ({
          id: row.id,
          href: `/calendar?day=${dateInZone(new Date(row.starts_at), timeZone)}`,
          title: firstName(joinedName(row.contacts)),
          detail: `${new Intl.DateTimeFormat("en-US", {
            timeZone,
            hour: "numeric",
            minute: "2-digit",
          }).format(new Date(row.starts_at))} · ${meetingWords(row.meeting_method)}`,
          action: "Open",
        }),
      )
    : { ok: true as const, data: { count: 0, items: [] } };

  type WaitingRow = { id: string; name: string; last_activity_at: string | null };
  const waiting = await readBlock<WaitingRow>(
    () =>
      supabase
        .from("contacts")
        .select("id, name, last_activity_at, messages!inner(id)", { count: "exact" })
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .eq("replied", false)
        .order("last_activity_at", { ascending: true, nullsFirst: true })
        .limit(3),
    (row) => ({
      id: row.id,
      href: `/messages?q=${encodeURIComponent(row.name)}`,
      title: row.name,
      detail: waitedWords(row.last_activity_at, now),
      action: "Reply",
    }),
  );

  type LeadRow = { id: string; name: string; source: string };
  const leads = await readBlock<LeadRow>(
    () =>
      supabase
        .from("contacts")
        .select("id, name, source", { count: "exact" })
        .eq("tenant_id", tenantId)
        .is("deleted_at", null)
        .gte("created_at", weekStart.toISOString())
        .order("created_at", { ascending: false })
        .limit(3),
    (row) => ({
      id: row.id,
      href: `/leads/${row.id}`,
      title: row.name,
      detail: arrivedWords(row.source),
      action: "Open",
    }),
  );

  type QuietRow = { id: string; title: string; pipeline_id: string; updated_at: string };
  const quiet = !pipelineOn
    ? { ok: true as const, data: { count: 0, items: [] } }
    : await readBlock<QuietRow>(
        () =>
          supabase
            .from("opportunities")
            .select("id, title, pipeline_id, updated_at", { count: "exact" })
            .eq("tenant_id", tenantId)
            .is("closed_at", null)
            .lt("updated_at", quietBefore.toISOString())
            .order("updated_at", { ascending: true })
            .limit(3),
        (row) => ({
          id: row.id,
          href: `/pipeline?pipeline=${row.pipeline_id}&q=${encodeURIComponent(row.title)}`,
          title: row.title,
          detail: `Last activity ${new Intl.DateTimeFormat("en-US", {
            timeZone,
            day: "numeric",
            month: "short",
          }).format(new Date(row.updated_at))}`,
          action: "Open",
        }),
      );

  return { bookings, waiting, leads, quiet };
}
