"use server";

import { headers } from "next/headers";
import { z } from "zod";
import { resolveClientIp } from "@/lib/auth/client-ip";
import { CLIENT_LINK_ACTOR, recordActivity } from "@/lib/db/activity";
import { acceptQuoteByToken, answerQuoteByToken } from "@/lib/db/quote-links";
import { QUOTE_CUSTOMER } from "@/lib/quotes-words";
import { enforcePublicAbuseLimit } from "@/lib/security/public-abuse";
import { getAdminSupabase } from "@/lib/supabase/admin";

const answerSchema = z.enum(["accepted", "declined"]);

const signatureImage = z
  .string()
  .min(32)
  .max(400_000)
  .refine((value) => /^data:image\/(png|jpeg);base64,/.test(value));

const acceptanceSchema = z.object({
  signerName: z.string().trim().min(1).max(120),
  signatureImage,
});

/**
 * The one write the customer's page has. The token is the whole credential, so
 * it is checked on the server, and the row is written once by an update that
 * refuses a token already used. An acceptance needs a name and a signature.
 */
export async function answerQuoteAction(
  token: string,
  answer: unknown,
  details?: unknown,
): Promise<{ error: string | null; saved: "accepted" | "declined" | null }> {
  const address = resolveClientIp(await headers());
  const abuse = await enforcePublicAbuseLimit("quoteAnswer", address);
  if (!abuse.ok) return { error: abuse.error, saved: null };

  const admin = getAdminSupabase();
  if (!admin) return { error: QUOTE_CUSTOMER.saveFailed, saved: null };

  const parsed = answerSchema.safeParse(answer);
  if (!parsed.success) return { error: QUOTE_CUSTOMER.invalid, saved: null };

  let saved: Awaited<ReturnType<typeof acceptQuoteByToken>>;
  if (parsed.data === "accepted") {
    const acceptance = acceptanceSchema.safeParse(details ?? {});
    if (!acceptance.success) {
      const nameProblem = acceptance.error.issues.some(
        (issue) => issue.path[0] === "signerName",
      );
      return {
        error: nameProblem ? QUOTE_CUSTOMER.nameRequired : QUOTE_CUSTOMER.signatureRequired,
        saved: null,
      };
    }
    saved = await acceptQuoteByToken(admin, token, acceptance.data);
  } else {
    saved = await answerQuoteByToken(admin, token, parsed.data);
  }
  if (!saved.ok) return { error: QUOTE_CUSTOMER.saveFailed, saved: null };
  if (saved.data === "saved") {
    // Service-role read: the public token names the quote, so this finds its business for the activity log entry.
    const quote = await admin
      .from("quotes")
      .select("id, tenant_id, number, title")
      .eq("token", token)
      .maybeSingle<{ id: string; tenant_id: string; number: string; title: string }>();
    if (quote.data) {
      await recordActivity({
        tenantId: quote.data.tenant_id,
        actor: CLIENT_LINK_ACTOR,
        action: parsed.data === "accepted" ? "quote.accepted" : "quote.declined",
        targetType: "quote",
        targetLabel: quote.data.number || quote.data.title,
        targetId: quote.data.id,
      });
    }
    return { error: null, saved: parsed.data };
  }
  if (saved.data === "used") return { error: QUOTE_CUSTOMER.used, saved: null };
  if (saved.data === "ended") return { error: QUOTE_CUSTOMER.endedAnswer, saved: null };
  if (saved.data === "name_required") return { error: QUOTE_CUSTOMER.nameRequired, saved: null };
  if (saved.data === "signature_required") {
    return { error: QUOTE_CUSTOMER.signatureRequired, saved: null };
  }
  return { error: QUOTE_CUSTOMER.invalid, saved: null };
}
