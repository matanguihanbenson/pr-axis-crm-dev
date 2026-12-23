import { BusinessLogo } from "@/components/shared/BusinessLogo";
import { QUOTE_CUSTOMER, QUOTE_SHEET } from "@/lib/quotes-words";
import type { QuoteSheet } from "@/lib/quote-sheet";

/**
 * The quote details a customer reads on screen and on paper. The same reader
 * feeds both, so the printed sheet has exactly the lines the page shows.
 */
export function QuoteSheetView({ sheet }: { sheet: QuoteSheet }) {
  return (
    <div className="quote-sheet">
      <BusinessLogo logoUrl={sheet.logoUrl} businessName={sheet.businessName} />
      <h1 className="break-words text-xl font-semibold text-ink">{sheet.businessName}</h1>
      <p className="mt-1 text-muted">A price for {sheet.personName ?? "you"}.</p>

      <p className="mt-5 font-medium text-ink">
        {sheet.number}: {sheet.title}
      </p>

      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
        <dt className="text-muted">{QUOTE_SHEET.quoteDate}</dt>
        <dd className="tabular-nums text-ink">{sheet.quoteDateWords}</dd>
        <dt className="text-muted">{QUOTE_SHEET.validUntil}</dt>
        <dd className="tabular-nums text-ink">{sheet.validUntilDate}</dd>
        <dt className="text-muted">{QUOTE_SHEET.customer}</dt>
        <dd className="text-ink">{sheet.personName ?? "Not named"}</dd>
        <dt className="text-muted">{QUOTE_SHEET.status}</dt>
        <dd className="tabular-nums text-ink">{sheet.stateLine}</dd>
      </dl>

      <table className="mt-4 w-full text-sm">
        <thead>
          <tr className="border-b border-hairline text-left text-xs text-muted">
            <th scope="col" className="py-2 pr-2 font-medium">
              {QUOTE_SHEET.work}
            </th>
            <th scope="col" className="py-2 pr-2 text-right font-medium">
              {QUOTE_SHEET.quantity}
            </th>
            <th scope="col" className="py-2 pr-2 text-right font-medium">
              {QUOTE_SHEET.unitPrice}
            </th>
            <th scope="col" className="py-2 text-right font-medium">
              {QUOTE_SHEET.amount}
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-hairline">
          {sheet.lines.map((line) => (
            <tr key={line.id} className="break-inside-avoid">
              <td className="py-2 pr-2 wrap-anywhere">{line.description}</td>
              <td className="py-2 pr-2 text-right tabular-nums text-muted">{line.quantityWords}</td>
              <td className="py-2 pr-2 text-right tabular-nums text-muted wrap-anywhere">
                {line.unitPriceWords}
              </td>
              <td className="py-2 text-right tabular-nums text-ink">{line.amountWords}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <p className="mt-3 flex items-center justify-between border-t border-hairline pt-3 font-semibold text-ink">
        <span>{QUOTE_SHEET.total}</span>
        <span className="tabular-nums">{sheet.totalWords}</span>
      </p>

      {sheet.note ? <p className="mt-3 text-sm text-muted wrap-anywhere">{sheet.note}</p> : null}

      {sheet.signature ? (
        <div className="mt-4 border-t border-hairline pt-3">
          <p className="text-sm font-medium text-ink">
            {QUOTE_CUSTOMER.signedLine(sheet.signature.name, sheet.signature.dateWords)}
          </p>
          <img
            src={sheet.signature.image}
            alt=""
            className="mt-2 max-h-28 w-auto max-w-full rounded-control border border-hairline bg-white p-1"
          />
        </div>
      ) : null}
    </div>
  );
}
