"use client";

import { PhoneInput } from "@/components/ui/PhoneInput";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";
import { createPersonAction } from "@/app/(client)/contacts/actions";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { personFieldErrors } from "@/lib/people";

type Duplicate = { id: string; name: string; lifecycle: string; matchedOn: "phone" | "email" };

/**
 * The one sentence a duplicate shows. It names the person, says which detail
 * matched, and offers the two ways on: open her card, or add this person anyway.
 */
export function duplicateSentence(duplicate: Duplicate): string {
  const detail = duplicate.matchedOn === "email" ? "this email address" : "this phone number";
  return `${duplicate.name} is already on your list with ${detail}. Open her card, or add this person anyway.`;
}

/** Add person: the same panel shape as Add lead, with one way to reach them. */
export function AddPersonDialog({
  defaultCompany = "",
  triggerLabel = "Add person",
  triggerVariant = "primary",
  triggerClassName,
  defaultOpen = false,
  closeHref,
}: {
  defaultCompany?: string;
  triggerLabel?: string;
  triggerVariant?: "primary" | "secondary" | "ghost";
  triggerClassName?: string;
  defaultOpen?: boolean;
  closeHref?: string;
} = {}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(defaultOpen);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState(defaultCompany);
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<{ name?: string; phone?: string; email?: string }>({});
  const [duplicate, setDuplicate] = useState<Duplicate | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (defaultOpen) setOpen(true);
  }, [defaultOpen]);

  function reset() {
    setName("");
    setPhone("");
    setEmail("");
    setCompany(defaultCompany);
    setError(null);
    setFields({});
    setDuplicate(null);
  }

  function close() {
    reset();
    setOpen(false);
    if (closeHref) router.replace(closeHref);
  }

  async function submit(allowDuplicate = false) {
    setError(null);
    if (!allowDuplicate) setDuplicate(null);
    const checked = personFieldErrors({ name, phone, email });
    setFields(checked);
    if (Object.keys(checked).length > 0) return;

    setPending(true);
    try {
      const result = await createPersonAction({ name, phone, email, company, allowDuplicate });
      if (result.error) {
        setError(result.error);
        toast.error("Not saved", result.error);
        return;
      }
      if (!result.created && result.duplicate) {
        setDuplicate(result.duplicate);
        return;
      }
      if (!result.created) {
        setError("The person was not added. Try again.");
        return;
      }
      if (result.companyError) toast.error("Not saved", result.companyError);
      toast.success("Person added", `${name.trim()} is on your Contacts page.`);
      reset();
      setOpen(false);
      if (closeHref) router.replace(closeHref);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button
        variant={triggerVariant}
        className={triggerClassName}
        icon={<UserPlus className="size-4" aria-hidden />}
        onClick={() => {
          setCompany(defaultCompany);
          setOpen(true);
        }}
      >
        {triggerLabel}
      </Button>

      <Modal
        open={open}
        onClose={close}
        title="Add a person"
        width="38.75rem"
        footer={
          duplicate ? (
            <>
              <Button variant="ghost" onClick={() => setDuplicate(null)} disabled={pending}>
                Cancel
              </Button>
              <Button variant="secondary" href={`/contacts/${duplicate.id}`}>
                Open her card
              </Button>
              <Button variant="primary" onClick={() => submit(true)} disabled={pending}>
                {pending ? "Adding" : "Add anyway"}
              </Button>
            </>
          ) : (
            <>
              <Button variant="ghost" onClick={close} disabled={pending}>
                Cancel
              </Button>
              <Button variant="primary" onClick={() => submit()} disabled={pending}>
                {pending ? "Adding" : "Add person"}
              </Button>
            </>
          )
        }
      >
        <div className="space-y-4">
          <Input
            label="Name"
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (fields.name) setFields((current) => ({ ...current, name: undefined }));
            }}
            error={fields.name}
            maxLength={120}
            required
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <PhoneInput
              label="Phone"
              value={phone}
              onChange={phoneValue => {
                setPhone(phoneValue);
                if (fields.phone) setFields((current) => ({ ...current, phone: undefined }));
              }}
              error={fields.phone}
              maxLength={40}
            />
            <Input
              label="Email"
              type="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (fields.email) setFields((current) => ({ ...current, email: undefined }));
              }}
              error={fields.email}
              maxLength={200}
            />
          </div>
          <p className="text-xs text-muted">A phone number or an email is enough. One of the two.</p>
          <Input
            label="Company"
            value={company}
            onChange={(event) => setCompany(event.target.value)}
            maxLength={120}
          />
          <p className="text-xs text-muted">A company of the same name is reused.</p>
          {duplicate ? (
            <p role="status" className="rounded-control bg-raised p-3 text-sm text-ink">
              {duplicateSentence(duplicate)}
            </p>
          ) : null}
          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </Modal>
    </>
  );
}
