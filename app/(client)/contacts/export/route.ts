import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { dateInZone } from "@/lib/booking";
import { CONTACT_STRIP_FILTERS } from "@/lib/contacts-list";
import { countContacts } from "@/lib/db/contacts";
import { getContactsStripSummary } from "@/lib/db/contacts-summary";
import {
  CONTACT_EXPORT_PAGE,
  contactCsvChunks,
  contactExportFilename,
} from "@/lib/db/contacts-export";
import { readPlanLimitState } from "@/lib/db/limits";
import { AppError } from "@/lib/errors";
import { effectiveLimit } from "@/lib/limits";
import { getServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function refused(status: number, message: string): Response {
  return new Response(message, {
    status,
    headers: {
      "content-type": "text/plain; charset=utf-8",
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}

const FILTERS = z.object({
  q: z.string().trim().max(80).optional().catch(undefined),
  company: z.uuid().optional().catch(undefined),
  tag: z.string().trim().max(60).optional().catch(undefined),
  filter: z.enum(CONTACT_STRIP_FILTERS).optional().catch(undefined),
});

/** The owner takes the contacts list out as a CSV, with the filters on screen. */
export async function GET(request: NextRequest): Promise<Response> {
  const session = await getClientSession();
  if (!session.ok || !isClientRole(session.data.role)) {
    return refused(403, "You do not have access to this export.");
  }
  if (!can(session.data.role, "data.export")) {
    return refused(403, "Only the owner can export contacts.");
  }

  const { tenant } = session.data;
  await requireFeatureEnabled(tenant.id, "core_crm", "contacts");

  const params = request.nextUrl.searchParams;
  const parsed = FILTERS.safeParse({
    q: params.get("q") ?? undefined,
    company: params.get("company") ?? undefined,
    tag: params.get("tag") ?? undefined,
    filter: params.get("filter") ?? undefined,
  });
  if (!parsed.success) return refused(400, "The file could not be made. Try again.");
  const timeZone = tenant.timezone ?? "Asia/Manila";
  const today = dateInZone(new Date(), timeZone);
  const filter = parsed.data.filter ?? null;

  const supabase = await getServerSupabase();
  if (!supabase) return refused(500, "The file could not be made. Try again.");

  let owedContactIds: readonly string[] | undefined;
  if (filter === "owed") {
    const summary = await getContactsStripSummary(supabase, tenant.id, { today, timeZone });
    if (!summary.ok) return refused(500, "The file could not be made. Try again.");
    owedContactIds = summary.data.owedContactIds;
  }
  const filters = {
    search: parsed.data.q,
    companyId: parsed.data.company,
    tag: parsed.data.tag,
    filter,
    today,
    timeZone,
    owedContactIds,
  };

  const total = await countContacts(supabase, tenant.id, { ...filters, lifecycle: "won" });
  if (!total.ok) return refused(500, "The file could not be made. Try again.");

  const state = await readPlanLimitState(supabase, tenant.id);
  if (state.ok) {
    const limit = effectiveLimit(state.data, "contacts");
    if (typeof limit === "number" && total.data > limit) {
      return refused(
        422,
        `This list has ${total.data.toLocaleString("en-US")} contacts, more than the ${limit.toLocaleString("en-US")} your plan allows. Contact pr-axis to raise it.`,
      );
    }
  }

  const filename = contactExportFilename(tenant.slug, dateInZone(new Date(), timeZone));
  const encoder = new TextEncoder();
  const rows = contactCsvChunks(supabase, tenant, filters);

  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      try {
        for await (const chunk of rows) controller.enqueue(encoder.encode(chunk));
        controller.close();
      } catch (cause) {
        controller.error(
          cause instanceof AppError ? cause : new AppError("CRM_DATA_FAILED"),
        );
      }
    },
    cancel() {
      void rows.return(undefined);
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
