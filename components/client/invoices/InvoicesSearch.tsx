"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { SearchField } from "@/components/shared/SearchField";
import { Button } from "@/components/ui/Button";
import { invoiceListHref } from "@/lib/invoice-list";

export function InvoicesSearch({
  query,
  state,
  companyId,
  contactId,
  range,
  filter,
}: {
  query: string;
  state: string;
  companyId?: string;
  contactId?: string;
  range?: string;
  filter?: string;
}) {
  const router = useRouter();
  const [search, setSearch] = useState(query);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function go(nextQuery: string) {
    router.replace(
      invoiceListHref({ query: nextQuery, state, companyId, contactId, range, filter }),
      { scroll: false },
    );
  }

  function changeSearch(value: string) {
    setSearch(value);
    if (timer.current) clearTimeout(timer.current);
    if (!value.trim()) {
      timer.current = null;
      go("");
      return;
    }
    timer.current = setTimeout(() => {
      timer.current = null;
      go(value);
    }, 250);
  }

  function clearSearch() {
    if (timer.current) {
      clearTimeout(timer.current);
      timer.current = null;
    }
    setSearch("");
    go("");
  }

  return (
    <div className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-end">
      <SearchField
        label="Search invoices"
        showLabel
        value={search}
        onChange={changeSearch}
        placeholder="Invoice number or customer name"
        className="min-w-0 sm:w-80"
      />
      {search.trim() ? (
        <Button variant="ghost" size="sm" onClick={clearSearch} className="min-h-11">
          Clear search
        </Button>
      ) : null}
    </div>
  );
}
