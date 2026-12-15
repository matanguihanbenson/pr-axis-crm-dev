"use client";

import { useRef, useState } from "react";
import { Clock3, LayoutGrid, MapPin, Settings, Text } from "lucide-react";
import { VStack } from "@astryxdesign/core/VStack";
import { Tab, TabList } from "@astryxdesign/core/TabList";
import { BookingSettingsSummary } from "./BookingSettingsSummary";
import { saveBookingSettingsAction } from "@/app/(client)/booking/actions";
import {
  BookingIntroField,
  BookingSettingsFields,
} from "@/components/shared/BookingSettingsFields";
import { MeetingMethodsFields } from "@/components/shared/MeetingMethodsFields";
import { Modal } from "@/components/shared/Modal";
import { useOptimisticSave } from "@/components/shared/useOptimisticSave";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import type { BookingSettings } from "@/lib/booking";
import { EMPTY_SETTINGS_STATE, type SettingsState } from "@/lib/forms/states";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

const FORM_ID = "booking-settings-form";

export function BookingSettingsPanel({
  values,
  businessAddress,
  canWrite,
}: {
  values: BookingSettings;
  businessAddress: string | null;
  canWrite: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState("overview");
  const toast = useToast();
  const [state, setState] = useState<SettingsState>(EMPTY_SETTINGS_STATE);
  const serverFields = useRef<Record<string, string>>({});
  const { isPending: pending, mutate } = useOptimisticSave<SettingsState, FormData>({
    value: state,
    loading: "Saving the booking settings…",
    action: async (_next, formData) => {
      const result = await saveBookingSettingsAction(EMPTY_SETTINGS_STATE, formData);
      serverFields.current = result.fields ?? {};
      return { error: result.error, value: result };
    },
    onSuccess: (result) => {
      setState(result);
      if (result.notice) {
        toast.show(TOAST_COPY.settingsSaved());
        setOpen(false);
      }
    },
    onError: (error) => {
      setState({ error, notice: null, fields: serverFields.current });
      toast.show(toastFailed("save your booking settings", error));
    },
  });

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    mutate(EMPTY_SETTINGS_STATE, new FormData(event.currentTarget));
  }

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        aria-label="Booking settings"
        icon={<Settings className="size-4" aria-hidden />}
        onClick={() => {
          setTab("overview");
          setOpen(true);
        }}
      >
        Booking settings
      </Button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Booking settings"
        width="42.5rem"
        description="How many customers the booking page serves, and how you meet them."
        footer={
          tab === "settings" && canWrite ? (
            <>
              <Button
                type="button"
                variant="secondary"
                onClick={() => setOpen(false)}
              >
                Cancel
              </Button>
              <Button
                type="submit"
                form={FORM_ID}
                variant="primary"
                disabled={pending}
              >
                {pending ? "Saving" : "Save"}
              </Button>
            </>
          ) : (
            <Button onClick={() => setOpen(false)}>Close</Button>
          )
        }
      >
        <TabList
          value={tab}
          onChange={setTab}
          aria-label="Booking settings sections"
          hasDivider
        >
          <Tab
            value="overview"
            label="Overview"
            icon={<LayoutGrid className="size-4" />}
          />
          {canWrite && (
            <Tab
              value="settings"
              label="Settings"
              icon={<Settings className="size-4" />}
            />
          )}
        </TabList>
        {tab === "overview" && <BookingSettingsSummary values={values} />}
        {canWrite && (
          <form
            id={FORM_ID}
            onSubmit={submit}
            hidden={tab !== "settings"}
            className="space-y-5 pt-5"
          >
            <VStack as="section" gap={3}>
              <h3 className="flex items-center gap-2 text-sm font-semibold">
                <Clock3 aria-hidden className="size-7 shrink-0 rounded-control bg-raised p-1.5 text-accent" /> Availability and
                capacity
              </h3>
              <BookingSettingsFields
                values={values}
                errors={state.fields}
                disabled={pending}
              />
            </VStack>
            <VStack as="section" gap={3} className="border-t border-hairline pt-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                <MapPin aria-hidden className="size-7 shrink-0 rounded-control bg-raised p-1.5 text-accent" />
                Meeting options
              </h3>
              <p className="text-xs text-muted">
                How customers meet you after they book. Turn on at least one.
              </p>
              <MeetingMethodsFields
                values={values.meetingMethods}
                businessAddress={businessAddress}
                errors={state.fields}
                disabled={pending}
              />
            </VStack>
            <VStack as="section" gap={3} className="border-t border-hairline pt-4">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-ink">
                <Text aria-hidden className="size-7 shrink-0 rounded-control bg-raised p-1.5 text-accent" />
                Booking page intro
              </h3>
              <BookingIntroField
                value={values.intro}
                error={state.fields.bookingIntro}
                disabled={pending}
              />
            </VStack>
          </form>
        )}
      </Modal>
    </>
  );
}
