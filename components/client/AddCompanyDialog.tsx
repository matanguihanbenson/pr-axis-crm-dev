"use client";

import { PhoneInput } from "@/components/ui/PhoneInput";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Building2 } from "lucide-react";
import { createCompanyAction } from "@/app/(client)/pipeline/actions";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";

/** Add company: the same panel shape as Add contact, backed by the pipeline action. */
export function AddCompanyDialog({
  defaultOpen = false,
  closeHref,
}: {
  defaultOpen?: boolean;
  closeHref?: string;
} = {}) {
  const router = useRouter();
  const toast = useToast();
  const [open, setOpen] = useState(defaultOpen);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [website, setWebsite] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<{ name?: string; email?: string }>({});
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (defaultOpen) setOpen(true);
  }, [defaultOpen]);

  function reset() {
    setName("");
    setPhone("");
    setEmail("");
    setWebsite("");
    setError(null);
    setFieldErrors({});
  }

  function close() {
    if (pending) return;
    reset();
    setOpen(false);
    if (closeHref) router.replace(closeHref);
  }

  async function submit() {
    setError(null);
    const nextErrors: { name?: string; email?: string } = {};
    if (!name.trim()) nextErrors.name = "Add a company name.";
    const nextEmail = email.trim();
    if (nextEmail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) {
      nextErrors.email = "Add a valid email address.";
    }
    setFieldErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) return;

    setPending(true);
    try {
      const result = await createCompanyAction({
        name: name.trim(),
        phone: phone.trim() || null,
        email: nextEmail || null,
        website: website.trim() || null,
        notes: null,
      });
      if (result.error) {
        setError(result.error);
        toast.error("Not saved", result.error);
        return;
      }
      toast.success("Company added", `${name.trim()} is on your Companies page.`);
      reset();
      setOpen(false);
      if (closeHref) router.replace(closeHref);
      router.refresh();
    } catch {
      const message = "The company could not be saved. Try again.";
      setError(message);
      toast.error("Not saved", message);
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Button
        variant="primary"
        icon={<Building2 className="size-4" aria-hidden />}
        onClick={() => setOpen(true)}
      >
        Add company
      </Button>

      <Modal
        open={open}
        onClose={close}
        title="Add company"
        description="A business behind your people and deals."
        width="38.75rem"
        footer={
          <>
            <Button variant="ghost" onClick={close} disabled={pending}>
              Cancel
            </Button>
            <Button variant="primary" onClick={submit} disabled={pending}>
              {pending ? "Adding" : "Add company"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Company name"
            value={name}
            error={fieldErrors.name}
            maxLength={120}
            required
            onChange={(event) => {
              setName(event.target.value);
              if (fieldErrors.name) setFieldErrors((current) => ({ ...current, name: "" }));
            }}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <PhoneInput
              label="Phone"
              value={phone}
              maxLength={40}
              onChange={(value) => setPhone(value)}
            />
            <Input
              label="Email"
              type="email"
              value={email}
              error={fieldErrors.email}
              maxLength={200}
              onChange={(event) => {
                setEmail(event.target.value);
                if (fieldErrors.email) setFieldErrors((current) => ({ ...current, email: "" }));
              }}
            />
          </div>
          <Input
            label="Website"
            value={website}
            maxLength={200}
            onChange={(event) => setWebsite(event.target.value)}
          />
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
