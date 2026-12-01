"use client";

import { useActionState, useEffect, useState } from "react";
import { Settings } from "lucide-react";
import { saveBookingSettingsAction } from "@/app/(client)/booking/actions";
import { BookingSettingsFields } from "@/components/shared/BookingSettingsFields";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { bookingSettingsFrom } from "@/lib/booking";
import type { Tenant } from "@/lib/db/types";
import { EMPTY_SETTINGS_STATE, type SettingsState } from "@/lib/forms/states";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

const FORM_ID = "booking-settings-form";

export function BookingSettingsPanel({ tenant }: { tenant: Tenant }) {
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
        description="How many customers the booking page serves in an hour and in a day."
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
        <form id={FORM_ID} action={formAction}>
          <BookingSettingsFields
            values={bookingSettingsFrom(tenant)}
            errors={state.fields}
            disabled={pending}
          />
        </form>
      </Modal>
    </>
  );
}
