import { requireModuleEnabled } from "@/lib/auth/modules";
import { isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { getYearPageFacts } from "@/lib/db/year-page";
import { buildYearPagePdfForBusiness, PDF_ATTACHMENT_TYPE } from "@/lib/invoice-pdf";
import { parseYearPageYear, yearPageFilename } from "@/lib/year-page";
import { getServerSupabase } from "@/lib/supabase/server";
import { todayIn } from "@/lib/db/quotes";

export const runtime = "nodejs";

function failed(reason: string): Response {
  return new Response(JSON.stringify({ error: reason }), {
    status: 500,
    headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" },
  });
}

/** The signed-in business downloads one year page, scoped to its own year and data. */
export async function GET(request: Request): Promise<Response> {
  const session = await getClientSession();
  if (!session.ok || !isClientRole(session.data.role)) {
    return new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
  }

  const tenant = session.data.tenant;
  await requireModuleEnabled(tenant.id, "core_crm");

  const supabase = await getServerSupabase();
  if (!supabase) return failed("The page could not be made. The database is not reachable.");

  const today = todayIn(tenant.timezone ?? "Asia/Manila");
  const year = parseYearPageYear(new URL(request.url).searchParams.get("year"), today);
  const facts = await getYearPageFacts(supabase, tenant, year, today);
  if (!facts.ok) return failed(`The page could not be made. ${facts.error.message}`);

  try {
    const bytes = await buildYearPagePdfForBusiness(facts.data, tenant);
    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": PDF_ATTACHMENT_TYPE,
        "Content-Length": String(bytes.byteLength),
        "Content-Disposition": `attachment; filename="${yearPageFilename(facts.data.businessName, year.key)}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (cause) {
    return failed(
      `The page could not be made. ${cause instanceof Error ? cause.message : "Unknown cause."}`,
    );
  }
}
