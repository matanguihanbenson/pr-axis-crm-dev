import { Clock3, CalendarDays, Timer, Users, MapPin, Text } from "lucide-react";
import { VStack } from "@astryxdesign/core/VStack";
import type { BookingSettings } from "@/lib/booking";

function limitLabel(value: number | null): string {
  return value === null ? "No limit" : String(value);
}

export function BookingSettingsSummary({
  values,
}: {
  values: BookingSettings;
}) {
  const metrics = [
    {
      icon: Timer,
      label: "Slot length",
      value: `${values.slotMinutes} minutes`,
    },
    {
      icon: Users,
      label: "Max per hour",
      value: limitLabel(values.maxPerHour),
    },
    {
      icon: CalendarDays,
      label: "Max per day",
      value: limitLabel(values.maxPerDay),
    },
  ];
  const details = [
    {
      label: "Bookable window",
      icon: Clock3,
      value:
        values.windowStart && values.windowEnd
          ? `${values.windowStart} to ${values.windowEnd}`
          : "Not set",
    },
    {
      icon: MapPin,
      label: "Meeting options",
      value:
        values.meetingMethods.map((method) => method.label).join(", ") ||
        "Not set",
    },
    {
      icon: Text,
      label: "Booking page intro",
      value: values.intro || "Not set",
    },
  ];

  return (
    <VStack gap={4} className="pt-4">
      <dl className="grid grid-cols-3 divide-x divide-hairline rounded-control border border-hairline bg-raised py-4">
        {metrics.map(({ icon: Icon, label, value }) => (
          <VStack key={label} gap={2} className="min-w-0 px-3 sm:px-5">
            <dt className="flex flex-col gap-2 text-xs text-muted">
              <Icon className="size-4 text-accent" aria-hidden />
              {label}
            </dt>
            <dd className="text-base font-semibold tabular-nums text-ink">{value}</dd>
          </VStack>
        ))}
      </dl>
      <dl className="divide-y divide-hairline">
        {details.map(({ icon: Icon, label, value }) => (
          <VStack key={label} gap={1} className="py-3">
            <dt className="flex items-center gap-3 text-sm font-medium text-ink">
              <Icon className="size-4 shrink-0 text-accent" aria-hidden />
              {label}
            </dt>
            <dd className="whitespace-pre-line break-words pl-7 text-sm text-muted">{value}</dd>
          </VStack>
        ))}
      </dl>
    </VStack>
  );
}
