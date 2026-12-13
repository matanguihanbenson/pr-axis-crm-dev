"use client";

import { PhoneInput } from "@/components/ui/PhoneInput";
import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input, Textarea } from "@/components/ui/Input";
import { updateContactAction } from "@/app/(client)/contacts/actions";
import { EMPTY_CONTACT_STATE, type ContactFormState } from "@/lib/forms/states";
import type { Contact } from "@/lib/db/types";
import { TOAST_COPY, toastFailed } from "@/lib/toast";

/** The edit form for a contact. A contact is created by a won lead. */
export function ContactForm({
  contact,
  companyName = "",
}: {
  contact: Contact;
  companyName?: string;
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
