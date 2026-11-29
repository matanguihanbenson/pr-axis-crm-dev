import type { NextRequest } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { STATUS_LABEL } from "@/lib/clients/status";
import { recordAuditOrThrow } from "@/lib/db/audit";
import { listTenants, type ClientSortKey } from "@/lib/db/clients";
import { PLAN_LABEL } from "@/lib/plans";
import { AppError, errorResponse, toAppError } from "@/lib/errors";
import { getServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

const HEALTH_LABEL = { healthy: "Healthy", degraded: "Degraded", down: "Down" } as const;

const PROVIDER_LABEL = { plivo: "Plivo", twilio: "Twilio" } as const;

function cell(value: string | number | null): string {
  const text = value === null ? "" : String(value);
  return `"${text.replace(/"/g, '""')}"`;
}

export async function GET(request: NextRequest) {
  const session = await getAdminSession();
  if (!session.ok) {
    return new Response("You do not have access to this export.", { status: 403 });
  }

  const supabase = await getServerSupabase();
  if (!supabase) return errorResponse(new AppError("CRM_CONFIG_MISSING"));

  const params = request.nextUrl.searchParams;
  const sortKey = (params.get("sort") ?? "health") as ClientSortKey;

  const result = await listTenants(supabase, {
    search: params.get("q") ?? undefined,
    tab: params.get("tab") === "offboarded" ? "offboarded" : "clients",
    status: params.get("status") ?? undefined,
    plan: params.get("plan") ?? undefined,
    provider: params.get("provider") ?? undefined,
    health: params.get("health") ?? undefined,
    a2pStatus: params.get("a2p") ?? undefined,
    module: params.get("module") ?? undefined,
    attention: params.get("attention") === "1",
    sort: { key: sortKey, direction: params.get("dir") === "desc" ? "desc" : "asc" },
    page: 1,
    pageSize: 100000,
  });

  if (!result.ok) {
    return new Response(`The export failed. ${result.error.message}`, { status: 500 });
  }

  const header = [
    "Business",
    "Contact name",
    "Contact email",
    "Contact phone",
    "Plan",
    "Status",
    "Provider",
    "Modules enabled",
    "Last heartbeat",
    "Health",
  ];

  const lines = [header.map(cell).join(",")];
  for (const row of result.data.rows) {
    lines.push(
      [
        cell(row.business_name),
        cell(row.contact_name),
        cell(row.contact_email),
        cell(row.contact_phone),
        cell(PLAN_LABEL[row.plan] ?? row.plan),
        cell(STATUS_LABEL[row.status]),
        cell(PROVIDER_LABEL[row.provider] ?? row.provider),
        cell(row.moduleIds.length),
        cell(row.lastHeartbeat),
        cell(HEALTH_LABEL[row.health]),
      ].join(","),
    );
  }

  try {
    await recordAuditOrThrow(supabase, {
      actorId: session.data.userId,
      actorRole: session.data.profile.role,
      action: "admin.exported_clients",
      targetType: "tenant_list",
      detail: { count: result.data.rows.length },
    });
  } catch (cause) {
    return errorResponse(toAppError(cause, "CRM_AUDIT_WRITE_FAILED"));
  }

  const filename = `pr-axis-clients-${new Date().toISOString().slice(0, 10)}.csv`;

  return new Response(lines.join("\r\n"), {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "no-store",
    },
  });
}
