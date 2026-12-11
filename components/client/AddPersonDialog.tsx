"use client";

import { PhoneInput } from "@/components/ui/PhoneInput";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";
import { createPersonAction } from "@/app/(client)/contacts/actions";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { leadStateLabel } from "@/lib/leads";
import { personFieldErrors } from "@/lib/people";

type Duplicate = { id: string; name: string; lifecycle: string };

/** Add person: the same panel shape as Add lead, with one way to reach them. */
export function AddPersonDialog() {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fields, setFields] = useState<{ name?: string; phone?: string; email?: string }>({});
  const [duplicate, setDuplicate] = useState<Duplicate | null>(null);
  const [pending, setPending] = useState(false);

  function reset() {
    setName("");
    setPhone("");
    setEmail("");
    setCompany("");
    setError(null);
    setFields({});
    setDuplicate(null);
  }

  function close() {
    reset();
    setOpen(false);
  }

  async function submit() {
    setError(null);
    const checked = personFieldErrors({ name, phone, email });
    setFields(checked);
    if (Object.keys(checked).length > 0) return;

    setPending(true);
    try {
      const result = await createPersonAction({ name, phone, email, company });
      if (result.error) {
        setError(result.error);
        toast.error("Not saved", result.error);
        return;
      }
      if (!result.created && result.duplicate) {
        setDuplicate(result.duplicate);
        return;
      }
      if (result.companyError) toast.error("Not saved", result.companyError);
      toast.success("Person added", `${name.trim()} is on your Contacts page.`);
      reset();
      setOpen(false);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button
        variant="primary"
        icon={<UserPlus className="size-4" aria-hidden />}
        onClick={() => setOpen(true)}
      >
        Add person
      </Button>

      <Modal
        open={open}
        onClose={close}
        title="Add a person"
        width="38.75rem"
        footer={
          <>
            <Button variant="ghost" onClick={close} disabled={pending}>
              Cancel
            </Button>
            <Button variant="primary" onClick={submit} disabled={pending}>
              {pending ? "Adding" : "Add person"}
            </Button>
          </>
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
          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}
        </div>
      </Modal>

      <Modal
        open={duplicate !== null}
        onClose={() => setDuplicate(null)}
        title="This person is already on your list"
        purpose="info"
        footer={
          <>
            <Button variant="ghost" onClick={() => setDuplicate(null)}>
              Close
            </Button>
            {duplicate ? (
              <Button
                variant="primary"
                href={
                  duplicate.lifecycle === "won"
                    ? `/contacts/${duplicate.id}`
                    : `/leads/${duplicate.id}`
                }
                onClick={() => setDuplicate(null)}
              >
                Open the record
              </Button>
            ) : null}
          </>
        }
      >
        <p className="text-sm text-ink">
          {duplicate?.name}, {duplicate ? leadStateLabel(duplicate.lifecycle) : ""}
        </p>
        <p className="mt-2 text-sm text-muted">
          Add a note on their record, so the history stays in one place.
        </p>
      </Modal>
    </>
  );
}
