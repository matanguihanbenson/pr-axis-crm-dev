import { InvoiceCopyDetailsButton } from "@/components/invoice/InvoiceCopyDetailsButton";
import { BusinessLogo } from "@/components/shared/BusinessLogo";
import { INVOICE_PUBLIC, INVOICE_SHEET } from "@/lib/invoice-words";
import type { InvoiceSheet } from "@/lib/invoice-sheet";

/**
 * The invoice details a customer reads on screen and on paper. The same
 * reader feeds both, so the printed sheet has exactly the lines the page
 * shows.
 */
export function InvoiceSheetView({ sheet }: { sheet: InvoiceSheet }) {
  const instructions = sheet.paymentInstructions?.trim() ? sheet.paymentInstructions : null;
  const copyValue = instructions
    ? `${instructions}\n${INVOICE_PUBLIC.reference(sheet.number)}`
    : "";

  return (
    <div className="invoice-sheet space-y-5">
      <header className="invoice-header flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <BusinessLogo logoUrl={sheet.logoUrl} businessName={sheet.businessName} />
          <h1 className="break-words text-xl font-semibold text-ink">{sheet.businessName}</h1>
          <p className="mt-1 text-muted">An invoice for {sheet.personName ?? "you"}.</p>
        </div>
        <div className="min-w-0 sm:text-right">
          <p className="text-xs text-muted">{INVOICE_SHEET.invoiceNumber}</p>
          <p className="font-medium text-ink tabular-nums wrap-anywhere">{sheet.number}</p>
          <p className="mt-1 text-sm text-muted tabular-nums">{sheet.dueDateWords}</p>
        </div>
      </header>

      <section className="invoice-amount rounded-card border border-hairline bg-surface p-4">
        <p className="text-sm text-muted">{INVOICE_SHEET.stillOwed}</p>
        <p className="mt-1 text-3xl leading-tight font-semibold text-ink tabular-nums wrap-anywhere">
          {sheet.owedWords}
        </p>
        <p className="mt-2 text-sm font-medium text-ink">
          {sheet.isPaid ? INVOICE_PUBLIC.paidInFull : sheet.dueWords || sheet.dueDateWords}
        </p>
        <p className="mt-1 text-sm text-muted tabular-nums">
          {sheet.showBalance
            ? INVOICE_PUBLIC.paidOf(sheet.paidWords, sheet.totalWords)
            : `${INVOICE_SHEET.totalBilled} ${sheet.totalWords}`}
        </p>
      </section>

      {instructions ? (
        <section className="invoice-pay space-y-2 border-t border-hairline pt-4">
          <h2 className="text-base font-semibold text-ink">{INVOICE_PUBLIC.howToPay}</h2>
          <p className="whitespace-pre-line text-sm text-ink wrap-anywhere">{instructions}</p>
          <p className="text-sm text-muted wrap-anywhere">
            {INVOICE_PUBLIC.reference(sheet.number)}
          </p>
          <div data-print-hide>
            <InvoiceCopyDetailsButton value={copyValue} />
          </div>
        </section>
      ) : null}

      <section className="invoice-payments border-t border-hairline pt-4">
        <h2 className="text-base font-semibold text-ink">{INVOICE_PUBLIC.paymentHistory}</h2>
        {sheet.payments.length > 0 ? (
          <ul className="mt-2 divide-y divide-hairline text-sm">
            {sheet.payments.map((payment) => (
              <li key={payment.key} className="grid gap-1 py-2">
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <span className="font-medium text-ink tabular-nums">
                    {payment.amountWords}
                  </span>
                  <span className="text-muted tabular-nums">{payment.paidOnWords}</span>
                </div>
                <p className="text-muted tabular-nums">
                  {INVOICE_PUBLIC.balanceAfter(payment.balanceWords)}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-sm text-muted">{INVOICE_PUBLIC.noPayments}</p>
        )}
      </section>

      <section className="invoice-details border-t border-hairline pt-4">
        <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-xs">
          <dt className="text-muted">{INVOICE_SHEET.invoiceNumber}</dt>
          <dd className="tabular-nums text-ink wrap-anywhere">{sheet.number}</dd>
          <dt className="text-muted">{INVOICE_SHEET.customer}</dt>
          <dd className="text-ink wrap-anywhere">{sheet.personName ?? "Not named"}</dd>
          <dt className="text-muted">{INVOICE_SHEET.issueDay}</dt>
          <dd className="tabular-nums text-ink">{sheet.issueDateWords}</dd>
          <dt className="text-muted">{INVOICE_SHEET.dueDay}</dt>
          <dd className="tabular-nums text-ink">{sheet.dueDateWords}</dd>
        </dl>

        <table className="mt-4 w-full text-xs sm:text-sm">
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
                <td className="py-2 pr-2 text-right tabular-nums text-muted">
                  {line.quantityWords}
                </td>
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
      </section>

      <footer className="invoice-footer border-t border-hairline pt-3 text-center text-xs text-muted">
        {INVOICE_PUBLIC.sentBy}
      </footer>
    </div>
  );
}
