"use client";

import { BOOKING_INTRO_MAX, type BookingCapacitySettings } from "@/lib/booking";
import { Select, Textarea } from "@/components/ui/Input";

const FIELD_CLASS =
  "w-full rounded-control border border-hairline bg-raised px-3 py-2 text-sm text-ink outline-none focus-visible:border-accent";

/** The intro customers read above the booking panel, shared by both saves. */
export function BookingIntroField({
  value,
  error,
  disabled,
}: {
  value: string;
  error?: string;
  disabled?: boolean;
}) {
  return (
    <Textarea
      label="Intro text"
      hint="Shown at the top of your booking page. Leave it empty to show nothing."
      name="bookingIntro"
      defaultValue={value}
      maxLength={BOOKING_INTRO_MAX}
      error={error}
      isDisabled={disabled}
      rows={3}
    />
  );
}

/** The five capacity fields, shared by the admin save and the owner's save. */
export function BookingSettingsFields({
  values,
  errors,
  disabled,
}: {
  values: BookingCapacitySettings;
  errors: Record<string, string>;
  disabled?: boolean;
}) {
  return (
    <fieldset disabled={disabled} className="grid gap-4 sm:grid-cols-2">
      <Select
        label="Slot length"
        id="slotMinutes"
        name="slotMinutes"
        defaultValue={String(values.slotMinutes)}
        options={[
          { value: "30", label: "30 minutes" },
          { value: "60", label: "60 minutes" },
        ]}
        error={errors.slotMinutes}
        disabled={disabled}
      />
      <div />
      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted">Max per hour</span>
        <input
          id="maxPerHour"
          name="maxPerHour"
          type="number"
          defaultValue={values.maxPerHour?.toString() ?? ""}
          className={FIELD_CLASS}
        />
        <span className="block text-[11px] text-muted">
          1 means one booking per time slot. 2 or more caps the whole hour. Leave empty for no
          limit.
        </span>
        {errors.maxPerHour ? (
          <span className="block text-[11px] text-danger">{errors.maxPerHour}</span>
        ) : null}
      </label>
      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted">Max per day</span>
        <input
          id="maxPerDay"
          name="maxPerDay"
          type="number"
          defaultValue={values.maxPerDay?.toString() ?? ""}
          className={FIELD_CLASS}
        />
        <span className="block text-[11px] text-muted">Leave empty for no limit.</span>
        {errors.maxPerDay ? (
          <span className="block text-[11px] text-danger">{errors.maxPerDay}</span>
        ) : null}
      </label>
      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted">Bookable window start</span>
        <input
          id="windowStart"
          name="windowStart"
          type="time"
          defaultValue={values.windowStart ?? ""}
          className={FIELD_CLASS}
        />
        {errors.windowStart ? (
          <span className="block text-[11px] text-danger">{errors.windowStart}</span>
        ) : null}
      </label>
      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted">Bookable window end</span>
        <input
          id="windowEnd"
          name="windowEnd"
          type="time"
          defaultValue={values.windowEnd ?? ""}
          className={FIELD_CLASS}
        />
        {errors.windowEnd ? (
          <span className="block text-[11px] text-danger">{errors.windowEnd}</span>
        ) : null}
      </label>
    </fieldset>
  );
}
