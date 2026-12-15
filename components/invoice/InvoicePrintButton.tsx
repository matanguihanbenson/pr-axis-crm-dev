"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { INVOICE_PUBLIC } from "@/lib/invoice-words";

/**
 * One quiet press that opens the browser's own print dialog. It sits with the
 * invoice details and stays off the paper.
 */
export function InvoicePrintButton() {
  return (
    <div className="mt-4" data-print-hide>
      <Button variant="ghost" size="sm" icon={<Printer aria-hidden />} onClick={() => window.print()}>
        {INVOICE_PUBLIC.print}
      </Button>
    </div>
  );
}
