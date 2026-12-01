"use client";

import { useActionState, useEffect } from "react";
import { saveBookingCapacitySettings } from "@/app/(admin)/admin/clients/actions";
import { InfoPopover } from "@/components/shared/InfoPopover";
import { BookingSettingsFields } from "@/components/shared/BookingSettingsFields";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { bookingSettingsFrom } from "@/lib/booking";
import type { Tenant } from "@/lib/db/types";
import { EMPTY_SETTINGS_STATE, type SettingsState } from "@/lib/forms/states";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

export function BookingCapacityForm({ tenant }: { tenant: Tenant }) {
  const [state, formAction, pending] = useActionState<SettingsState, FormData>(
    saveBookingCapacitySettings,
    EMPTY_SETTINGS_STATE,
  );
  const toast = useToast();

  useEffect(() => {
    if (state.notice) toast.show(TOAST_COPY.settingsSaved());
    if (state.error) toast.show(toastFailed("save the booking capacity", state.error));
  }, [state, toast]);

  return (
    <form action={formAction}>
      <input type="hidden" name="tenantId" value={tenant.id} />
      <Card>
        <CardHeader
          title="Booking capacity"
          description="How many customers the booking page serves in an hour and in a day."
          action={
            <InfoPopover
              title="Booking capacity"
              label="Booking capacity"
              body="Each limit has a No limit option, and the two limits are independent. The bookable window is optional: unset means the day's full opening hours."
              align="end"
            />
          }
        />
        <CardBody className="border-t border-hairline pt-4">
          <BookingSettingsFields
            values={bookingSettingsFrom(tenant)}
            errors={state.fields}
            disabled={pending}
          />
        </CardBody>
      </Card>
      <div className="mt-3 flex justify-end">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving" : "Save"}
        </Button>
      </div>
    </form>
  );
}
