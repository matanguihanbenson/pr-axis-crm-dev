"use client";

import { Printer } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { QUOTE_SHEET } from "@/lib/quotes-words";

/**
 * One quiet press that opens the browser's own print dialog. It sits below the
 * quote sheet, away from the answer presses.
 */
export function QuotePrintButton() {
  return (
    <div className="mt-4" data-print-hide>
      <Button
        variant="ghost"
        size="sm"
        className="min-h-11"
        icon={<Printer aria-hidden />}
        onClick={() => window.print()}
      >
        {QUOTE_SHEET.print}
      </Button>
    </div>
  );
}
