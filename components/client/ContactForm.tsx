"use client";

import { PhoneInput } from "@/components/ui/PhoneInput";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { useOptimisticSave } from "@/components/shared/useOptimisticSave";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/Input";
import { FieldInputs } from "@/components/client/fields/FieldInputs";
import { updateContactAction } from "@/app/(client)/contacts/actions";
import { EMPTY_CONTACT_STATE, type ContactFormState } from "@/lib/forms/states";
import { fieldInputValues, type FieldWithValue } from "@/lib/fields-words";
import type { Contact } from "@/lib/db/types";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

/** The edit form for a contact. A contact is created by a won lead. */
export function ContactForm({
  contact,
  companyName = "",
  fields = [],
  currency = null,
}: {
  contact: Contact;
  companyName?: string;
  fields?: FieldWithValue[];
  currency?: string | null;
}) {
  const toast = useToast();
  const router = useRouter();
  const [state, setState] = useState<ContactFormState>(EMPTY_CONTACT_STATE);
  const [name, setName] = useState(contact.name);
  const [fieldValues, setFieldValues] = useState<Record<string, string>>(() =>
    fieldInputValues(fields),
  );

  const { isPending: pending, mutate } = useOptimisticSave<ContactFormState, FormData>({
    value: state,
    loading: "Saving the contact…",
    action: async (_next, formData) => {
      const result = await updateContactAction(EMPTY_CONTACT_STATE, formData);
      return { error: result.error, value: result };
    },
    onSuccess: (result) => {
      setState(result);
      toast.show(TOAST_COPY.contactUpdated(name === "" ? contact.name : name));
      router.push(`/contacts/${contact.id}`);
    },
    onError: (error) => {
      setState({ error, fields: {} });
      toast.show(toastFailed("update the contact", error));
    },
  });

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    mutate(EMPTY_CONTACT_STATE, new FormData(event.currentTarget));
  }

  const fieldError = (key: string) => state.fields[key];

  return (
    <form onSubmit={submit} className="space-y-4">
      <input type="hidden" name="contactId" value={contact.id} />

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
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
        <PhoneInput
          label="Phone"
          id="phone"
          name="phone"
          required
          defaultValue={contact.phone ?? ""}
          error={fieldError("phone")}
        />
        <Input
          label="Email"
          id="email"
          name="email"
          type="email"
          defaultValue={contact.email ?? ""}
          placeholder="name@example.com"
          error={fieldError("email")}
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
        <Input
          label="Hourly rate"
          id="hourlyRate"
          name="hourlyRate"
          inputMode="decimal"
          defaultValue={
            contact.hourly_rate_cents == null
              ? ""
              : (contact.hourly_rate_cents / 100).toFixed(2)
          }
          placeholder="0.00"
          hint={`In ${currency ?? "your currency"} per hour. An empty field uses the business rate.`}
          error={fieldError("hourlyRate")}
        />
      </div>

      <Textarea
        label="Notes"
        id="notes"
        name="notes"
        defaultValue={contact.notes ?? ""}
        placeholder="Anything you want to remember about this person."
        error={fieldError("notes")}
      />

      <FieldInputs
        fields={fields}
        values={fieldValues}
        onChange={(fieldId, value) =>
          setFieldValues((current) => ({ ...current, [fieldId]: value }))
        }
        currency={currency}
        namePrefix="field:"
      />

      {state.error ? (
        <p role="alert" className="text-xs text-danger">
          {state.error}
        </p>
      ) : null}

      <div className="flex justify-end gap-2">
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? "Saving" : "Save changes"}
        </Button>
      </div>
    </form>
  );
}
