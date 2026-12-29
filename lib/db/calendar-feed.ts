import "server-only";

import { randomBytes } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { calendarEntries, isCalendarSecret, type CalendarFeedEntry } from "@/lib/calendar-feed";
import { AppError } from "@/lib/errors";
import { query, type Result } from "./result";

type TenantRow = { id: string; business_name: string; calendar_secret: string | null };

function newSecret(): string {
  return randomBytes(32).toString("base64url");
}

export type CalendarFeedTenant = { id: string; name: string; secret: string };

/**
 * The business behind an address, or null when the secret is unknown. A
 * replaced secret finds no row, so the old address stops at once.
 */
export async function findCalendarFeedTenant(
  admin: SupabaseClient,
  secret: string,
): Promise<Result<CalendarFeedTenant | null>> {
  if (!isCalendarSecret(secret)) return { ok: true, data: null };
  // The address is the key: a calendar app has no session, so the lookup runs
  // on the service role and returns only the business the secret belongs to.
  const rows = await query<TenantRow[]>(() =>
    admin
      .from("tenants")
      .select("id, business_name, calendar_secret")
      .eq("calendar_secret", secret)
      .limit(1),
  );
  if (!rows.ok) return rows;
  const row = rows.data[0];
  if (!row?.calendar_secret) return { ok: true, data: null };
  return { ok: true, data: { id: row.id, name: row.business_name, secret: row.calendar_secret } };
}

/** The current address secret, made on the first read of the card. */
export async function ensureCalendarSecret(
  admin: SupabaseClient,
  tenantId: string,
): Promise<Result<string>> {
  const current = await query<TenantRow[]>(() =>
    admin.from("tenants").select("id, business_name, calendar_secret").eq("id", tenantId).limit(1),
  );
  if (!current.ok) return current;
  const secret = current.data[0]?.calendar_secret;
  if (secret) return { ok: true, data: secret };

  const created = await query<TenantRow[]>(() =>
    admin
      .from("tenants")
      .update({ calendar_secret: newSecret() })
      .eq("id", tenantId)
      .is("calendar_secret", null)
      .select("id, business_name, calendar_secret"),
  );
  if (!created.ok) return created;
  const made = created.data[0]?.calendar_secret;
  if (made) return { ok: true, data: made };

  // Another request made one first, so read the winner instead of replacing it.
  const again = await query<TenantRow[]>(() =>
    admin.from("tenants").select("id, business_name, calendar_secret").eq("id", tenantId).limit(1),
  );
  if (!again.ok) return again;
  const winner = again.data[0]?.calendar_secret;
  if (!winner) return { ok: false, error: new AppError("CRM_DATA_FAILED") };
  return { ok: true, data: winner };
}

/** Replaces the secret, so the address on every phone stops working. */
export async function rotateCalendarSecret(
  admin: SupabaseClient,
  tenantId: string,
): Promise<Result<string>> {
  const updated = await query<TenantRow[]>(() =>
    admin
      .from("tenants")
      .update({ calendar_secret: newSecret() })
      .eq("id", tenantId)
      .select("id, business_name, calendar_secret"),
  );
  if (!updated.ok) return updated;
  const secret = updated.data[0]?.calendar_secret;
  if (!secret) return { ok: false, error: new AppError("CRM_DATA_FAILED") };
  return { ok: true, data: secret };
}

type InvoiceRow = { id: string; number: string; state: string; due_date: string | null; contacts: { name: string | null } | { name: string | null }[] | null };
type BillRow = { id: string; spent_on: string; note: string | null; paid_to: string };
type TaskRow = { id: string; title: string; due_date: string };
type FollowUpRow = { id: string; next_action: string | null; action_due: string | null };

function contactName(joined: InvoiceRow["contacts"]): string | null {
  const row = Array.isArray(joined) ? joined[0] : joined;
  return row?.name ?? null;
}

/** The due days of one business, read with the service role behind a secret. */
export async function readCalendarFeedEntries(
  admin: SupabaseClient,
  tenantId: string,
): Promise<Result<CalendarFeedEntry[]>> {
  const [invoices, bills, tasks, followUps] = await Promise.all([
    query<InvoiceRow[]>(() =>
      admin
        .from("customer_invoices")
        .select("id, number, state, due_date, contacts(name)")
        .eq("tenant_id", tenantId)
        .eq("state", "sent"),
    ),
    query<BillRow[]>(() =>
      admin
        .from("expenses")
        .select("id, spent_on, note, paid_to")
        .eq("tenant_id", tenantId)
        .is("paid_on", null),
    ),
    query<TaskRow[]>(() =>
      admin.from("tasks").select("id, title, due_date").eq("tenant_id", tenantId).eq("status", "open"),
    ),
    query<FollowUpRow[]>(() =>
      admin
        .from("opportunities")
        .select("id, next_action, action_due")
        .eq("tenant_id", tenantId)
        .is("closed_at", null)
        .not("action_due", "is", null),
    ),
  ]);
  const failed = [invoices, bills, tasks, followUps].find((result) => !result.ok);
  if (failed && !failed.ok) return failed;

  return {
    ok: true,
    data: calendarEntries({
      invoices: (invoices.ok ? invoices.data : []).map((row) => ({
        id: row.id,
        number: row.number,
        state: row.state,
        dueDate: row.due_date,
        contactName: contactName(row.contacts),
      })),
      bills: (bills.ok ? bills.data : []).map((row) => ({
        id: row.id,
        day: row.spent_on,
        note: row.note,
        paidTo: row.paid_to,
      })),
      tasks: (tasks.ok ? tasks.data : []).map((row) => ({
        id: row.id,
        title: row.title,
        dueDate: row.due_date,
      })),
      followUps: (followUps.ok ? followUps.data : []).map((row) => ({
        id: row.id,
        title: row.next_action ?? "",
        actionDue: row.action_due,
      })),
    }),
  };
}
