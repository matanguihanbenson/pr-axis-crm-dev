import type { Metadata } from "next";
import { QuoteLinkView, QuoteUnavailable } from "@/components/quote/QuoteLinkView";
import { getQuoteByToken } from "@/lib/db/quote-links";
import { quoteSheet } from "@/lib/quote-sheet";
import { getAdminSupabase } from "@/lib/supabase/admin";
import "./quote-print.css";

export const metadata: Metadata = { title: "Your quote" };

/**
 * The customer's page. The token is the only key it trusts. It reads one quote
 * row and the business that owns it, with no sign-in and no other business's
 * data. A wrong, old or unavailable token shows the same plain page.
 */
export default async function QuoteLinkPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const admin = getAdminSupabase();
  if (!admin) return <QuoteUnavailable />;

  const quote = await getQuoteByToken(admin, token);
  if (!quote.ok || quote.data.state === "unknown") return <QuoteUnavailable />;

  const sheet = quoteSheet(quote.data);
  if (!sheet) return <QuoteUnavailable />;

  return <QuoteLinkView token={token} state={quote.data.state} sheet={sheet} />;
}
