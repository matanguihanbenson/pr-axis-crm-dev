"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import { saveVisitAction } from "@/app/(client)/calendar/actions";

export type VisitFormValues = {
  id: string;
  contactId: string;
  serviceId: string | null;
  /** The wall clock the field shows, in the business time zone. */
  startsAt: string;
  staffUserId: string | null;
};

/**
 * One small form for a new visit and for a change to an existing one. The
 * customer, the service, the time and the person who serves it are saved in one
 * press. Nobody yet is the default, even when the business has one person.
 */
export function VisitDialog({
  open,
  visit,
  contacts,
  services,
  people,
  defaultStartsAt,
  closeHref,
}: {
  open: boolean;
  visit: VisitFormValues | null;
  contacts: Array<{ id: string; name: string }>;
  services: Array<{ id: string; name: string }>;
  people: Array<{ id: string; label: string }>;
  defaultStartsAt: string;
  /** The calendar URL without the form, used when the dialog closes. */
  closeHref: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const editing = Boolean(visit);
  const [contactId, setContactId] = useState(visit?.contactId ?? "");
  const [serviceId, setServiceId] = useState(visit?.serviceId ?? "");
  const [startsAt, setStartsAt] = useState(visit?.startsAt ?? defaultStartsAt);
  const [staffUserId, setStaffUserId] = useState(visit?.staffUserId ?? "");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    if (pending) return;
    router.replace(closeHref);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (!contactId) {
      setError("Choose a customer for this visit.");
      return;
    }
    if (!startsAt) {
      setError("Choose the date and time of the visit.");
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
      });
      if (result.error) {
        setError(result.error);
        return;
      }
      toast.success(editing ? "Visit saved" : "Visit added");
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
      title={editing ? "Edit visit" : "Add a visit"}
      description="The customer, the service, the time and the person who serves it."
      width="31.25rem"
      footer={
        <>
          <Button variant="ghost" onClick={close} disabled={pending}>
            Cancel
          </Button>
          <Button variant="primary" type="submit" form="visit-form" disabled={pending}>
            {pending ? "Saving" : editing ? "Save visit" : "Add visit"}
          </Button>
        </>
      }
    >
      <form id="visit-form" onSubmit={submit} className="grid gap-3">
        <Select
          label="Customer"
          value={contactId}
          onChange={setContactId}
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
          label="Served by"
          value={staffUserId}
          onChange={setStaffUserId}
          options={[
            { value: "", label: "Nobody yet" },
            ...people.map((person) => ({ value: person.id, label: person.label })),
          ]}
        />
        {error ? (
          <p role="alert" className="text-xs text-danger">
            {error}
          </p>
        ) : null}
      </form>
    </Modal>
  );
}
