"use client";

import { Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { parsePriceToCents } from "@/lib/services-words";
import { lineTotalCents, quotePriceWords } from "@/lib/quotes-words";

export type DraftLine = {
  key: number;
  description: string;
  quantity: string;
  price: string;
};

export function newDraftLine(key: number): DraftLine {
  return { key, description: "", quantity: "1", price: "" };
}

/**
 * The rows of a quote or an invoice draft. One row is a description, a
 * quantity, a unit price and its line total. The parent owns the lines, so the
 * quote form and the invoice editor share one row look.
 */
export function LineItemsFields({
  lines,
  currency,
  onChange,
}: {
  lines: DraftLine[];
  currency: string | null;
  onChange: (next: DraftLine[]) => void;
}) {
  function patchLine(key: number, patch: Partial<DraftLine>) {
    onChange(lines.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  return (
    <>
      {lines.map((line, index) => {
        const quantity = Number(line.quantity);
        const cents = parsePriceToCents(line.price);
        const lineTotal =
          Number.isFinite(quantity) && quantity > 0 && cents !== null
            ? lineTotalCents(quantity, cents)
            : 0;
        return (
          <div key={line.key} className="grid gap-3 sm:grid-cols-[1fr_7rem_9rem_auto]">
            <Input
              label={index === 0 ? "Line" : `Line ${index + 1}`}
              value={line.description}
              onChange={(event) => patchLine(line.key, { description: event.target.value })}
              placeholder="Front brake pads"
              maxLength={200}
            />
            <Input
              label="Quantity"
              value={line.quantity}
              onChange={(event) => patchLine(line.key, { quantity: event.target.value })}
              inputMode="decimal"
              maxLength={8}
            />
            <Input
              label="Unit price"
              value={line.price}
              onChange={(event) => patchLine(line.key, { price: event.target.value })}
              placeholder="25.00"
              inputMode="decimal"
              maxLength={20}
            />
            <div className="flex items-end justify-between gap-2 pb-1">
              <span className="text-sm text-muted">{quotePriceWords(lineTotal, currency)}</span>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                iconOnly
                aria-label={`Remove line ${index + 1}`}
                icon={<Trash2 className="size-4" />}
                onClick={() =>
                  onChange(lines.length === 1 ? lines : lines.filter((row) => row.key !== line.key))
                }
              />
            </div>
          </div>
        );
      })}
    </>
  );
}
