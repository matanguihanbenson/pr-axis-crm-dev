import { readFeatureEnabled } from "@/lib/db/module-features";
import {
  findCalendarFeedTenant,
  readCalendarFeedEntries,
} from "@/lib/db/calendar-feed";
import { buildCalendarFeed, isCalendarSecret } from "@/lib/calendar-feed";
import { logPageFailure } from "@/lib/errors/page";
import { AppError } from "@/lib/errors";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

/** A calendar app asks for this on its own, with no cookie, so the secret is the key. */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ secret: string }> },
): Promise<Response> {
  const { secret: raw } = await params;
  const secret = raw.endsWith(".ics") ? raw.slice(0, -4) : "";
  if (!isCalendarSecret(secret)) return new Response("Not found", { status: 404 });

  const admin = getAdminSupabase();
  if (!admin) {
    await logPageFailure(new AppError("CRM_CONFIG_MISSING"), { module: "appointment" });
    return new Response("Not available", { status: 503 });
  }

  const tenant = await findCalendarFeedTenant(admin, secret);
  if (!tenant.ok) {
    await logPageFailure(tenant.error, { module: "appointment" });
    return new Response("Not found", { status: 404 });
  }
  if (!tenant.data) return new Response("Not found", { status: 404 });

  const enabled = await readFeatureEnabled(admin, tenant.data.id, "appointment", "calendar");
  if (!enabled) return new Response("Not found", { status: 404 });

  const entries = await readCalendarFeedEntries(admin, tenant.data.id);
  if (!entries.ok) {
    await logPageFailure(entries.error, { tenantId: tenant.data.id, module: "appointment" });
    return new Response("Not available", { status: 503 });
  }

  const body = buildCalendarFeed(entries.data, { name: tenant.data.name, now: new Date() });
  return new Response(body, {
    status: 200,
    headers: {
      "content-type": "text/calendar; charset=utf-8",
      "content-disposition": "inline; filename=\"calendar.ics\"",
      // A paid invoice leaves on the next read, so no subscriber waits longer
      // than five minutes for the change.
      "cache-control": "public, max-age=300, s-maxage=300",
      "x-content-type-options": "nosniff",
    },
  });
}
