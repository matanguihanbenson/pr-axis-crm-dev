"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { SearchField } from "@/components/shared/SearchField";
import { Button } from "@/components/ui/Button";
import { quoteListHref, type QuoteOrder } from "@/lib/quote-list";

export function QuotesSearch({
  query,
  status,
  companyId,
  contactId,
  order,
}: {
  query: string;
  status: string;
  companyId?: string;
  contactId?: string;
  order?: QuoteOrder;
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
      quoteListHref({ query: nextQuery, status, companyId, contactId, order }),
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
        label="Search quotes"
        showLabel
        value={search}
        onChange={changeSearch}
        placeholder="Quote number, title or contact name"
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
