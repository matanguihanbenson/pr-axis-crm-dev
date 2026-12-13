import "server-only";

import type { SupabaseClient } from "@supabase/supabase-js";
import { AUTO_ACTIVATED_ACTION, REVIEWED_ACTION } from "./client-review";
import { readOrNull } from "./result";

export type AdminNavBadges = {
  clients: number;
  system: number;
};

export const EMPTY_ADMIN_NAV_BADGES: AdminNavBadges = { clients: 0, system: 0 };

const TICKET_STATUSES_AWAITING_REPLY = ["Open", "In progress"];

type OpenTicket = {
  tenant_id: string;
  /** The single newest visible message, because the embed is limited to one. */
  support_ticket_messages: Array<{ author_role: string }>;
};

/**
 * A review row exists only for an auto-activated client, at most one per
 * client, so the active markers subtract exactly. A paused or offboarded
 * client no longer waits on anyone.
 */
async function countUnreviewedAutoActivated(supabase: SupabaseClient): Promise<number> {
  const [activated, reviewed] = await Promise.all([
    countActiveMarkers(supabase, AUTO_ACTIVATED_ACTION),
    countActiveMarkers(supabase, REVIEWED_ACTION),
  ]);
  return Math.max(0, activated - reviewed);
}

/**
 * Praxis admin staff screen: the badge counts every business waiting on the
 * platform team. RLS admits only a praxis_admin to audit_log, so a client
 * request reads nothing.
 */
async function countActiveMarkers(supabase: SupabaseClient, action: string): Promise<number> {
  const markers = await readOrNull<Array<{ tenant_id: string }>>(
    "admin nav badge read failed",
    () =>
      supabase
        .from("audit_log")
        .select("tenant_id, tenants!inner(status, deleted_at)", { count: "exact", head: true })
        .eq("action", action)
        .eq("tenants.status", "active")
        .is("tenants.deleted_at", null),
  );
  return markers?.count ?? 0;
}

/**
 * Tenants waiting on an admin: submitted for review, auto-activated without a
 * recorded review, plus open tickets whose last visible message is the
 * client's. A tenant in two of these states counts twice, which is the decided
 * behaviour for the sum.
 */
async function countClientsNeedingAdmin(supabase: SupabaseClient): Promise<number> {
  const [ready, unreviewed, openTicketRows] = await Promise.all([
    readOrNull<Array<{ id: string }>>("admin nav badge count failed", () =>
      supabase
        .from("tenants")
        .select("id", { count: "exact", head: true })
        .eq("status", "ready_for_review")
        .is("deleted_at", null),
    ),
    countUnreviewedAutoActivated(supabase),
    // Only the last visible message decides the direction, so the embed is
    // ordered newest first and cut to one row per ticket. Reading the thread
    // would make this load grow with the history of every open ticket.
    readOrNull<OpenTicket[]>("admin nav badge read failed", () =>
      supabase
        .from("support_tickets")
        .select("tenant_id, support_ticket_messages(author_role)")
        .in("status", TICKET_STATUSES_AWAITING_REPLY)
        .eq("support_ticket_messages.is_internal", false)
        .order("created_at", {
          referencedTable: "support_ticket_messages",
          ascending: false,
        })
        .limit(1, { referencedTable: "support_ticket_messages" }),
    ),
  ]);

  const awaitingReview = ready?.count ?? 0;

  const tenantIds = new Set(
    (openTicketRows?.data ?? [])
      .filter((ticket) => ticket.support_ticket_messages[0]?.author_role === "client")
      .map((ticket) => ticket.tenant_id),
  );

  return awaitingReview + unreviewed + tenantIds.size;
}

/**
 * One count per admin link that has a badge. These clear on resolution, never
 * on view, so there is no seen marker on this face.
 */
/**
 * Praxis admin staff screen: open system issues across every business. RLS
 * admits only a praxis_admin to health_events, so a client request reads none.
 */
export async function getAdminNavBadges(supabase: SupabaseClient): Promise<AdminNavBadges> {
  const [clients, openEvents] = await Promise.all([
    countClientsNeedingAdmin(supabase),
    readOrNull<Array<{ id: string }>>("admin nav badge count failed", () =>
      supabase
        .from("health_events")
        .select("id", { count: "exact", head: true })
        .is("resolved_at", null),
    ),
  ]);
  return { clients, system: openEvents?.count ?? 0 };
}
