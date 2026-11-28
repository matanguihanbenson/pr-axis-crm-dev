"use client";

import { useState, useTransition } from "react";
import { searchContactsForAdmin } from "@/app/(admin)/admin/clients/actions";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import type { ContactPick } from "@/lib/contact-import";
import { toastFailed } from "@/lib/toast";
import { useToast } from "@/components/shared/useToast";

/**
 * One contact search used by merge, export and delete, so all three pick a
 * contact the same way.
 */
export function ContactPicker({
  tenantId,
  label,
  selected,
  onSelect,
}: {
  tenantId: string;
  label: string;
  selected: ContactPick | null;
  onSelect: (contact: ContactPick | null) => void;
}) {
  const toast = useToast();
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<ContactPick[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function search() {
    startTransition(async () => {
      setError(null);
      const found = await searchContactsForAdmin(tenantId, term);
      if (found.error) {
        setError(found.error);
        toast.show(toastFailed("search the contacts", found.error));
        return;
      }
      setResults(found.contacts);
    });
  }

  if (selected) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-hairline px-3 py-2">
        <div className="min-w-0">
          <p className="text-sm text-ink">{selected.name}</p>
          <p className="text-xs text-muted">
            {[selected.email, selected.phone].filter(Boolean).join(" · ") || "No email or phone"}
          </p>
        </div>
        <Button variant="ghost" size="sm" onClick={() => onSelect(null)}>
          Change
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <Input
          label={label}
          className="min-w-48 flex-1"
          placeholder="Search by name, email, or phone"
          value={term}
          onChange={(event) => setTerm(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") {
              event.preventDefault();
              search();
            }
          }}
        />
        <Button variant="secondary" disabled={pending} onClick={search}>
          Search
        </Button>
      </div>

      {error ? (
        <p role="alert" className="text-xs text-danger">
          {error}
        </p>
      ) : null}

      {results.length > 0 ? (
        <ul className="max-h-48 space-y-1 overflow-y-auto">
          {results.map((contact) => (
            <li key={contact.id}>
              <button
                type="button"
                onClick={() => {
                  onSelect(contact);
                  setResults([]);
                }}
                className="w-full rounded-control border border-hairline px-3 py-2 text-left hover:bg-raised"
              >
                <span className="block text-sm text-ink">{contact.name}</span>
                <span className="block text-xs text-muted">
                  {[contact.email, contact.phone].filter(Boolean).join(" · ") || "No email or phone"}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
