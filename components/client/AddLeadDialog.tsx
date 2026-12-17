"use client";

import { PhoneInput } from "@/components/ui/PhoneInput";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { createLeadAction } from "@/app/(client)/leads/actions";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input, Select, Textarea } from "@/components/ui/Input";
import { LEAD_NOT_ADDED, leadAddOutcome, leadFieldErrors, leadStateLabel } from "@/lib/leads";

type Duplicate = { id: string; name: string; lifecycle: string };

/** The Add lead panel from spec 2.2. A match opens the one duplicate dialog. */
export function AddLeadDialog({
  sources: choices,
  triggerVariant = "primary",
  triggerClassName,
  defaultOpen = false,
  closeHref,
}: {
  sources: Array<{ key: string; label: string } | { value: string; label: string }>;
  triggerVariant?: "primary" | "secondary" | "ghost";
  triggerClassName?: string;
  defaultOpen?: boolean;
  closeHref?: string;
}) {
  const sources = choices.map((row) => "key" in row ? { value: row.key, label: row.label } : row);
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [company, setCompany] = useState("");
  // A lead typed here is added by hand, whatever order the source list has.
  const defaultSource = sources.some((item) => item.value === "manual")
    ? "manual"
    : (sources[0]?.value ?? "manual");
  const [source, setSource] = useState(defaultSource);
  const [notes, setNotes] = useState("");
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
    setCompany("");
    setNotes("");
    setSource(defaultSource);
    setError(null);
    setFields({});
    setDuplicate(null);
  }

  /** The panel refuses a field beside itself, before the server sees it. */
  function checkFields() {
    const next = leadFieldErrors({ name, phone, email });
    setFields(next);
    return Object.keys(next).length === 0;
  }

  function close() {
    reset();
    setOpen(false);
    if (closeHref) router.replace(closeHref);
  }

  async function submit() {
    setError(null);
    if (!checkFields()) return;
    setPending(true);
    try {
      const outcome = leadAddOutcome(
        await createLeadAction({ name, phone, email, company, source, notes }),
      );
      // The panel closes on a made lead and on nothing else. Every refusal is a
      // sentence beside the field, so a press never looks like it worked.
      if (outcome.status === "duplicate" && outcome.duplicate) {
        setDuplicate(outcome.duplicate);
        return;
      }
      if (outcome.status !== "created") {
        setError(outcome.message);
        toast.error("Not saved", outcome.message);
        return;
      }
      toast.success("Lead added", outcome.message);
      reset();
      setOpen(false);
      if (closeHref) router.replace(closeHref);
      router.refresh();
    } catch {
      setError(LEAD_NOT_ADDED);
      toast.error("Not saved", LEAD_NOT_ADDED);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button
        variant={triggerVariant}
        className={triggerClassName}
        icon={<Plus className="size-4" aria-hidden />}
        onClick={() => setOpen(true)}
      >
        Add lead
      </Button>

      <Modal
        open={open}
        onClose={close}
        title="Add a lead"
        width="38.75rem"
        footer={
          <>
            <Button variant="ghost" onClick={close} disabled={pending}>
              Cancel
            </Button>
            <Button variant="primary" onClick={submit} disabled={pending}>
              {pending ? "Adding" : "Add lead"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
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
            <PhoneInput
              label="Phone"
              value={phone}
              onChange={phoneValue => {
                setPhone(phoneValue);
                if (fields.phone) setFields((current) => ({ ...current, phone: undefined }));
              }}
              error={fields.phone}
              maxLength={40}
              required
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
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
            <Input
              label="Company"
              value={company}
              onChange={(event) => setCompany(event.target.value)}
              maxLength={120}
            />
          </div>
          <Select
            label="Source"
            value={source}
            options={sources.length > 0 ? sources : [{ value: "manual", label: "Added by hand" }]}
            onChange={setSource}
          />
          <Textarea
            label="Notes"
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            maxLength={2000}
          />
          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}
          <p className="text-xs text-muted">
            We check the phone and the email first, so you do not make a second record for the
            same person.
          </p>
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
                href={`/leads/${duplicate.id}`}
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
