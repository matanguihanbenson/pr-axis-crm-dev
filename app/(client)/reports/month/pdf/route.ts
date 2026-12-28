import { z } from "zod";
import { requireModuleEnabled } from "@/lib/auth/modules";
import { isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { getMonthPageFacts } from "@/lib/db/month-page";
import { buildMonthPagePdfForBusiness, PDF_ATTACHMENT_TYPE } from "@/lib/invoice-pdf";
import { monthPageFilename, parseMonthPageMonth } from "@/lib/month-page";
import { getServerSupabase } from "@/lib/supabase/server";
import { todayIn } from "@/lib/db/quotes";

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

/** The signed-in business downloads one month page, scoped to its own month and data. */
export async function GET(request: Request): Promise<Response> {
  const session = await getClientSession();
  if (!session.ok || !isClientRole(session.data.role)) return notFound();

  const tenant = session.data.tenant;
  await requireModuleEnabled(tenant.id, "core_crm");

  const supabase = await getServerSupabase();
  if (!supabase) return notFound();

  const today = todayIn(tenant.timezone ?? "Asia/Manila");
  const requested = new URL(request.url).searchParams.get("month");
  const month = parseMonthPageMonth(requested, today);
  if (requested && !z.string().regex(/^\d{4}-\d{2}$/).safeParse(requested).success) return notFound();

  const facts = await getMonthPageFacts(supabase, tenant, month, today);
  if (!facts.ok) {
    return new Response(JSON.stringify({ error: "The page could not be made." }), {
      status: 500,
      headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" },
    });
  }

  try {
    const bytes = await buildMonthPagePdfForBusiness(facts.data, tenant);
    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": PDF_ATTACHMENT_TYPE,
        "Content-Length": String(bytes.byteLength),
        "Content-Disposition": `attachment; filename="${monthPageFilename(facts.data.businessName, month.key)}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return new Response(JSON.stringify({ error: "The page could not be made." }), {
      status: 500,
      headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" },
    });
  }
}
