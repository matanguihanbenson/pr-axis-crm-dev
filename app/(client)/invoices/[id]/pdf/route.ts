import { z } from "zod";
import { isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { todayIn } from "@/lib/db/quotes";
import { buildInvoicePdfForBusiness, PDF_ATTACHMENT_TYPE } from "@/lib/invoice-pdf";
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

/**
 * The signed-in business downloads one invoice PDF. The invoice id is scoped
 * to the signed-in tenant, so an id from another business reads as 404.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const session = await getClientSession();
  if (!session.ok || !isClientRole(session.data.role)) return notFound();

  const { id } = await params;
  if (!z.uuid().safeParse(id).success) return notFound();

  const supabase = await getServerSupabase();
  if (!supabase) return notFound();

  const tenant = session.data.tenant;
  const today = todayIn(tenant.timezone ?? "Asia/Manila");
  const result = await buildInvoicePdfForBusiness(supabase, tenant, id, today);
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
