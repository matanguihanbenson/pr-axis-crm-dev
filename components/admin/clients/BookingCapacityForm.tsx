"use client";

import { useActionState, useEffect } from "react";
import { saveBookingCapacitySettings } from "@/app/(admin)/admin/clients/actions";
import { InfoPopover } from "@/components/shared/InfoPopover";
import {
  BookingIntroField,
  BookingSettingsFields,
} from "@/components/shared/BookingSettingsFields";
import { MeetingMethodsFields } from "@/components/shared/MeetingMethodsFields";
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
  const settings = bookingSettingsFrom(tenant);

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
            values={settings}
            errors={state.fields}
            disabled={pending}
          />
        </CardBody>
      </Card>
      <Card className="mt-4">
        <CardHeader
          title="Meeting options"
          description="How customers meet you after they book. Turn on at least one."
          action={
            <InfoPopover
              title="Meeting options"
              label="Meeting options"
              body="A Google Meet or Zoom link is required for those methods. In person uses the business address unless you change it here. Each booking keeps the method it was given, so editing a link never changes a booking already made."
              align="end"
            />
          }
        />
        <CardBody className="border-t border-hairline pt-4">
          <MeetingMethodsFields
            values={settings.meetingMethods}
            businessAddress={tenant.business_address}
            errors={state.fields}
            disabled={pending}
          />
        </CardBody>
      </Card>
      <Card className="mt-4">
        <CardHeader
          title="Booking page intro"
          description="The greeting customers see at the top of your booking page."
          action={
            <InfoPopover
              title="Booking page intro"
              label="Booking page intro"
              body="The intro sits above the calendar. Leave it empty and the page shows nothing there."
              align="end"
            />
          }
        />
        <CardBody className="border-t border-hairline pt-4">
          <BookingIntroField
            value={settings.intro}
            error={state.fields.bookingIntro}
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
