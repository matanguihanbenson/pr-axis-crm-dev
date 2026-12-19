"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { resolveClientIp } from "@/lib/auth/client-ip";
import { CLIENT_LINK_ACTOR, recordActivity } from "@/lib/db/activity";
import { answerQuoteByToken } from "@/lib/db/quote-links";
import { QUOTE_CUSTOMER } from "@/lib/quotes-words";
import { enforcePublicAbuseLimit } from "@/lib/security/public-abuse";
import { getAdminSupabase } from "@/lib/supabase/admin";

const answerSchema = z.enum(["accepted", "declined"]);

/**
 * The one write the customer's page has. The token is the whole credential, so
 * it is checked on the server, and the row is written once by an update that
 * refuses a token already used.
 */
export async function answerQuoteAction(
  token: string,
  answer: unknown,
): Promise<{ error: string | null; saved: "accepted" | "declined" | null }> {
  const address = resolveClientIp(await headers());
  const abuse = await enforcePublicAbuseLimit("quoteAnswer", address);
  if (!abuse.ok) return { error: abuse.error, saved: null };

  const admin = getAdminSupabase();
  if (!admin) return { error: QUOTE_CUSTOMER.invalid, saved: null };

  const parsed = answerSchema.safeParse(answer);
  if (!parsed.success) return { error: QUOTE_CUSTOMER.invalid, saved: null };

  const saved = await answerQuoteByToken(admin, token, parsed.data);
  if (!saved.ok) return { error: QUOTE_CUSTOMER.invalid, saved: null };
  if (saved.data === "saved") {
    if (parsed.data === "accepted") {
      // Service-role read: the public token names the quote, so this finds its business for the activity log entry.
      const quote = await admin
        .from("quotes")
        .select("tenant_id, number, title")
        .eq("token", token)
        .maybeSingle<{ tenant_id: string; number: string; title: string }>();
      if (quote.data) {
        await recordActivity({
          tenantId: quote.data.tenant_id,
          actor: CLIENT_LINK_ACTOR,
          action: "quote.accepted",
          targetType: "quote",
          targetLabel: quote.data.number || quote.data.title,
        });
      }
    }
    return { error: null, saved: parsed.data };
  }
  if (saved.data === "used") return { error: QUOTE_CUSTOMER.used, saved: null };
  if (saved.data === "ended") {
    return { error: "This quote has ended. Ask the business for a new one.", saved: null };
  }
  return { error: QUOTE_CUSTOMER.invalid, saved: null };
}
