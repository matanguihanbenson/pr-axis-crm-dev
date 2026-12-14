"use client";

import { PhoneInput } from "@/components/ui/PhoneInput";
import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { updateContactAction } from "@/app/(client)/contacts/actions";
import { EMPTY_CONTACT_STATE, type ContactFormState } from "@/lib/forms/states";
import { FIELDS_EMPTY, moneyWords, type FieldWithValue } from "@/lib/fields-words";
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
  const [state, formAction, pending] = useActionState<ContactFormState, FormData>(
    updateContactAction,
    EMPTY_CONTACT_STATE,
  );
  const toast = useToast();
  const router = useRouter();
  const [name, setName] = useState(contact.name);
  const settled = useRef(state);

  useEffect(() => {
    if (state === settled.current) return;
    settled.current = state;
    if (state.error) {
      toast.show(toastFailed("update the contact", state.error));
      return;
    }
    toast.show(TOAST_COPY.contactUpdated(name === "" ? contact.name : name));
    router.push(`/contacts/${contact.id}`);
  }, [state, name, contact, toast, router]);

  const fieldError = (key: string) => state.fields[key];

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="contactId" value={contact.id} />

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
      </div>

      <Textarea
        label="Notes"
        id="notes"
        name="notes"
        defaultValue={contact.notes ?? ""}
        placeholder="Anything you want to remember about this person."
        error={fieldError("notes")}
      />

      {fields.length ? (
        <fieldset className="space-y-4 rounded-control border border-hairline p-4">
          <legend className="px-1 text-sm font-medium text-ink">Your fields</legend>
          <div className="grid gap-4 sm:grid-cols-2">
            {fields.map((field) => {
              const name = `field:${field.id}`;
              const hint = field.is_required ? "Required" : undefined;
              if (field.type === "money") {
                return (
                  <Input
                    key={field.id}
                    label={field.label}
                    name={name}
                    defaultValue={field.value ? String(Number(field.value) / 100) : ""}
                    hint={field.value ? moneyWords(Number(field.value), currency) : hint}
                    inputMode="decimal"
                  />
                );
              }
              if (field.type === "date") {
                return (
                  <label key={field.id} className="space-y-1.5 text-sm text-ink">
                    <span className="block font-medium">{field.label}</span>
                    <input
                      type="date"
                      name={name}
                      defaultValue={field.value ?? ""}
                      className="min-h-11 w-full rounded-control border border-hairline bg-surface px-3 text-sm text-ink"
                    />
                    {hint ? <span className="block text-xs text-muted">{hint}</span> : null}
                  </label>
                );
              }
              if (field.type === "number") {
                return (
                  <Input
                    key={field.id}
                    label={field.label}
                    name={name}
                    inputMode="decimal"
                    defaultValue={field.value ?? ""}
                    hint={hint}
                  />
                );
              }
              if (field.type === "yesno" || field.type === "choice") {
                const options =
                  field.type === "yesno"
                    ? [
                        { value: "", label: FIELDS_EMPTY.emptyValue },
                        { value: "yes", label: "Yes" },
                        { value: "no", label: "No" },
                      ]
                    : [
                        { value: "", label: FIELDS_EMPTY.emptyValue },
                        ...field.choices.map((choice) => ({ value: choice, label: choice })),
                      ];
                return (
                  <Select
                    key={field.id}
                    label={field.label}
                    name={name}
                    options={options}
                    defaultValue={field.value ?? ""}
                  />
                );
              }
              return (
                <Input
                  key={field.id}
                  label={field.label}
                  name={name}
                  defaultValue={field.value ?? ""}
                  maxLength={2000}
                  hint={hint}
                />
              );
            })}
          </div>
        </fieldset>
      ) : null}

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
