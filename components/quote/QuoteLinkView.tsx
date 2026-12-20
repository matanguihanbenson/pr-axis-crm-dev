import { QuoteAnswer } from "@/components/quote/QuoteAnswer";
import { QuotePrintButton } from "@/components/quote/QuotePrintButton";
import { QuoteSheetView } from "@/components/quote/QuoteSheetView";
import { QUOTE_CUSTOMER } from "@/lib/quotes-words";
import type { QuoteSheet } from "@/lib/quote-sheet";

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg items-start px-4 py-10">
      <div className="quote-sheet-wrap w-full rounded-card border border-hairline bg-raised px-5 py-6 text-sm text-ink">
        {children}
      </div>
    </main>
  );
}

export function QuoteUnavailable() {
  return (
    <Shell>
      <p className="text-muted">{QUOTE_CUSTOMER.unavailable}</p>
    </Shell>
  );
}

export function QuoteLinkView({
  token,
  state,
  sheet,
}: {
  token: string;
  state: "open" | "used" | "ended";
  sheet: QuoteSheet;
}) {
  const notice =
    state === "open"
      ? QUOTE_CUSTOMER.waiting
      : state === "used"
        ? QUOTE_CUSTOMER.answered
        : QUOTE_CUSTOMER.endedNotice;

  return (
    <Shell>
      <p className="mb-4 text-sm text-ink" data-print-hide>
        {notice}
      </p>
      <QuoteSheetView sheet={sheet} />
      <QuotePrintButton />
      <QuoteAnswer
        token={token}
        state={state}
        totalWords={sheet.totalWords}
        businessName={sheet.businessName}
      />
    </Shell>
  );
}
