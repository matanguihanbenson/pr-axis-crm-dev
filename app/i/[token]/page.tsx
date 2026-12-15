import type { Metadata } from "next";
import { InvoicePrintButton } from "@/components/invoice/InvoicePrintButton";
import { InvoiceSheetView } from "@/components/invoice/InvoiceSheetView";
import { getCustomerInvoiceByToken } from "@/lib/db/customer-invoice-links";
import { invoiceSheet } from "@/lib/invoice-sheet";
import { INVOICE_PUBLIC } from "@/lib/invoice-words";
import { getAdminSupabase } from "@/lib/supabase/admin";
import "./invoice-print.css";

export const metadata: Metadata = { title: INVOICE_PUBLIC.title };

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg items-start px-4 py-10">
      <div className="invoice-sheet-wrap w-full rounded-card border border-hairline bg-raised px-5 py-6 text-sm text-ink">
        {children}
      </div>
    </main>
  );
}

/**
 * The customer's invoice page. The token is the only key it trusts. It reads
 * one sent or paid invoice row and the business that owns it, with no sign-in
 * and no other customer's data. A wrong, void or draft token reads the same.
 */
export default async function InvoiceLinkPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const admin = getAdminSupabase();
  if (!admin) {
    return (
      <Shell>
        <p className="text-muted">{INVOICE_PUBLIC.unavailable}</p>
      </Shell>
    );
  }

  const invoice = await getCustomerInvoiceByToken(admin, token);
  if (!invoice.ok) {
    return (
      <Shell>
        <p className="text-muted">{INVOICE_PUBLIC.unavailable}</p>
      </Shell>
    );
  }

  const sheet = invoiceSheet(invoice.data);
  if (!sheet) {
    return (
      <Shell>
        <p className="text-muted">{INVOICE_PUBLIC.cancelled}</p>
      </Shell>
    );
  }

  return (
    <Shell>
      <InvoiceSheetView sheet={sheet} />
      <InvoicePrintButton />
    </Shell>
  );
}
