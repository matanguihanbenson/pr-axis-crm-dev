"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/Input";
import {
  createContactAction,
  updateContactAction,
} from "@/app/(client)/contacts/actions";
import { EMPTY_CONTACT_STATE, type ContactFormState } from "@/lib/forms/states";
import type { Contact, PipelineStage } from "@/lib/db/types";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

const SOURCES = [
  { value: "manual", label: "Added by hand" },
  { value: "form", label: "Website form" },
  { value: "webchat", label: "Web chat" },
  { value: "missed_call", label: "Missed call" },
  { value: "email", label: "Email" },
  { value: "import", label: "Imported" },
] as const;

/** One contact form for create and edit, so the fields never drift apart. */
export function ContactForm({
  stages,
  contact,
  companyName = "",
  onCancel,
}: {
  stages: PipelineStage[];
  contact?: Contact;
  companyName?: string;
  onCancel?: () => void;
}) {
  // A passed contact is the only thing that makes this an edit, so the mode
  // cannot disagree with the fields that are prefilled.
  const action = contact ? updateContactAction : createContactAction;
  const [state, formAction, pending] = useActionState<ContactFormState, FormData>(
    action,
    EMPTY_CONTACT_STATE,
  );
  const toast = useToast();
  const router = useRouter();
  const [name, setName] = useState(contact?.name ?? "");
  const settled = useRef(state);

  // A create redirects to the new contact, so only an edit has a settled save
  // to confirm here; a create reports its failure and lands on the contact page.
  useEffect(() => {
    if (state === settled.current) return;
    settled.current = state;
    if (state.error) {
      toast.show(toastFailed(contact ? "update the contact" : "add the contact", state.error));
      return;
    }
    if (contact) {
      toast.show(TOAST_COPY.contactUpdated(name === "" ? contact.name : name));
      router.push(`/contacts/${contact.id}`);
    }
  }, [state, name, contact, toast, router]);

  const fieldError = (key: string) => state.fields[key];

  return (
    <form action={formAction} className="space-y-4">
      {contact ? <input type="hidden" name="contactId" value={contact.id} /> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Input
          label="Name"
          id="name"
          name="name"
          required
          maxLength={120}
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder="Full name"
          error={fieldError("name")}
        />
        <Input
          label="Phone"
          id="phone"
          name="phone"
          required
          defaultValue={contact?.phone ?? ""}
          placeholder="+1 555 010 2030"
          hint="Include the country code, e.g. +1 for the US."
          error={fieldError("phone")}
        />
        <Input
          label="Email"
          id="email"
          name="email"
          type="email"
          defaultValue={contact?.email ?? ""}
          placeholder="name@example.com"
          error={fieldError("email")}
        />
        <Select
          label="Source"
          id="source"
          name="source"
          options={SOURCES.map((source) => ({ value: source.value, label: source.label }))}
          defaultValue={contact?.source ?? "manual"}
          error={fieldError("source")}
        />
        <Select
          label="Stage"
          id="stage"
          name="stage"
          options={stages.map((stage) => ({ value: stage.name, label: stage.name }))}
          defaultValue={contact?.stage ?? stages[0]?.name ?? "New"}
          error={fieldError("stage")}
        />
        <Input
          label="Company"
          id="companyName"
          name="companyName"
          defaultValue={companyName}
          placeholder="Business name, or leave blank"
          hint="A business of the same name is reused rather than duplicated."
          error={fieldError("companyName")}
        />
      </div>

      <Textarea
        label="Notes"
        id="notes"
        name="notes"
        defaultValue={contact?.notes ?? ""}
        placeholder="Anything you want to remember about this person."
        error={fieldError("notes")}
      />

      {state.error ? (
        <p role="alert" className="text-xs text-danger">
          {state.error}
        </p>
      ) : null}

      <div className="flex justify-end gap-2">
        {onCancel ? (
          <Button variant="ghost" onClick={onCancel}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving" : contact ? "Save changes" : "Add contact"}
        </Button>
      </div>
    </form>
  );
}
