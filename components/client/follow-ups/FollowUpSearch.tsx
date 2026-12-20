"use client";

import { useState } from "react";
import Link from "next/link";
import { useFilterUrl } from "@/components/shared/useFilterUrl";
import { SearchField } from "@/components/shared/SearchField";
import { Button } from "@/components/ui/Button";

/** The search writes straight to the address, so a refresh keeps it. */
export function FollowUpSearch({ initial }: { initial: string }) {
  const setFilter = useFilterUrl();
  const [term, setTerm] = useState(initial);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFilter({ q: term.trim() || null });
  }

  return (
    <form role="search" onSubmit={submit} className="flex min-w-0 items-end gap-2">
      <SearchField
        label="Search follow-ups"
        placeholder="Task, person or company"
        value={term}
        onChange={setTerm}
        size="sm"
        className="min-w-0 flex-1 sm:w-64"
      />
      <Button type="submit" size="sm" variant="secondary">
        Search
      </Button>
    </form>
  );
}
