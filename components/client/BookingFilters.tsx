"use client";

import { DateInput } from "@astryxdesign/core/DateInput";
import type { ISODateString } from "@astryxdesign/core/Calendar";
import { Select } from "@/components/ui/Input";
import { LiveSearchField } from "@/components/shared/LiveSearchField";
import { useFilterUrl } from "@/components/shared/useFilterUrl";
import { MEETING_METHODS } from "@/lib/booking";
import { STATUS_ORDER, statusLegendLabel } from "@/features/appointment/schedule";
import type { BookingFilters as Values } from "@/lib/booking-filters";

export function BookingFilters({ values }: { values: Values }) {
  const push = useFilterUrl();
  const change = (key: keyof Values, value: string) =>
    push({ [key]: value || null }, { resetPage: true });

  return (
    <fieldset aria-label="Booking filters" className="grid min-w-0 grid-cols-1 gap-x-3 gap-y-2 px-4 @sm:grid-cols-2 @4xl:grid-cols-5">
      <LiveSearchField
        initial={values.q}
        param="q"
        label="Customer name"
        placeholder="Search customer name"
        showLabel
        className="min-w-0 @sm:col-span-2 @4xl:col-span-1"
      />
      <Select
        label="Booking status"
        value={values.status}
        onChange={value => change("status", value)}
        options={[{ value: "", label: "All statuses" }, ...STATUS_ORDER.map(value => ({ value, label: statusLegendLabel(value) }))]}
      />
      <Select
        label="Meeting method"
        value={values.method}
        onChange={value => change("method", value)}
        options={[{ value: "", label: "All methods" }, ...MEETING_METHODS.map(({ id, label }) => ({ value: id, label }))]}
      />
      {(["from", "to"] as const).map(key => (
        <DateInput
          key={key}
          label={key === "from" ? "Scheduled from" : "Scheduled through"}
          value={(values[key] || undefined) as ISODateString | undefined}
          onChange={value => change(key, value ?? "")}
          hasClear
        />
      ))}
      {values.from && values.to && values.from > values.to && (
        <p role="alert" className="col-span-full text-sm text-warn">Choose an end date on or after the start date.</p>
      )}
    </fieldset>
  );
}
