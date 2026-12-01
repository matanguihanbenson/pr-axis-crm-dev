import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import type { BookingSettings } from "@/lib/booking";

function limitLabel(value: number | null): string {
  return value === null ? "No limit" : String(value);
}

export function BookingSettingsSummary({ values }: { values: BookingSettings }) {
  const rows = [
    { label: "Slot length", value: `${values.slotMinutes} minutes` },
    { label: "Max per hour", value: limitLabel(values.maxPerHour) },
    { label: "Max per day", value: limitLabel(values.maxPerDay) },
    {
      label: "Bookable window",
      value:
        values.windowStart && values.windowEnd
          ? `${values.windowStart} to ${values.windowEnd}`
          : "Not set",
    },
  ];

  return (
    <Card className="mb-4">
      <CardHeader
        title="Booking settings"
        description="The rules your public booking page follows."
      />
      <CardBody className="border-t border-hairline pt-4">
        <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          {rows.map((row) => (
            <div key={row.label}>
              <dt className="text-[10px] uppercase tracking-wide text-muted">{row.label}</dt>
              <dd className="mt-1 text-sm font-medium text-ink">{row.value}</dd>
            </div>
          ))}
        </dl>
      </CardBody>
    </Card>
  );
}
