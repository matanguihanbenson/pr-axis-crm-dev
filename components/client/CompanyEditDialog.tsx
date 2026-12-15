"use client";

import { PhoneInput } from "@/components/ui/PhoneInput";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil } from "lucide-react";
import { updateCompanyAction } from "@/app/(client)/companies/actions";
import { FieldInputs } from "@/components/client/fields/FieldInputs";
import { Modal } from "@/components/shared/Modal";
import { useToast } from "@/components/shared/useToast";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { fieldInputValues, type FieldWithValue } from "@/lib/fields-words";

/** The one company editor. The company page owns the press and the fields. */
export function CompanyEditDialog({
  company,
  fields = [],
  currency = null,
  open: controlledOpen,
  onOpenChange,
}: {
  company: {
    id: string;
    name: string;
    phone: string | null;
    email: string | null;
    website: string | null;
  };
  fields?: FieldWithValue[];
  currency?: string | null;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const [internalOpen, setInternalOpen] = useState(false);
  const open = controlledOpen ?? internalOpen;
  const setOpen = onOpenChange ?? setInternalOpen;
  const hasExternalTrigger = controlledOpen !== undefined || onOpenChange !== undefined;
  const [form, setForm] = useState({
    name: company.name,
    phone: company.phone ?? "",
    email: company.email ?? "",
    website: company.website ?? "",
  });
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [fieldValues, setFieldValues] = useState<Record<string, string>>(() =>
    fieldInputValues(fields),
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  function close() {
    if (pending) return;
    setOpen(false);
    setError(null);
    setFieldErrors({});
    setFieldValues(fieldInputValues(fields));
    setForm({
      name: company.name,
      phone: company.phone ?? "",
      email: company.email ?? "",
      website: company.website ?? "",
    });
  }

  async function save() {
    setError(null);
    if (!form.name.trim()) {
      setFieldErrors({ name: "Add a company name." });
      return;
    }
    setPending(true);
    try {
      const result = await updateCompanyAction(company.id, { ...form, fields: fieldValues });
      if (result.fields) {
        setFieldErrors(result.fields);
        return;
      }
      if (result.error) {
        setError(result.error);
        toast.error("Not saved", result.error);
        return;
      }
      toast.success("Company saved", `${form.name.trim()} was saved.`);
      setOpen(false);
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      {hasExternalTrigger ? null : (
        <Button variant="secondary" icon={<Pencil className="size-4" aria-hidden />} onClick={() => setOpen(true)}>
          Edit
        </Button>
      )}

      <Modal
        open={open}
        onClose={close}
        title="Edit company"
        width="38.75rem"
        footer={
          <>
            <Button variant="ghost" onClick={close} disabled={pending}>
              Cancel
            </Button>
            <Button variant="primary" onClick={save} disabled={pending}>
              {pending ? "Saving" : "Save company"}
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <Input
            label="Company name"
            value={form.name}
            error={fieldErrors.name}
            maxLength={120}
            required
            onChange={(event) => {
              setForm((current) => ({ ...current, name: event.target.value }));
              if (fieldErrors.name) setFieldErrors((current) => ({ ...current, name: "" }));
            }}
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <PhoneInput
              label="Phone"
              value={form.phone}
              maxLength={40}
              onChange={(phone) =>
                setForm((current) => ({ ...current, phone }))
              }
            />
            <Input
              label="Email"
              type="email"
              value={form.email}
              error={fieldErrors.email}
              maxLength={200}
              onChange={(event) => {
                setForm((current) => ({ ...current, email: event.target.value }));
                if (fieldErrors.email) setFieldErrors((current) => ({ ...current, email: "" }));
              }}
            />
          </div>
          <Input
            label="Website"
            value={form.website}
            maxLength={200}
            onChange={(event) =>
              setForm((current) => ({ ...current, website: event.target.value }))
            }
          />
          <FieldInputs
            fields={fields}
            values={fieldValues}
            onChange={(fieldId, value) =>
              setFieldValues((current) => ({ ...current, [fieldId]: value }))
            }
            currency={currency}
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
