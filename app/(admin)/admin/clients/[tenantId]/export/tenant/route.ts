import type { NextRequest } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { recordAuditOrThrow } from "@/lib/db/audit";
import { buildTenantExport, type ExportFormat } from "@/lib/db/tenant-export";
import { AppError, errorResponse, toAppError } from "@/lib/errors";
import { getServerSupabase } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ tenantId: string }> },
) {
  const session = await getAdminSession();
  if (!session.ok) {
    return new Response("You do not have access to this export.", { status: 403 });
  }

  const { tenantId } = await params;
  const requested = request.nextUrl.searchParams.get("format");
  const format: ExportFormat = requested === "backup" ? "backup" : "contacts";

  const built = await buildTenantExport(tenantId, format);
  if (!built.ok) {
    return new Response(`The export failed. ${built.error.message}`, { status: 500 });
  }

  const supabase = await getServerSupabase();
  if (!supabase) return errorResponse(new AppError("CRM_CONFIG_MISSING"));

  try {
    await recordAuditOrThrow(supabase, {
      tenantId,
      actorId: session.data.userId,
      actorRole: session.data.profile.role,
      action: "tenant.data_exported",
      targetType: "tenant",
      targetId: tenantId,
      detail: { format, filename: built.data.filename },
    });
  } catch (cause) {
    return errorResponse(toAppError(cause, "CRM_AUDIT_WRITE_FAILED"));
  }

  return new Response(built.data.body, {
    headers: {
      "content-type": built.data.contentType,
      "content-disposition": `attachment; filename="${built.data.filename}"`,
      "cache-control": "no-store",
    },
  });
}
