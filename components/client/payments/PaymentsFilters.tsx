"use client";

import { DateInput } from "@astryxdesign/core/DateInput";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import { LiveSearchField } from "@/components/shared/LiveSearchField";
import { useFilterUrl } from "@/components/shared/useFilterUrl";
import { ViewSwitcher } from "@/components/shared/ViewSwitcher";
import { INVOICE_PAYMENT_METHODS, type InvoicePaymentMethod } from "@/lib/invoice-words";
import {
  PAYMENT_FILTER_COPY,
  PAYMENT_RANGES,
  paymentListHref,
  type PaymentRange,
} from "@/lib/payment-list";

export function PaymentsFilters({
  query,
  method,
  from,
  to,
  range,
  month,
  monthOptions,
  hasFilter,
}: {
  query: string;
  method: InvoicePaymentMethod | "";
  from: string;
  to: string;
  range: PaymentRange | "";
  month: string;
  monthOptions: ReadonlyArray<{ value: string; label: string }>;
  hasFilter: boolean;
}) {
  const push = useFilterUrl();

  return (
    <div className="space-y-3">
      <div className="px-4">
        <ViewSwitcher
          label="Payment range"
          items={PAYMENT_RANGES.map((entry) => ({
            value: entry.key,
            label: entry.label,
            href: paymentListHref({ query, method, range: entry.key }),
            isActive: !month && (range || "all") === entry.key,
          }))}
        />
      </div>
      <fieldset
        aria-label="Payment filters"
        className="grid min-w-0 grid-cols-1 gap-x-3 gap-y-2 px-4 @sm:grid-cols-2 @4xl:grid-cols-4"
      >
        <LiveSearchField
          initial={query}
          param="q"
          label="Search payments"
          placeholder="Contact, company, or invoice number"
          showLabel
          className="min-w-0 @sm:col-span-2 @4xl:col-span-2"
        />
        <Select
          label="How it arrived"
          value={method}
          onChange={(value) => push({ method: value || null }, { resetPage: true })}
          options={[
            { value: "", label: "All methods" },
            ...INVOICE_PAYMENT_METHODS.map((option) => ({
              value: option.value,
              label: option.label,
            })),
          ]}
        />
        <Select
          label={PAYMENT_FILTER_COPY.monthLabel}
          value={month}
          onChange={(value) =>
            push(
              { month: value || null, range: null, from: null, to: null },
              { resetPage: true },
            )
          }
          options={[
            { value: "", label: PAYMENT_FILTER_COPY.allMonths },
            ...monthOptions.map((option) => ({ value: option.value, label: option.label })),
          ]}
        />
        {(["from", "to"] as const).map((key) => (
          <DateInput
            key={key}
            label={key === "from" ? "Paid from" : "Paid through"}
            value={((key === "from" ? from : to) || undefined) as ISODateString | undefined}
            onChange={(value) =>
              push(
                { [key]: value ?? "", range: null, month: null },
                { resetPage: true },
              )
            }
            hasClear
          />
        ))}
        {from && to && from > to && (
          <p role="alert" className="col-span-full text-sm text-warn">
            Choose an end date on or after the start date.
          </p>
        )}
      </fieldset>
      {hasFilter ? (
        <div className="px-4">
          <Button href="/payments" variant="ghost" size="sm" className="min-h-11">
            Clear filters
          </Button>
        </div>
      ) : null}
    </div>
  );
}
