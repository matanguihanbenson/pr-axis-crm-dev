"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Input";
import { useToast } from "@/components/shared/useToast";
import { createCompanyAction, setContactCompanyAction } from "@/app/(client)/pipeline/actions";
import type { Company } from "@/lib/db/types";
import { toastFailed } from "@/lib/toast";

/**
 * A contact belongs to at most one company. It is created, picked or unlinked
 * here because the contact is where the link is used; every card for this
 * person shows the change at once.
 */
export function ContactCompanyCard({
  contactId,
  company,
  companies,
}: {
  contactId: string;
  company: Pick<Company, "id" | "name"> | null;
  companies: Company[];
}) {
  const router = useRouter();
  const toast = useToast();
  const [editing, setEditing] = useState(false);
  const [selected, setSelected] = useState(company?.id ?? "");
  const [newName, setNewName] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setPending(true);
    setError(null);
    try {
      let companyId = selected;
      if (newName.trim()) {
        const created = await createCompanyAction({ name: newName });
        if (created.error || !created.company) {
          setError(created.error ?? "The company could not be saved.");
          return;
        }
        companyId = created.company.id;
      }
      const result = await setContactCompanyAction(contactId, companyId || null);
      if (result.error) {
        setError(result.error);
        toast.show(toastFailed("save the company", result.error));
        return;
      }
      toast.success(
        "Company saved",
        companyId ? "The contact and its cards show this company." : "The company was unlinked.",
      );
      setEditing(false);
      setNewName("");
      router.refresh();
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="rounded-card border border-hairline bg-surface px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs text-muted">Company</p>
        <Button size="sm" variant="ghost" onClick={() => setEditing((current) => !current)}>
          {editing ? "Close" : "Edit"}
        </Button>
      </div>
      <p className="mt-0.5 text-sm text-ink">{company?.name ?? "No company"}</p>

      {editing ? (
        <div className="mt-2 space-y-2 border-t border-hairline pt-2">
          <Select
            label="Company"
            hasSearch
            options={[
              { value: "", label: "No company" },
              ...companies.map((row) => ({ value: row.id, label: row.name })),
            ]}
            value={selected}
            onChange={setSelected}
          />
          <Input
            label="Or a new company"
            value={newName}
            onChange={(event) => setNewName(event.target.value)}
            placeholder="Business name"
            hint="A company of the same name is reused."
          />
          {error ? (
            <p role="alert" className="text-xs text-danger">
              {error}
            </p>
          ) : null}
          <div className="flex justify-end">
            <Button size="sm" variant="primary" onClick={save} disabled={pending}>
              {pending ? "Saving" : "Save company"}
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}
