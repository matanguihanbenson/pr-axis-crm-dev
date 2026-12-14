"use server";

import { z } from "zod";
import { answerQuoteByToken } from "@/lib/db/quote-links";
import { QUOTE_CUSTOMER } from "@/lib/quotes-words";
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
  const admin = getAdminSupabase();
  if (!admin) return { error: QUOTE_CUSTOMER.invalid, saved: null };

  const parsed = answerSchema.safeParse(answer);
  if (!parsed.success) return { error: QUOTE_CUSTOMER.invalid, saved: null };

  const saved = await answerQuoteByToken(admin, token, parsed.data);
  if (!saved.ok) return { error: QUOTE_CUSTOMER.invalid, saved: null };
  if (saved.data === "saved") return { error: null, saved: parsed.data };
  if (saved.data === "used") return { error: QUOTE_CUSTOMER.used, saved: null };
  if (saved.data === "ended") {
    return { error: "This quote has ended. Ask the business for a new one.", saved: null };
  }
  return { error: QUOTE_CUSTOMER.invalid, saved: null };
}
