import type { Metadata } from "next";
import { QuoteAnswer } from "@/components/quote/QuoteAnswer";
import { QuotePrintButton } from "@/components/quote/QuotePrintButton";
import { QuoteSheetView } from "@/components/quote/QuoteSheetView";
import { getQuoteByToken } from "@/lib/db/quote-links";
import { quoteSheet } from "@/lib/quote-sheet";
import { QUOTE_CUSTOMER } from "@/lib/quotes-words";
import { getAdminSupabase } from "@/lib/supabase/admin";
import "./quote-print.css";

export const metadata: Metadata = { title: "Your quote" };

const UNAVAILABLE = "The quote page is not available right now.";
const ANSWERED_NOTICE = "You answered this quote. The business has your answer.";
const EXPIRED_NOTICE = "This quote has passed its end date. Ask the business for a new one.";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg items-start px-4 py-10">
      <div className="quote-sheet-wrap w-full rounded-card border border-hairline bg-raised px-5 py-6 text-sm text-ink">
        {children}
      </div>
    </main>
  );
}

/**
 * The customer's page. The token is the only key it trusts. It reads one quote
 * row and the business that owns it, with no sign-in and no other business's
 * data.
 */
export default async function QuoteLinkPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const admin = getAdminSupabase();
  if (!admin) {
    return (
      <Shell>
        <p className="text-muted">{UNAVAILABLE}</p>
      </Shell>
    );
  }

  const quote = await getQuoteByToken(admin, token);
  if (!quote.ok) {
    return (
      <Shell>
        <p className="text-muted">{UNAVAILABLE}</p>
      </Shell>
    );
  }

  if (quote.data.state === "unknown") {
    return (
      <Shell>
        <p className="text-muted">{QUOTE_CUSTOMER.invalid}</p>
      </Shell>
    );
  }

  const sheet = quoteSheet(quote.data);
  if (!sheet) {
    return (
      <Shell>
        <p className="text-muted">{UNAVAILABLE}</p>
      </Shell>
    );
  }

  const data = quote.data;
  const notice =
    data.state === "used"
      ? ANSWERED_NOTICE
      : data.state === "ended"
        ? EXPIRED_NOTICE
        : null;
  return (
    <Shell>
      {notice ? (
        <p className="mb-4 text-sm text-ink" data-print-hide>
          {notice}
        </p>
      ) : null}

      <QuoteSheetView sheet={sheet} />

      <QuotePrintButton />

      {data.state === "open" ? (
        <div className="mt-5">
          <QuoteAnswer token={token} />
        </div>
      ) : null}
    </Shell>
  );
}
