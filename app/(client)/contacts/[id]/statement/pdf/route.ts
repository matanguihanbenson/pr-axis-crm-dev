import { z } from "zod";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { todayIn } from "@/lib/db/quotes";
import { buildContactStatementPdfForBusiness, PDF_ATTACHMENT_TYPE } from "@/lib/invoice-pdf";
import { getServerSupabase } from "@/lib/supabase/server";

export const runtime = "nodejs";

function notFound(): Response {
  return new Response("Not found", {
    status: 404,
    headers: {
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

/** The signed-in business downloads one contact statement PDF, scoped to its tenant. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await getClientSession();
  if (!session.ok || !isClientRole(session.data.role)) return notFound();

  const tenant = session.data.tenant;
  await requireFeatureEnabled(tenant.id, "core_crm", "contacts");
  await requireFeatureEnabled(tenant.id, "core_crm", "quotes");

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return notFound();

  const supabase = await getServerSupabase();
  if (!supabase) return notFound();

  const today = todayIn(tenant.timezone ?? "Asia/Manila");
  const result = await buildContactStatementPdfForBusiness(supabase, tenant, id, today);
  if (!result.ok || !result.data) return notFound();

  return new Response(new Uint8Array(result.data.bytes), {
    status: 200,
    headers: {
      "Content-Type": PDF_ATTACHMENT_TYPE,
      "Content-Length": String(result.data.bytes.byteLength),
      "Content-Disposition": `attachment; filename="${result.data.fileName}"`,
      "Cache-Control": "private, no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
