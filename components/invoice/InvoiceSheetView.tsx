import { INVOICE_SHEET } from "@/lib/invoice-words";
import type { InvoiceSheet } from "@/lib/invoice-sheet";

/**
 * The invoice details a customer reads on screen and on paper. The same
 * reader feeds both, so the printed sheet has exactly the lines the page
 * shows.
 */
export function InvoiceSheetView({ sheet }: { sheet: InvoiceSheet }) {
  return (
    <div className="invoice-sheet">
      <h1 className="break-words text-xl font-semibold text-ink">{sheet.businessName}</h1>
      <p className="mt-1 text-muted">An invoice for {sheet.personName ?? "you"}.</p>

      <p className="mt-5 font-medium text-ink tabular-nums">{sheet.number}</p>

      <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
        <dt className="text-muted">{INVOICE_SHEET.invoiceNumber}</dt>
        <dd className="tabular-nums text-ink">{sheet.number}</dd>
        <dt className="text-muted">{INVOICE_SHEET.customer}</dt>
        <dd className="text-ink">{sheet.personName ?? "Not named"}</dd>
        <dt className="text-muted">{INVOICE_SHEET.issueDay}</dt>
        <dd className="tabular-nums text-ink">{sheet.issueDateWords}</dd>
        <dt className="text-muted">{INVOICE_SHEET.dueDay}</dt>
        <dd className="tabular-nums text-ink">{sheet.dueDateWords}</dd>
      </dl>

      <table className="mt-4 w-full text-sm">
        <thead>
          <tr className="border-b border-hairline text-left text-xs text-muted">
            <th scope="col" className="py-2 pr-2 font-medium">
              {INVOICE_SHEET.work}
            </th>
            <th scope="col" className="py-2 pr-2 text-right font-medium">
              {INVOICE_SHEET.quantity}
            </th>
            <th scope="col" className="py-2 pr-2 text-right font-medium">
              {INVOICE_SHEET.unitPrice}
            </th>
            <th scope="col" className="py-2 text-right font-medium">
              {INVOICE_SHEET.amount}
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

      {sheet.showBalance ? (
        <dl className="mt-3 space-y-1 border-t border-hairline pt-3 text-sm">
          <div className="flex items-center justify-between gap-2 text-muted">
            <dt>{INVOICE_SHEET.totalBilled}</dt>
            <dd className="tabular-nums">{sheet.totalWords}</dd>
          </div>
          <div className="flex items-center justify-between gap-2 text-muted">
            <dt>{INVOICE_SHEET.paid}</dt>
            <dd className="tabular-nums">{sheet.paidWords}</dd>
          </div>
          <div className="flex items-center justify-between gap-2 font-semibold text-ink">
            <dt>{INVOICE_SHEET.stillOwed}</dt>
            <dd className="tabular-nums">{sheet.owedWords}</dd>
          </div>
        </dl>
      ) : (
        <p className="mt-3 flex items-center justify-between border-t border-hairline pt-3 font-semibold text-ink">
          <span>{INVOICE_SHEET.total}</span>
          <span className="tabular-nums">{sheet.totalWords}</span>
        </p>
      )}

      {sheet.note ? <p className="mt-3 text-sm text-muted wrap-anywhere">{sheet.note}</p> : null}
      <p className="mt-4 border-t border-hairline pt-3 text-sm text-muted">{sheet.message}</p>
    </div>
  );
}
