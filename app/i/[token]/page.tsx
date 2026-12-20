import type { Metadata } from "next";
import { InvoicePrintButton } from "@/components/invoice/InvoicePrintButton";
import { InvoiceSheetView } from "@/components/invoice/InvoiceSheetView";
import { getCustomerInvoiceByToken } from "@/lib/db/customer-invoice-links";
import { todayIn } from "@/lib/db/quotes";
import { invoiceSheet } from "@/lib/invoice-sheet";
import { INVOICE_PUBLIC } from "@/lib/invoice-words";
import { getAdminSupabase } from "@/lib/supabase/admin";
import "./invoice-print.css";

export const metadata: Metadata = { title: INVOICE_PUBLIC.title };

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-xl items-start px-4 py-8 sm:px-6">
      <div className="invoice-sheet-wrap w-full rounded-card border border-hairline bg-raised px-4 py-5 text-sm text-ink sm:px-6 sm:py-6">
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

  const today = todayIn(invoice.data.timeZone ?? "Asia/Manila");
  const sheet = invoiceSheet(invoice.data, today);
  if (!sheet) {
    return (
      <Shell>
        <p className="text-muted">{INVOICE_PUBLIC.unavailable}</p>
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
