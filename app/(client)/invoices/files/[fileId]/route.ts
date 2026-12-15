import { z } from "zod";
import { isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { createCustomerInvoiceFileLink } from "@/lib/db/customer-invoice-files";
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
 * Private invoice file link. The address is not a key: the signed-in business
 * must own the invoice and file, then the route redirects to one five-minute
 * signed R2 link. Another business, an outsider or an old-storage row gets 404.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ fileId: string }> },
): Promise<Response> {
  const session = await getClientSession();
  if (!session.ok || !isClientRole(session.data.role)) return notFound();

  const { fileId } = await params;
  if (!z.uuid().safeParse(fileId).success) return notFound();

  const supabase = await getServerSupabase();
  if (!supabase) return notFound();

  const result = await createCustomerInvoiceFileLink(
    supabase,
    session.data.tenant.id,
    fileId,
  );
  if (!result.ok || !result.data) return notFound();

  return new Response(null, {
    status: 302,
    headers: {
      Location: result.data.url,
      "Cache-Control": "private, no-store",
      "Referrer-Policy": "no-referrer",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
