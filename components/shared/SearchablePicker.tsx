"use client";

import { useEffect, useState, type ReactNode } from "react";
import { DropdownMenu } from "@astryxdesign/core/DropdownMenu";
import { SearchField } from "./SearchField";

type Option = { id: string; label: string; description?: string };

export function SearchablePicker<T extends Option>({
  label, value, placeholder, load, onSelect, hint, footer, emptyOption,
}: {
  label: string;
  value: T | null;
  placeholder: string;
  load: (query: string) => Promise<{ options?: T[]; error?: string }>;
  onSelect: (value: T) => void;
  hint?: string;
  footer?: (close: () => void) => ReactNode;
  emptyOption?: T;
}) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [result, setResult] = useState<{ query: string; options?: T[]; error?: string }>();

  function changeOpen(next: boolean) {
    setOpen(next);
    setSearch("");
    setResult(undefined);
  }

  useEffect(() => {
    if (!open) return;
    let current = true;
    // Coalesce typing into one lookup and ignore responses for superseded text.
    const request = window.setTimeout(async () => {
      try {
        const response = await load(search);
        if (current) setResult({ query: search, ...response });
      } catch {
        if (current) setResult({ query: search, error: "Results could not load. Reopen the list and try again." });
      }
    }, search ? 200 : 0);
    return () => {
      current = false;
      window.clearTimeout(request);
    };
  }, [load, open, search]);

  const visible = result?.query === search ? result : undefined;
  const options = visible?.options ?? [];
  const rows = !search && emptyOption ? [emptyOption, ...options] : options;
  const display = value?.label ?? placeholder;

  return (
    <fieldset className="min-w-0">
      <legend className="mb-1 text-sm font-medium text-ink">{label}</legend>
      <DropdownMenu
        isMenuOpen={open}
        onOpenChange={changeOpen}
        button={{
          label: display,
          "aria-label": `${label}: ${display}`,
          type: "button",
          size: "sm",
          width: "100%",
          className: "justify-between",
        }}
        header={
          <SearchField
            label={`Search ${label.toLowerCase()}`}
            placeholder={`Search ${label.toLowerCase()}`}
            size="sm"
            value={search}
            onChange={next => setSearch(next.slice(0, 120))}
          />
        }
        items={rows.length ? rows.map(row => ({
          id: row.id || "none",
          label: row.label,
          endContent: row.description && (
            <span className="max-w-24 truncate text-xs text-muted" title={row.description}>
              {row.description}
            </span>
          ),
          // The menu closes on the chosen row, so the choice shows on the field
          // at once. A press that only set the value left the list open.
          onClick: () => {
            onSelect(row);
            changeOpen(false);
          },
        })) : [{
          id: "lookup-status",
          label: visible ? (visible.error ?? "No matches found") : "Loading results",
          isDisabled: true,
        }]}
        footer={footer && (
          <section className="border-t border-hairline pt-1">
            {footer(() => changeOpen(false))}
          </section>
        )}
      />
      {hint && <p className="mt-1 text-xs text-muted">{hint}</p>}
    </fieldset>
  );
}
