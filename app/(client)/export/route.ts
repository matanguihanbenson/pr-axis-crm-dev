import type { NextRequest } from "next/server";
import { z } from "zod";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { LIST_EXPORT_KINDS, readListExport, type ListExportKind, type ListExportQuery } from "@/lib/db/list-export";
import type { ModuleId } from "@/lib/modules";
import { getServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const FEATURE_BY_KIND: Record<ListExportKind, { moduleId: ModuleId; featureId: string }> = {
  companies: { moduleId: "core_crm", featureId: "contacts" },
  contacts: { moduleId: "core_crm", featureId: "contacts" },
  deals: { moduleId: "core_crm", featureId: "pipeline" },
  invoices: { moduleId: "core_crm", featureId: "quotes" },
  payments: { moduleId: "core_crm", featureId: "quotes" },
  refunds: { moduleId: "core_crm", featureId: "quotes" },
  projects: { moduleId: "core_crm", featureId: "projects" },
  visits: { moduleId: "appointment", featureId: "calendar" },
  quotes: { moduleId: "core_crm", featureId: "quotes" },
  services: { moduleId: "core_crm", featureId: "services" },
  expenses: { moduleId: "expenses", featureId: "expenses" },
};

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

/** The signed-in business downloads the list it can already see as a CSV. */
export async function GET(request: NextRequest): Promise<Response> {
  const session = await getClientSession();
  if (!session.ok || !isClientRole(session.data.role)) {
    return refused(403, "You do not have access to this export.");
  }

  const params = request.nextUrl.searchParams;
  const kind = z.enum(LIST_EXPORT_KINDS).safeParse(params.get("kind"));
  if (!kind.success) return refused(400, "Choose a list to download.");

  const { tenant } = session.data;
  const feature = FEATURE_BY_KIND[kind.data];
  await requireFeatureEnabled(tenant.id, feature.moduleId, feature.featureId);

  const supabase = await getServerSupabase();
  if (!supabase) return refused(500, "The CSV could not be prepared. Try again.");

  const value = (name: string) => params.get(name) ?? undefined;
  const query: ListExportQuery = {
    kind: kind.data,
    q: value("q"),
    company: value("company"),
    contact: value("contact"),
    tag: value("tag"),
    deleted: value("deleted"),
    archived: value("archived"),
    sort: value("sort"),
    dir: value("dir"),
    source: value("source"),
    stage: value("stage"),
    activity: value("activity"),
    pipeline: value("pipeline"),
    state: value("state"),
    range: value("range"),
    filter: value("filter"),
    outcome: value("outcome"),
    status: value("status"),
    view: value("view"),
    staff: value("staff"),
    service: value("service"),
    from: value("from"),
    to: value("to"),
    method: value("method"),
    invoice: value("invoice"),
  };

  const result = await readListExport(supabase, tenant, query);
  if (!result.ok) return refused(500, "The CSV could not be prepared. Try again.");

  return new Response(result.data.csv, {
    status: 200,
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${result.data.filename}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
