"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { can } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { recordActivity, userActor } from "@/lib/db/activity";
import { dateInZone } from "@/lib/booking";
import {
  readFoundCache,
  saveFoundLead,
  takenPlaceKeys,
  useFoundSearch,
  writeFoundCache,
} from "@/lib/db/found-leads";
import { planLimitRefusal, readPlanLimitState } from "@/lib/db/limits";
import { failAction } from "@/lib/errors/log";
import { checkLimit, effectiveLimit } from "@/lib/limits";
import {
  foundCacheKey,
  type FoundPlaceRow,
  type FoundSaveInput,
  type FoundSaveResult,
  type FoundSearchInput,
  type FoundSearchResult,
} from "@/lib/found-leads";
import { fetchFoundPlaces } from "@/lib/found-leads/overpass";
import { getServerSupabase } from "@/lib/supabase/server";

const searchInput = z.object({
  kind: z.string().trim().min(2).max(80).refine((value) => !/[\u0000-\u001f]/.test(value)),
  place: z.string().trim().min(2).max(80).refine((value) => !/[\u0000-\u001f]/.test(value)),
  rangeKm: z.coerce.number().int().min(1).max(25),
});

const saveInput = z.object({
  placeKey: z.string().trim().regex(/^(node|way|relation)\/[0-9]+$/),
  name: z.string().trim().min(1).max(120),
  phone: z.string().trim().min(4).max(40),
  address: z.string().trim().max(300).nullable(),
  score: z.number().int().min(0).max(100),
  reason: z.string().trim().min(1).max(300),
});

async function visibleRows(
  supabase: NonNullable<Awaited<ReturnType<typeof getServerSupabase>>>,
  tenantId: string,
  rows: FoundPlaceRow[],
): Promise<{ ok: true; data: FoundPlaceRow[] } | { ok: false; error: Error }> {
  if (rows.length === 0) return { ok: true, data: [] };
  const taken = await takenPlaceKeys(
    supabase,
    tenantId,
    rows.map((row) => row.placeKey),
  );
  if (!taken.ok) return { ok: false, error: new Error(taken.error.message) };
  const hidden = new Set(taken.data);
  return { ok: true, data: rows.filter((row) => !hidden.has(row.placeKey)) };
}

/**
 * One search press. A saved answer is read first and costs no search. A new
 * search takes one of today's plan allowance before the map is called, so a
 * refused search calls nothing.
 */
export async function searchFoundLeadsAction(
  input: FoundSearchInput,
): Promise<FoundSearchResult> {
  const session = await getClientSession();
  if (!session.ok) {
    return { status: "error", message: "Your session ended. Sign in and try again." };
  }
  if (!can(session.data.role, "contacts.write")) {
    return { status: "error", message: "You do not have permission to find leads." };
  }

  const parsed = searchInput.safeParse(input);
  if (!parsed.success) {
    return {
      status: "invalid",
      message: "Add a kind of business, a place, and a range from 1 to 25 km.",
    };
  }

  const supabase = await getServerSupabase();
  if (!supabase) {
    return { status: "error", message: "The app is not configured. Contact pr-axis." };
  }

  const tenantId = session.data.tenant.id;
  const timeZone = session.data.tenant.timezone ?? "Asia/Manila";
  const cacheKey = foundCacheKey(parsed.data);

  try {
    const day = dateInZone(new Date(), timeZone);
    const plan = await readPlanLimitState(supabase, tenantId, { day });
    if (!plan.ok) {
      await failAction(plan.error, { tenantId, module: "leads" });
      return { status: "error", message: "The plan limit could not be checked. Try again." };
    }
    const rowCap = effectiveLimit(plan.data, "find_search_rows");
    const rowRefusal = checkLimit(plan.data, "find_search_rows", { add: 0 }).refusal;
    if (rowCap === null || rowRefusal) {
      return {
        status: "error",
        message: rowRefusal ?? "The plan limit could not be checked. Try again.",
      };
    }
    const limitRows = (rows: FoundPlaceRow[]) =>
      typeof rowCap === "number" ? rows.slice(0, rowCap) : rows;

    const cached = await readFoundCache(supabase, tenantId, cacheKey);
    if (!cached.ok) {
      await failAction(cached.error, { tenantId, module: "leads" });
      return { status: "error", message: "The saved answer could not be read. Try again." };
    }
    if (cached.data) {
      const visible = await visibleRows(supabase, tenantId, limitRows(cached.data));
      if (!visible.ok) {
        return { status: "error", message: "The saved answer could not be read. Try again." };
      }
      return {
        status: "ok",
        rows: visible.data,
        cached: true,
        remaining: null,
        placeFound: true,
      };
    }

    const refused = await planLimitRefusal(supabase, tenantId, "find_searches_day", { day });
    if (refused) return { status: "over_cap", message: refused };

    const used = await useFoundSearch(supabase, tenantId, day);
    if (!used.ok) {
      await failAction(used.error, { tenantId, module: "leads" });
      return { status: "error", message: "The search count could not be read. Try again." };
    }
    if (!used.data.allowed) {
      const lateRefusal = await planLimitRefusal(supabase, tenantId, "find_searches_day", { day });
      return {
        status: "over_cap",
        message: lateRefusal ?? "The search count could not be read. Try again.",
      };
    }

    let fetched: Awaited<ReturnType<typeof fetchFoundPlaces>>;
    try {
      fetched = await fetchFoundPlaces(parsed.data);
    } catch (cause) {
      return {
        status: "error",
        message:
          cause instanceof Error
            ? cause.message
            : "The free map service did not answer. Try again in a minute.",
      };
    }

    const rows = limitRows(fetched.rows);
    const saved = await writeFoundCache(supabase, tenantId, cacheKey, rows);
    if (!saved.ok) {
      await failAction(saved.error, { tenantId, module: "leads" });
    }

    const visible = await visibleRows(supabase, tenantId, rows);
    if (!visible.ok) {
      return { status: "error", message: "The places could not be read. Try again." };
    }

    return {
      status: "ok",
      rows: visible.data,
      cached: false,
      remaining: used.data.remaining,
      placeFound: fetched.placeFound,
    };
  } catch (cause) {
    if (cause instanceof Error) {
      return { status: "error", message: cause.message };
    }
    return { status: "error", message: "The search did not finish. Try again." };
  }
}

/** Save one found row as a lead with source Found and claim its place. */
export async function saveFoundLeadAction(
  input: FoundSaveInput,
): Promise<FoundSaveResult> {
  const session = await getClientSession();
  if (!session.ok) {
    return { status: "error", message: "Your session ended. Sign in and try again." };
  }
  if (!can(session.data.role, "contacts.write")) {
    return { status: "error", message: "You do not have permission to save a lead." };
  }

  const parsed = saveInput.safeParse(input);
  if (!parsed.success) {
    return { status: "error", message: "That row could not be saved. Search again." };
  }

  const supabase = await getServerSupabase();
  if (!supabase) {
    return { status: "error", message: "The app is not configured. Contact pr-axis." };
  }

  const tenantId = session.data.tenant.id;
  const notes = [
    "Found on OpenStreetMap.",
    parsed.data.address ? `Address: ${parsed.data.address}.` : null,
    parsed.data.reason,
  ]
    .filter(Boolean)
    .join(" ");

  const result = await saveFoundLead(supabase, tenantId, {
    placeKey: parsed.data.placeKey,
    name: parsed.data.name,
    phone: parsed.data.phone,
    notes,
  });
  if (!result.ok) {
    await failAction(result.error, { tenantId, module: "leads" });
    return { status: "error", message: "The place was not saved. Try again." };
  }

  const row = result.data;
  if (row.status === "taken") {
    return {
      status: "taken",
      message: "Another business already took this place. It is hidden from your list.",
    };
  }
  if (row.status === "duplicate") {
    return {
      status: "duplicate",
      message: `${row.name ?? "This place"} is already on your list. Open the record to add a note.`,
    };
  }
  if (row.status !== "created" || !row.contact_id) {
    return { status: "error", message: "The place was not saved. Try again." };
  }

  await recordActivity({
    tenantId,
    actor: userActor(session.data),
    action: "lead.created",
    targetType: "lead",
    targetLabel: parsed.data.name,
    targetId: row.contact_id,
  });

  revalidatePath("/leads");
  revalidatePath("/pipeline");
  revalidatePath(`/leads/${row.contact_id}`);
  return {
    status: "created",
    message: `${parsed.data.name} is on your Leads page with source Found.`,
    contactId: row.contact_id,
  };
}
