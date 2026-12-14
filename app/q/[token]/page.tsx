import type { Metadata } from "next";
import { QuoteAnswer } from "@/components/quote/QuoteAnswer";
import { getQuoteByToken } from "@/lib/db/quote-links";
import {
  QUOTE_CUSTOMER,
  dateWords,
  quantityWords,
  quotePriceWords,
  quoteTotalWords,
  validUntilWords,
} from "@/lib/quotes-words";
import { getAdminSupabase } from "@/lib/supabase/admin";

export const metadata: Metadata = { title: "Your quote" };

const UNAVAILABLE = "The quote page is not available right now.";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg items-start px-4 py-10">
      <div className="w-full rounded-card border border-hairline bg-raised px-5 py-6 text-sm text-ink">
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

  if (quote.data.state === "ended" && quote.data.validUntil) {
    return (
      <Shell>
        <p className="text-muted">{QUOTE_CUSTOMER.ended(dateWords(quote.data.validUntil))}</p>
      </Shell>
    );
  }

  if (quote.data.state === "used") {
    return (
      <Shell>
        <p className="text-muted">{QUOTE_CUSTOMER.used}</p>
      </Shell>
    );
  }

  const data = quote.data;
  return (
    <Shell>
      <h1 className="break-words text-xl font-semibold text-ink">{data.businessName}</h1>
      <p className="mt-1 text-muted">
        A price for {data.personName ?? "you"}.
      </p>

      <p className="mt-5 font-medium text-ink">
        {data.number}: {data.title}
      </p>

      <table className="mt-3 w-full text-sm">
        <thead>
          <tr className="border-b border-hairline text-left text-xs text-muted">
            <th scope="col" className="py-2 pr-2 font-medium">
              Work
            </th>
            <th scope="col" className="py-2 pr-2 text-right font-medium">
              Quantity
            </th>
            <th scope="col" className="py-2 text-right font-medium">
              Price
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-hairline">
          {data.lines.map((line) => (
            <tr key={line.id}>
              <td className="py-2 pr-2">{line.description}</td>
              <td className="py-2 pr-2 text-right text-muted">{quantityWords(line.quantity)}</td>
              <td className="py-2 text-right">{quotePriceWords(line.lineTotalCents, data.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="mt-3 flex items-center justify-between border-t border-hairline pt-3 font-semibold text-ink">
        <span>Total</span>
        <span>{quoteTotalWords(data.totalCents, data.currency)}</span>
      </p>

      <p className="mt-1 text-xs text-muted">{validUntilWords(data.validUntil)}</p>

      <div className="mt-5">
        <QuoteAnswer token={token} />
      </div>
    </Shell>
  );
}
