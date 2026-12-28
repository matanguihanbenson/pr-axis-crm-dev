import { requireModuleEnabled } from "@/lib/auth/modules";
import { canSeeMoney, isClientRole } from "@/lib/auth/roles";
import { getClientSession } from "@/lib/auth/session";
import { getTaxPackFacts } from "@/lib/db/tax-pack";
import { todayIn } from "@/lib/db/quotes";
import { buildTaxPackPdfForBusiness, PDF_ATTACHMENT_TYPE } from "@/lib/invoice-pdf";
import { TAX_PACK, taxPackFilename } from "@/lib/tax-pack";
import { getServerSupabase } from "@/lib/supabase/server";
import { parseYearPageYear } from "@/lib/year-page";

export const runtime = "nodejs";

function notFound(): Response {
  return new Response("Not found", { status: 404, headers: { "Cache-Control": "private, no-store" } });
}

function failed(reason: string): Response {
  return new Response(JSON.stringify({ error: reason }), {
    status: 500,
    headers: { "Content-Type": "application/json", "Cache-Control": "private, no-store" },
  });
}

/** One year of money, refunds, spending and the tax set-aside, for the accountant. */
export async function GET(request: Request): Promise<Response> {
  const session = await getClientSession();
  if (!session.ok || !isClientRole(session.data.role) || !canSeeMoney(session.data.role)) {
    return notFound();
  }

  const tenant = session.data.tenant;
  await requireModuleEnabled(tenant.id, "core_crm");

  const supabase = await getServerSupabase();
  if (!supabase) return failed(`${TAX_PACK.failed} The database is not reachable.`);

  const today = todayIn(tenant.timezone ?? "Asia/Manila");
  const year = parseYearPageYear(new URL(request.url).searchParams.get("year"), today);
  const facts = await getTaxPackFacts(supabase, tenant, year, today);
  if (!facts.ok) return failed(`${TAX_PACK.failed} ${facts.error.message}`);

  try {
    const bytes = await buildTaxPackPdfForBusiness(facts.data, tenant);
    return new Response(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": PDF_ATTACHMENT_TYPE,
        "Content-Length": String(bytes.byteLength),
        "Content-Disposition": `attachment; filename="${taxPackFilename(facts.data.businessName, year.key)}"`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch (cause) {
    return failed(
      `${TAX_PACK.failed} ${cause instanceof Error ? cause.message : "Unknown cause."}`,
    );
  }
}
