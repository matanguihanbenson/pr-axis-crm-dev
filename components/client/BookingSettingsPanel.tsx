"use client";

import { useActionState, useEffect, useState } from "react";
import { Settings } from "lucide-react";
import { saveBookingSettingsAction } from "@/app/(client)/booking/actions";
import {
  BookingIntroField,
  BookingSettingsFields,
} from "@/components/shared/BookingSettingsFields";
import { MeetingMethodsFields } from "@/components/shared/MeetingMethodsFields";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import type { BookingSettings } from "@/lib/booking";
import { EMPTY_SETTINGS_STATE, type SettingsState } from "@/lib/forms/states";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

const FORM_ID = "booking-settings-form";

export function BookingSettingsPanel({
  values,
  businessAddress,
}: {
  values: BookingSettings;
  businessAddress: string | null;
}) {
  const [open, setOpen] = useState(false);
  const [state, formAction, pending] = useActionState<SettingsState, FormData>(
    saveBookingSettingsAction,
    EMPTY_SETTINGS_STATE,
  );
  const toast = useToast();

  useEffect(() => {
    if (state.notice) {
      toast.show(TOAST_COPY.settingsSaved());
      setOpen(false);
    }
    if (state.error) toast.show(toastFailed("save your booking settings", state.error));
  }, [state, toast]);

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        aria-label="Booking settings"
        icon={<Settings className="size-4" aria-hidden />}
        onClick={() => setOpen(true)}
      />

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Booking settings"
        description="How many customers the booking page serves, and how you meet them."
        footer={
          <>
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" form={FORM_ID} variant="primary" disabled={pending}>
              {pending ? "Saving" : "Save"}
            </Button>
          </>
        }
      >
        <form id={FORM_ID} action={formAction} className="space-y-4">
          <BookingSettingsFields values={values} errors={state.fields} disabled={pending} />
          <div className="border-t border-hairline pt-4">
            <h3 className="mb-1 text-sm font-semibold text-ink">Meeting options</h3>
            <p className="mb-3 text-xs text-muted">
              How customers meet you after they book. Turn on at least one.
            </p>
            <MeetingMethodsFields
              values={values.meetingMethods}
              businessAddress={businessAddress}
              errors={state.fields}
              disabled={pending}
            />
          </div>
          <div className="border-t border-hairline pt-4">
            <h3 className="mb-3 text-sm font-semibold text-ink">Booking page intro</h3>
            <BookingIntroField
              value={values.intro}
              error={state.fields.bookingIntro}
              disabled={pending}
            />
          </div>
        </form>
      </Modal>
    </>
  );
}
