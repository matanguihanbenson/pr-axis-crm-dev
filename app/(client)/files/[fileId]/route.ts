import { z } from "zod";
import { requireFeatureEnabled } from "@/lib/auth/modules";
import { isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { createRecordFileLink } from "@/lib/db/record-files";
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
 * Private record file link, shared by people and companies. The address is not
 * a key: the signed-in business must own the file and its record, then the
 * route redirects to one five-minute signed R2 link.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ fileId: string }> },
): Promise<Response> {
  const session = await getClientSession();
  if (!session.ok || !isClientRole(session.data.role)) return notFound();

  try {
    await requireFeatureEnabled(session.data.tenant.id, "core_crm", "contacts");
  } catch {
    return notFound();
  }

  const { fileId } = await params;
  if (!z.uuid().safeParse(fileId).success) return notFound();

  const supabase = await getServerSupabase();
  if (!supabase) return notFound();

  const result = await createRecordFileLink(supabase, session.data.tenant.id, fileId);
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
