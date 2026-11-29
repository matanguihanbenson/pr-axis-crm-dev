import type { NextRequest } from "next/server";
import { getAdminSession } from "@/lib/auth/session";
import { recordAuditOrThrow } from "@/lib/db/audit";
import { buildCustomerExport } from "@/lib/db/tenant-export";
import { errorResponse, toAppError } from "@/lib/errors";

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
  const contactId = request.nextUrl.searchParams.get("contactId") ?? "";

  const built = await buildCustomerExport(tenantId, contactId);
  if (!built.ok) {
    return new Response(`The export failed. ${built.error.message}`, { status: 500 });
  }

  try {
    await recordAuditOrThrow({
      tenantId,
      actorId: session.data.userId,
      actorRole: session.data.profile.role,
      action: "tenant.customer_data_exported",
      targetType: "contact",
      targetId: contactId,
      detail: { filename: built.data.filename },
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
