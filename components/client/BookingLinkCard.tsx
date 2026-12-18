"use client";

import { Link2, Power } from "lucide-react";
import { OptimisticSwitch } from "@/components/shared/OptimisticSwitch";
import { CopyButton } from "@/components/shared/CopyButton";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { setBookingLinkActiveAction } from "@/app/(client)/booking/actions";
import { BookingAvailabilitySection } from "@/components/client/BookingAvailabilitySection";
import type { BookingSlotSettings } from "@/lib/booking";

export function BookingLinkCard({
  url,
  active,
  canWrite,
  settings,
  businessHours,
}: {
  url: string;
  active: boolean;
  canWrite: boolean;
  settings: BookingSlotSettings;
  businessHours: unknown;
}) {
  return (
    <Card>
      <CardHeader
        title="Booking link"
        description="Share this link so customers can pick a service and a time."
        icon={<Link2 className="size-4" aria-hidden />}
        action={
          <OptimisticSwitch
            label="Booking link active"
            caption={active ? "On" : "Off"}
            value={active}
            disabled={!canWrite}
            disabledReason="Only the business owner can change the booking link."
            save={async (next) => {
              const result = await setBookingLinkActiveAction(next);
              return {
                enabled: result.active ?? active,
                error: result.error,
              };
            }}
            successToast={(next) => ({
              type: "success",
              title: next ? "Booking link turned on" : "Booking link turned off",
              message: next
                ? "Customers can book from this link again."
                : "The link now says it is not active.",
              icon: Power,
            })}
          />
        }
      />
      <CardBody className="space-y-3 border-t border-hairline pt-4">
        <div className="flex flex-wrap items-center gap-2">
          <input
            readOnly
            aria-label="Booking link"
            value={url}
            className="min-h-11 min-w-0 flex-1 rounded-control border border-hairline bg-raised px-3 text-sm text-ink outline-none focus-visible:border-accent"
          />
          <CopyButton value={url} label="Copy booking link" />
        </div>
        <p className="text-xs text-muted">
          {active
            ? "Anyone with this link can pick an active service and a free time."
            : "Customers who open this link see that the booking link is not active."}
        </p>
        <BookingAvailabilitySection
          settings={settings}
          businessHours={businessHours}
          canWrite={canWrite}
        />
      </CardBody>
    </Card>
  );
}
