import { can, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { dateInZone } from "@/lib/booking";
import { DATA_EXPORT_COPY, dataExportFilename } from "@/lib/data-export";
import { tenantDataExportChunks } from "@/lib/db/tenant-data-export";
import { AppError } from "@/lib/errors";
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

/**
 * The owner takes one JSON file of the whole business. The tenant comes from
 * the signed-in session, never from the request, and the file is streamed in
 * pages so a large business never loads at once.
 */
export async function GET(): Promise<Response> {
  const session = await getClientSession();
  if (!session.ok || !isClientRole(session.data.role)) {
    return refused(403, DATA_EXPORT_COPY.ownerOnly);
  }
  if (!can(session.data.role, "data.export")) {
    return refused(403, DATA_EXPORT_COPY.ownerOnly);
  }

  const { tenant } = session.data;
  const supabase = await getServerSupabase();
  if (!supabase) return refused(500, DATA_EXPORT_COPY.failed);

  const timeZone = tenant.timezone ?? "Asia/Manila";
  const filename = dataExportFilename(tenant.slug, dateInZone(new Date(), timeZone));
  const encoder = new TextEncoder();
  const rows = tenantDataExportChunks(supabase, tenant.id);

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
      "content-type": "application/json; charset=utf-8",
      "content-disposition": `attachment; filename="${filename}"`,
      "cache-control": "private, no-store",
      "x-content-type-options": "nosniff",
    },
  });
}
