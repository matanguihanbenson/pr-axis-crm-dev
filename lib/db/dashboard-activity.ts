import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { dateInZone } from "@/lib/booking";
import type { TimelineEntry } from "@/lib/timeline";
import { visitCalendarHref } from "@/lib/visits-words";
import { visitStatusWords } from "./contact-visits";
import { getCustomerInvoice } from "./customer-invoices";
import { query, type Result } from "./result";
import { invoiceEntry, visitTone } from "./timeline-shared";

/**
 * The newest few things that happened across this business's contacts and
 * deals. Rows use the same TimelineEntry shape and builders as the contact and
 * deal timelines, so every entry opens the record it describes.
 */
export type RecentActivityFeatures = {
  hasPipeline?: boolean;
  hasCalendar?: boolean;
  hasQuotes?: boolean;
};

type Joined<T> = T | T[] | null;

function one<T>(value: Joined<T>): T | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

function oneLine(value: string, limit = 90): string {
  const flat = value.replace(/\s+/g, " ").trim();
  return flat.length <= limit ? flat : `${flat.slice(0, limit - 1).trimEnd()}…`;
}

type ContactRow = {
  id: string;
  name: string;
  notes: string | null;
  created_at: string;
  updated_at: string;
};

type DealRow = {
  id: string;
  title: string;
  created_at: string;
  updated_at: string;
  pipeline: Joined<{ name: string }>;
  stage: Joined<{ name: string }>;
};

type StageEventRow = {
  id: string;
  opportunity_id: string;
  from_stage_id: string | null;
  to_stage_id: string | null;
  moved_at: string;
  opportunity: Joined<{ title: string }>;
};

type VisitRow = {
  id: string;
  title: string;
  starts_at: string;
  status: string;
  staff_name: string | null;
  contacts: Joined<{ name: string }>;
  service: Joined<{ name: string }>;
};

export async function getRecentActivity(
  supabase: SupabaseClient,
  tenantId: string,
  enabledModuleIds: readonly string[],
  features: RecentActivityFeatures,
  timeZone: string,
  now = new Date(),
  limit = 5,
): Promise<Result<TimelineEntry[]>> {
  const take = Math.max(1, Math.trunc(limit));
  const today = dateInZone(now, timeZone);
  const bookingDetailsAvailable = enabledModuleIds.includes("booking_page");

  const [contactsResult, dealsResult, eventsResult, visitsResult, invoicesResult] =
    await Promise.all([
      query<ContactRow[]>(() =>
        supabase
          .from("contacts")
          .select("id, name, notes, created_at, updated_at")
          .eq("tenant_id", tenantId)
          .is("deleted_at", null)
          .order("updated_at", { ascending: false })
          .order("id", { ascending: false })
          .limit(8),
      ),
      features.hasPipeline
        ? query<DealRow[]>(() =>
            supabase
              .from("opportunities")
              .select(
                "id, title, created_at, updated_at, pipeline:pipelines(name), stage:pipeline_stages(name)",
              )
              .eq("tenant_id", tenantId)
              .is("deleted_at", null)
              .is("archived_at", null)
              .order("created_at", { ascending: false })
              .order("id", { ascending: false })
              .limit(8),
          )
        : Promise.resolve({ ok: true as const, data: [] as DealRow[] }),
      features.hasPipeline
        ? query<StageEventRow[]>(() =>
            supabase
              .from("opportunity_stage_events")
              .select(
                "id, opportunity_id, from_stage_id, to_stage_id, moved_at, opportunity:opportunities(title)",
              )
              .eq("tenant_id", tenantId)
              .order("moved_at", { ascending: false })
              .order("id", { ascending: false })
              .limit(10),
          )
        : Promise.resolve({ ok: true as const, data: [] as StageEventRow[] }),
      features.hasCalendar
        ? query<VisitRow[]>(() =>
            supabase
              .from("appointments")
              .select(
                "id, title, starts_at, status, staff_name, contacts(name), service:services(name)",
              )
              .eq("tenant_id", tenantId)
              .is("deleted_at", null)
              .eq("is_test", false)
              .order("starts_at", { ascending: false })
              .order("id", { ascending: false })
              .limit(8),
          )
        : Promise.resolve({ ok: true as const, data: [] as VisitRow[] }),
      features.hasQuotes
        ? query<Array<{ id: string }>>(() =>
            supabase
              .from("customer_invoices")
              .select("id")
              .eq("tenant_id", tenantId)
              .order("updated_at", { ascending: false })
              .order("id", { ascending: false })
              .limit(8),
          )
        : Promise.resolve({ ok: true as const, data: [] as Array<{ id: string }> }),
    ]);

  if (!contactsResult.ok) return contactsResult;
  if (!dealsResult.ok) return dealsResult;
  if (!eventsResult.ok) return eventsResult;
  if (!visitsResult.ok) return visitsResult;
  if (!invoicesResult.ok) return invoicesResult;

  const entries: TimelineEntry[] = [];

  for (const row of contactsResult.data) {
    entries.push({
      key: `contact-${row.id}`,
      kind: "note",
      at: row.created_at,
      title: `New contact: ${row.name}`,
      detail: null,
      state: null,
      tone: "neutral",
      href: `/contacts/${row.id}`,
      secondaryHref: null,
      failed: false,
    });
    const note = row.notes?.trim();
    if (note) {
      entries.push({
        key: `note-${row.id}`,
        kind: "note",
        at: row.updated_at,
        title: `Note: ${oneLine(note)}`,
        detail: row.name,
        state: null,
        tone: "neutral",
        href: `/contacts/${row.id}`,
        secondaryHref: null,
        failed: false,
      });
    }
  }

  for (const row of dealsResult.data) {
    const pipeline = one(row.pipeline)?.name ?? null;
    const stage = one(row.stage)?.name ?? null;
    entries.push({
      key: `deal-${row.id}`,
      kind: "deal",
      at: row.created_at,
      title: `Deal opened: ${row.title}`,
      detail: [pipeline, stage].filter(Boolean).join(" · ") || null,
      state: null,
      tone: "neutral",
      href: `/pipeline/${row.id}`,
      secondaryHref: null,
      failed: false,
    });
  }

  if (eventsResult.data.length > 0) {
    const stageIds = new Set<string>();
    for (const event of eventsResult.data) {
      if (event.from_stage_id) stageIds.add(event.from_stage_id);
      if (event.to_stage_id) stageIds.add(event.to_stage_id);
    }
    const stageNames = new Map<string, string>();
    if (stageIds.size > 0) {
      const names = await query<Array<{ id: string; name: string }>>(() =>
        supabase
          .from("pipeline_stages")
          .select("id, name")
          .eq("tenant_id", tenantId)
          .in("id", [...stageIds]),
      );
      if (!names.ok) return names;
      for (const stage of names.data) stageNames.set(stage.id, stage.name);
    }
    for (const event of eventsResult.data) {
      const title = one(event.opportunity)?.title;
      if (!title) continue;
      const toName = event.to_stage_id
        ? (stageNames.get(event.to_stage_id) ?? "another stage")
        : "another stage";
      const fromName = event.from_stage_id ? stageNames.get(event.from_stage_id) : null;
      entries.push({
        key: `stage-${event.id}`,
        kind: "pipeline",
        at: event.moved_at,
        title: `Deal moved to ${toName}: ${title}`,
        detail: fromName ? `From ${fromName}` : null,
        state: null,
        tone: "neutral",
        href: `/pipeline/${event.opportunity_id}`,
        secondaryHref: null,
        failed: false,
      });
    }
  }

  for (const row of visitsResult.data) {
    const service = one(row.service)?.name ?? row.title ?? "Visit";
    const contact = one(row.contacts)?.name ?? null;
    const href = bookingDetailsAvailable
      ? `/booking/details/${row.id}`
      : visitCalendarHref(row.starts_at, row.id, timeZone);
    entries.push({
      key: `visit-${row.id}`,
      kind: "visit",
      at: row.starts_at,
      title: `Visit: ${service}`,
      detail: contact ?? (row.staff_name ? `Handled by ${row.staff_name}` : null),
      state: visitStatusWords(row.status as Parameters<typeof visitStatusWords>[0]),
      tone: visitTone(row.status),
      href,
      secondaryHref: null,
      failed: row.status === "cancelled" || row.status === "no_show",
    });
  }

  if (invoicesResult.data.length > 0) {
    const details = await Promise.all(
      invoicesResult.data.map((row) => getCustomerInvoice(supabase, tenantId, row.id, today)),
    );
    for (const detail of details) {
      if (!detail.ok) return detail;
      if (detail.data) entries.push(invoiceEntry(detail.data, null));
    }
  }

  entries.sort(
    (left, right) => right.at.localeCompare(left.at) || right.key.localeCompare(left.key),
  );
  return { ok: true, data: entries.slice(0, take) };
}
