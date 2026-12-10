"use client";

import { BOOKING_INTRO_MAX, type BookingCapacitySettings } from "@/lib/booking";
import { Field } from "@astryxdesign/core/Field";
import { fieldStatus, Select, Textarea } from "@/components/ui/Input";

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
        className="sm:col-span-2"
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
      {([
        ["maxPerHour", "Max per hour", "1 means one booking per time slot. 2 or more caps the whole hour. Leave empty for no limit."],
        ["maxPerDay", "Max per day", "Leave empty for no limit."],
        ["windowStart", "Bookable window start", ""],
        ["windowEnd", "Bookable window end", ""],
      ] as const).map(([name, label, hint]) => (
        <Field key={name} label={label} inputID={name} status={fieldStatus(errors[name])}>
          <input
            id={name}
            name={name}
            type={name === "windowStart" || name === "windowEnd" ? "time" : "number"}
            defaultValue={values[name] ?? ""}
            aria-describedby={hint ? `${name}-hint` : undefined}
            aria-invalid={Boolean(errors[name])}
            className={FIELD_CLASS}
          />
          {hint && <p id={`${name}-hint`} className="mt-1 text-xs text-muted">{hint}</p>}
        </Field>
      ))}
    </fieldset>
  );
}
