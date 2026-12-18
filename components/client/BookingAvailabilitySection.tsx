"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Plus, Trash2 } from "lucide-react";
import { saveBookingAvailabilityAction } from "@/app/(client)/booking/actions";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import {
  bookingAvailabilityFromHours,
  BOOKING_BUFFER_OPTIONS,
  BOOKING_DAY_OFF_NOTE_MAX,
  BOOKING_DAYS_OFF_MAX,
  BOOKING_MIN_NOTICE_OPTIONS,
  type BookingDayOff,
  type BookingSlotSettings,
} from "@/lib/booking";
import { BOOKING_HOURS_SAVED, BOOKING_HOURS_SAVING } from "@/lib/booking-link";
import { DAYS } from "@/lib/onboarding-fields";
import { toastFailed } from "@/lib/toast";

type WeekdayDraft = { enabled: boolean; start: string; end: string };

function weekdayDrafts(
  settings: BookingSlotSettings,
  businessHours: unknown,
): Record<string, WeekdayDraft> {
  const source = settings.availability ?? bookingAvailabilityFromHours(businessHours);
  return Object.fromEntries(
    DAYS.map(({ key }) => {
      const day = source?.[key];
      return [key, { enabled: Boolean(day), start: day?.open ?? "", end: day?.close ?? "" }];
    }),
  );
}

function bufferLabel(value: number): string {
  return value === 0 ? "No buffer" : `${value} minutes after each booking`;
}

function noticeLabel(value: number): string {
  if (value < 60) return `${value} minutes before a booking`;
  const hours = value / 60;
  return `${hours} ${hours === 1 ? "hour" : "hours"} before a booking`;
}

const FIELD_CLASS =
  "min-h-11 min-w-0 w-full rounded-control border border-hairline bg-raised px-3 text-sm text-ink outline-none focus-visible:border-accent";

export function BookingAvailabilitySection({
  settings,
  businessHours,
  canWrite,
}: {
  settings: BookingSlotSettings;
  businessHours: unknown;
  canWrite: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [weekdays, setWeekdays] = useState<Record<string, WeekdayDraft>>(() =>
    weekdayDrafts(settings, businessHours),
  );
  const [weekdaysChanged, setWeekdaysChanged] = useState(false);
  const [slotMinutes, setSlotMinutes] = useState(String(settings.slotMinutes));
  const [bufferMinutes, setBufferMinutes] = useState(String(settings.bufferMinutes));
  const [minNoticeMinutes, setMinNoticeMinutes] = useState(
    (BOOKING_MIN_NOTICE_OPTIONS as readonly number[]).includes(settings.minNoticeMinutes)
      ? String(settings.minNoticeMinutes)
      : "30",
  );
  const [daysOff, setDaysOff] = useState<BookingDayOff[]>(settings.daysOff);
  const [newDate, setNewDate] = useState("");
  const [newNote, setNewNote] = useState("");
  const [fields, setFields] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const loadingId = useRef<string | undefined>(undefined);

  useEffect(() => {
    return () => {
      if (loadingId.current) toast.dismiss(loadingId.current);
    };
  }, [toast]);

  function dismissLoading() {
    if (!loadingId.current) return;
    toast.dismiss(loadingId.current);
    loadingId.current = undefined;
  }

  function updateWeekday(key: string, patch: Partial<WeekdayDraft>) {
    setWeekdaysChanged(true);
    setWeekdays((current) => {
      const previous = current[key] ?? { enabled: false, start: "", end: "" };
      return { ...current, [key]: { ...previous, ...patch } };
    });
    setFields((current) => {
      const next = { ...current };
      delete next[`${key}Start`];
      delete next[`${key}End`];
      return next;
    });
    setFormError(null);
  }

  function addDayOff() {
    const date = newDate.trim();
    if (!date) {
      setFields((current) => ({ ...current, daysOff: "Choose a date for the day off." }));
      return;
    }
    if (daysOff.some((entry) => entry.date === date)) {
      setFields((current) => ({ ...current, daysOff: "That day is already on the list." }));
      return;
    }
    if (daysOff.length >= BOOKING_DAYS_OFF_MAX) {
      setFields((current) => ({
        ...current,
        daysOff: `Keep the days off list under ${BOOKING_DAYS_OFF_MAX} entries.`,
      }));
      return;
    }
    setDaysOff([...daysOff, { date, note: newNote.trim() }].sort((a, b) => a.date.localeCompare(b.date)));
    setNewDate("");
    setNewNote("");
    setFields((current) => {
      const next = { ...current };
      delete next.daysOff;
      return next;
    });
    setFormError(null);
  }

  function removeDayOff(date: string) {
    setDaysOff((current) => current.filter((entry) => entry.date !== date));
    setFormError(null);
  }

  async function save() {
    if (!canWrite || pending) return;
    setFormError(null);
    setFields({});
    setPending(true);
    loadingId.current = toast.show({
      type: "loading",
      title: BOOKING_HOURS_SAVING,
      duration: null,
    });
    try {
      const result = await saveBookingAvailabilityAction({
        slotMinutes,
        bufferMinutes,
        minNoticeMinutes,
        weekdays,
        daysOff,
        weekdaysChanged,
      });
      dismissLoading();
      if (result.error) {
        setFormError(result.error);
        setFields(result.fields ?? {});
        toast.show(toastFailed("save your hours", result.error));
        return;
      }
      toast.show({ type: "success", title: result.notice ?? BOOKING_HOURS_SAVED });
      router.refresh();
    } catch {
      dismissLoading();
      setFormError("Your hours could not be saved. Try again.");
      toast.show(toastFailed("save your hours", "Your hours could not be saved. Try again."));
    } finally {
      dismissLoading();
      setPending(false);
    }
  }

  const activeDays = DAYS.filter(({ key }) => weekdays[key]?.enabled);
  const noAvailability = settings.availability === null;

  return (
    <section
      aria-labelledby="booking-availability-heading"
      className="space-y-3 border-t border-hairline pt-4"
    >
      <div>
        <h3
          id="booking-availability-heading"
          className="flex items-center gap-2 text-sm font-semibold text-ink"
        >
          <CalendarClock className="size-4 text-accent" aria-hidden />
          Availability
        </h3>
        <p className="mt-1 text-xs text-muted">
          When customers can book you through the public booking link.
        </p>
      </div>

      {canWrite ? (
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-3">
            <Select
              label="Visit length"
              id="availabilitySlotMinutes"
              value={slotMinutes}
              onChange={(value) => {
                setSlotMinutes(value);
                setFormError(null);
              }}
              options={[
                { value: "30", label: "30 minutes" },
                { value: "60", label: "60 minutes" },
              ]}
              error={fields.slotMinutes}
              disabled={pending}
              size="sm"
            />
            <Select
              label="Buffer after each booking"
              id="availabilityBufferMinutes"
              value={bufferMinutes}
              onChange={(value) => {
                setBufferMinutes(value);
                setFormError(null);
              }}
              options={BOOKING_BUFFER_OPTIONS.map((value) => ({
                value: String(value),
                label: value === 0 ? "No buffer" : `${value} minutes`,
              }))}
              error={fields.bufferMinutes}
              disabled={pending}
              size="sm"
            />
            <Select
              label="Minimum notice"
              id="availabilityMinNoticeMinutes"
              hint="No bookings sooner than this from now."
              value={minNoticeMinutes}
              onChange={(value) => {
                setMinNoticeMinutes(value);
                setFormError(null);
              }}
              options={BOOKING_MIN_NOTICE_OPTIONS.map((value) => ({
                value: String(value),
                label: value === 60 ? "1 hour" : value === 1440 ? "24 hours" : `${value} minutes`,
              }))}
              error={fields.minNoticeMinutes}
              disabled={pending}
              size="sm"
            />
          </div>

          <fieldset disabled={pending} className="space-y-2">
            <legend className="text-xs font-medium text-muted">
              Days and hours you accept bookings
            </legend>
            {DAYS.map(({ key, label }) => {
              const day = weekdays[key] ?? { enabled: false, start: "", end: "" };
              const startError = fields[`${key}Start`];
              const endError = fields[`${key}End`];
              return (
                <div key={key} className="rounded-control border border-hairline bg-raised p-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="flex min-h-11 min-w-28 cursor-pointer items-center gap-2 text-sm font-medium text-ink">
                      <input
                        type="checkbox"
                        checked={day.enabled}
                        onChange={(event) =>
                          updateWeekday(key, { enabled: event.target.checked })
                        }
                        className="size-5 accent-accent"
                      />
                      {label}
                    </label>
                    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
                      <input
                        type="time"
                        aria-label={`${label} start time`}
                        aria-invalid={Boolean(startError)}
                        value={day.start}
                        disabled={!day.enabled || pending}
                        onChange={(event) => updateWeekday(key, { start: event.target.value })}
                        className={`${FIELD_CLASS} flex-1`}
                      />
                      <span className="text-xs text-muted">to</span>
                      <input
                        type="time"
                        aria-label={`${label} end time`}
                        aria-invalid={Boolean(endError)}
                        value={day.end}
                        disabled={!day.enabled || pending}
                        onChange={(event) => updateWeekday(key, { end: event.target.value })}
                        className={`${FIELD_CLASS} flex-1`}
                      />
                    </div>
                  </div>
                  {startError || endError ? (
                    <p role="alert" className="mt-1 text-xs text-danger">
                      {startError ?? endError}
                    </p>
                  ) : null}
                </div>
              );
            })}
          </fieldset>

          <div className="space-y-2 rounded-control border border-hairline p-3">
            <p className="text-xs font-medium text-muted">Days off</p>
            <div className="flex flex-wrap items-end gap-2">
              <label className="min-w-32 flex-1 space-y-1">
                <span className="text-xs text-muted">Date</span>
                <input
                  type="date"
                  value={newDate}
                  disabled={pending}
                  onChange={(event) => {
                    setNewDate(event.target.value);
                    setFields((current) => {
                      const next = { ...current };
                      delete next.daysOff;
                      return next;
                    });
                  }}
                  className={FIELD_CLASS}
                />
              </label>
              <label className="min-w-32 flex-1 space-y-1">
                <span className="text-xs text-muted">Note (optional)</span>
                <input
                  type="text"
                  value={newNote}
                  maxLength={BOOKING_DAY_OFF_NOTE_MAX}
                  disabled={pending}
                  onChange={(event) => setNewNote(event.target.value)}
                  className={FIELD_CLASS}
                />
              </label>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="min-h-11"
                icon={<Plus className="size-4" aria-hidden />}
                disabled={pending}
                onClick={addDayOff}
              >
                Add day off
              </Button>
            </div>
            {fields.daysOff ? (
              <p role="alert" className="text-xs text-danger">
                {fields.daysOff}
              </p>
            ) : null}
            {daysOff.length > 0 ? (
              <ul className="divide-y divide-hairline">
                {daysOff.map((entry) => (
                  <li key={entry.date} className="flex min-h-11 items-center justify-between gap-2 py-1">
                    <span className="min-w-0 break-words text-sm text-ink">
                      {entry.date}
                      {entry.note ? <span className="text-muted"> · {entry.note}</span> : null}
                    </span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      iconOnly
                      aria-label={`Remove day off ${entry.date}`}
                      disabled={pending}
                      icon={<Trash2 className="size-4" aria-hidden />}
                      onClick={() => removeDayOff(entry.date)}
                    />
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted">No days off added.</p>
            )}
          </div>

          {formError ? (
            <p role="alert" className="text-xs text-danger">
              {formError}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" size="sm" className="min-h-11" disabled={pending} isLoading={pending}>
              {pending ? "Saving" : "Save hours"}
            </Button>
            {noAvailability ? (
              <p className="text-xs text-muted">
                Nothing is set yet, so the booking link still uses your opening hours.
              </p>
            ) : null}
          </div>
        </form>
      ) : (
        <div className="space-y-3">
          {noAvailability ? (
            <p className="text-sm text-muted">
              No availability hours are set yet. The booking link still uses the business opening
              hours.
            </p>
          ) : activeDays.length === 0 ? (
            <p className="text-sm text-muted">No weekdays are open for booking.</p>
          ) : (
            <ul className="space-y-1 text-sm text-ink">
              {activeDays.map(({ key, label }) => {
                const day = weekdays[key];
                return (
                  <li key={key}>
                    {label}: {day?.start} to {day?.end}
                  </li>
                );
              })}
            </ul>
          )}
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted">Visit length</dt>
              <dd className="text-ink">{settings.slotMinutes} minutes</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Buffer after each booking</dt>
              <dd className="text-ink">{bufferLabel(settings.bufferMinutes)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Minimum notice</dt>
              <dd className="text-ink">{noticeLabel(settings.minNoticeMinutes)}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted">Days off</dt>
              <dd className="text-ink">
                {settings.daysOff.length === 0
                  ? "None"
                  : settings.daysOff
                      .map((entry) => (entry.note ? `${entry.date} (${entry.note})` : entry.date))
                      .join(", ")}
              </dd>
            </div>
          </dl>
          <p className="text-xs text-muted">Only the business owner can change availability.</p>
        </div>
      )}
    </section>
  );
}
