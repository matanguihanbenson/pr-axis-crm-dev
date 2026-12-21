"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import type { Appointment } from "@/lib/db/types";
import { saveVisitAction } from "@/app/(client)/calendar/actions";
import {
  DEFAULT_WORK_METHOD,
  MEETING_LINK_ERROR,
  WORK_METHOD_CHOICES,
  contactPhoneNumber,
  isWebAddress,
  workMethodFrom,
  type WorkMethodId,
} from "@/lib/visit-method";
import { DEFAULT_WORK_WORD, repeatCountError, workWords } from "@/lib/visit-words";
import {
  REPEAT_CHOICES,
  REPEAT_DEFAULT,
  REPEAT_MAX,
  REPEAT_MIN,
  repeatWeeksFrom,
} from "@/lib/visit-repeat";

export type VisitFormValues = {
  id: string;
  contactId: string;
  serviceId: string | null;
  /** The wall clock the field shows, in the business time zone. */
  startsAt: string;
  staffUserId: string | null;
  how?: WorkMethodId | string;
  place?: string;
  meetingLink?: string;
  phoneNumber?: string;
};

/**
 * One small form for new work and for a change to existing work. The customer,
 * the service, the time, how it happens and the person who handles it are saved
 * in one press. Nobody yet is the default, even when the business has one person.
 */
export function VisitDialog({
  open,
  visit,
  contacts,
  services,
  people,
  defaultStartsAt,
  closeHref,
  workWord = DEFAULT_WORK_WORD,
  onClose,
  onSaved,
}: {
  open: boolean;
  visit: VisitFormValues | null;
  contacts: Array<{ id: string; name: string; phone?: string | null }>;
  services: Array<{ id: string; name: string }>;
  people: Array<{ id: string; label: string }>;
  defaultStartsAt: string;
  /** The calendar URL without the form, used when the dialog closes. */
  closeHref: string;
  workWord?: unknown;
  /** Closes the form in place when the calendar keeps the month in memory. */
  onClose?: () => void;
  /** Hands the saved rows back to the month cache instead of a page refresh. */
  onSaved?: (result: {
    appointments?: Appointment[];
    contact?: { id: string; name: string };
  }) => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const words = workWords(workWord);
  const editing = Boolean(visit);
  const [contactId, setContactId] = useState(visit?.contactId ?? "");
  const [serviceId, setServiceId] = useState(visit?.serviceId ?? "");
  const [startsAt, setStartsAt] = useState(visit?.startsAt ?? defaultStartsAt);
  const [staffUserId, setStaffUserId] = useState(visit?.staffUserId ?? "");
  const [how, setHow] = useState<WorkMethodId>(workMethodFrom(visit?.how ?? DEFAULT_WORK_METHOD));
  const [place, setPlace] = useState(visit?.how === "in_person" || !visit?.how ? visit?.place ?? "" : visit?.place ?? "");
  const [meetingLink, setMeetingLink] = useState(visit?.meetingLink ?? "");
  const [phoneNumber, setPhoneNumber] = useState(visit?.phoneNumber ?? "");
  const [repeatWeeks, setRepeatWeeks] = useState("0");
  const [count, setCount] = useState(String(REPEAT_DEFAULT));
  const [pending, setPending] = useState(false);
  const repeating = !editing && repeatWeeksFrom(repeatWeeks) > 0;
  const [error, setError] = useState<string | null>(null);

  function close() {
    if (pending) return;
    if (onClose) {
      onClose();
      return;
    }
    router.replace(closeHref);
  }

  function chooseCustomer(nextId: string) {
    setContactId(nextId);
    if (how === "phone") setPhoneNumber(contactPhoneNumber(contacts, nextId));
  }

  function chooseHow(nextHow: string) {
    const method = workMethodFrom(nextHow);
    setHow(method);
    if (method !== "in_person") setPlace("");
    if (method !== "video_call") setMeetingLink("");
    if (method === "phone") setPhoneNumber(contactPhoneNumber(contacts, contactId));
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!contactId) {
      setError(`Choose a customer for this ${words.lowerOne}.`);
      return;
    }
    if (!startsAt) {
      setError(`Choose the date and time of the ${words.lowerOne}.`);
      return;
    }
    if (how === "video_call" && meetingLink.trim() && !isWebAddress(meetingLink)) {
      setError(MEETING_LINK_ERROR);
      return;
    }
    const weeks = editing ? 0 : repeatWeeksFrom(repeatWeeks);
    const visits = Number(count);
    if (weeks > 0 && (!Number.isInteger(visits) || visits < REPEAT_MIN || visits > REPEAT_MAX)) {
      setError(repeatCountError(workWord));
      return;
    }

    setPending(true);
    try {
      const result = await saveVisitAction({
        id: visit?.id ?? null,
        contactId,
        serviceId: serviceId || null,
        startsAt,
        staffUserId: staffUserId || null,
        repeatWeeks: weeks,
        count: weeks > 0 ? visits : undefined,
        how,
        place: how === "in_person" ? place : "",
        meetingLink: how === "video_call" ? meetingLink : "",
        phoneNumber: how === "phone" ? phoneNumber : "",
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      toast.success(editing ? `${words.one} saved` : weeks > 0 ? `${words.many} added` : `${words.one} added`);
      if (onSaved) {
        onSaved(result);
        return;
      }
      router.replace(closeHref);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <Modal
      open={open}
      onClose={close}
      title={editing ? `Edit ${words.lowerOne}` : `Add a ${words.lowerOne}`}
      description="The customer, the service, the time, how it happens and the person who handles it."
      width="31.25rem"
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="work-form" disabled={pending}>
            {pending ? "Saving" : editing ? `Save ${words.lowerOne}` : `Add ${words.lowerOne}`}
          </Button>
        </>
      }
    >
      <form id="work-form" onSubmit={submit} className="grid gap-3">
        <Select
          label="Customer"
          value={contactId}
          onChange={chooseCustomer}
          options={[
            { value: "", label: "Choose a customer" },
            ...contacts.map((contact) => ({ value: contact.id, label: contact.name })),
          ]}
          hasSearch
          required
        />
        <Select
          label="Service"
          value={serviceId}
          onChange={setServiceId}
          options={[
            { value: "", label: "No service" },
            ...services.map((service) => ({ value: service.id, label: service.name })),
          ]}
        />
        <label className="grid gap-1 text-sm">
          <span className="font-medium text-ink">Date and time</span>
          <input
            type="datetime-local"
            value={startsAt}
            onChange={(event) => setStartsAt(event.target.value)}
            required
            className="min-h-11 rounded-control border border-hairline bg-raised px-2 text-sm text-ink"
          />
        </label>
        <Select
          label="Handled by"
          value={staffUserId}
          onChange={setStaffUserId}
          options={[
            { value: "", label: "Nobody yet" },
            ...people.map((person) => ({ value: person.id, label: person.label })),
          ]}
        />
        <Select
          label="How it happens"
          value={how}
          onChange={chooseHow}
          options={WORK_METHOD_CHOICES.map((choice) => ({
            value: choice.id,
            label: choice.label,
          }))}
        />
        {how === "in_person" ? (
          <Input
            label="Place"
            value={place}
            onChange={(event) => setPlace(event.target.value)}
            placeholder="Where the work happens"
          />
        ) : null}
        {how === "video_call" ? (
          <Input
            label="Meeting link"
            value={meetingLink}
            onChange={(event) => setMeetingLink(event.target.value)}
            placeholder="https://"
            inputMode="url"
            hint="Optional. A web address a person can open."
          />
        ) : null}
        {how === "phone" ? (
          <Input
            label="Phone number"
            value={phoneNumber}
            onChange={(event) => setPhoneNumber(event.target.value)}
            type="tel"
            hint="Optional."
          />
        ) : null}
        {editing ? null : (
          <>
            <Select
              label="Repeats"
              value={repeatWeeks}
              onChange={setRepeatWeeks}
              options={REPEAT_CHOICES.map((choice) => ({
                value: choice.value,
                label: choice.label,
              }))}
            />
            {repeating ? (
              <Input
                label={`How many ${words.lowerMany}`}
                value={count}
                onChange={(event) => setCount(event.target.value)}
                inputMode="numeric"
                maxLength={2}
                hint={`From ${REPEAT_MIN} to ${REPEAT_MAX}.`}
              />
            ) : null}
          </>
        )}
        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
