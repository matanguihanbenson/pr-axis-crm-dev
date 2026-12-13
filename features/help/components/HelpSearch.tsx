"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useDeferredValue, useState } from "react";
import { SearchField } from "@/components/shared/SearchField";
import type { HelpTopic } from "@/lib/guides-content";
import {
  closestTopics,
  queryTerms,
  searchHelp,
  snippet,
  splitHighlight,
  type HelpSearchEntry,
} from "../search";

function Highlighted({ text, terms }: { text: string; terms: string[] }) {
  return (
    <>
      {splitHighlight(text, terms).map((part, index) =>
        part.match ? (
          <mark key={index} className="rounded bg-warn/30 px-0.5 text-ink">
            {part.text}
          </mark>
        ) : (
          <span key={index}>{part.text}</span>
        ),
      )}
    </>
  );
}

/**
 * Results filter as the reader types. The field keeps up with the typing
 * because the query is deferred, and the arrow keys move a highlight that the
 * Enter key follows. Nothing here navigates until the reader chooses.
 */
export function HelpSearch({
  entries,
  topics,
  topicHashPrefix = "/support/guides",
  onNavigate,
}: {
  entries: HelpSearchEntry[];
  topics?: readonly HelpTopic[];
  topicHashPrefix?: string;
  onNavigate?: () => void;
}) {
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const deferred = useDeferredValue(query);
  const router = useRouter();

  const terms = queryTerms(deferred);
  const results = searchHelp(entries, deferred);
  const isOpen = deferred.trim().length > 0;
  const shown = results.slice(0, 8);

  return (
    <div
      onKeyDown={(event) => {
        if (!isOpen || shown.length === 0) return;
        if (event.key === "ArrowDown") {
          event.preventDefault();
          setActive((current) => (current + 1) % shown.length);
        } else if (event.key === "ArrowUp") {
          event.preventDefault();
          setActive((current) => (current - 1 + shown.length) % shown.length);
        } else if (event.key === "Enter") {
          const target = shown[active];
          if (target) {
            event.preventDefault();
            onNavigate?.();
            router.push(target.href);
          }
        } else if (event.key === "Escape") {
          setQuery("");
        }
      }}
    >
      <SearchField
        label="Search the help page"
        showLabel
        value={query}
        onChange={(value) => {
          setQuery(value);
          setActive(0);
        }}
        placeholder="Search a topic, for example a missed call or a booking"
      />

      <p aria-live="polite" className="sr-only">
        {isOpen ? `${results.length} help articles found` : ""}
      </p>

      {isOpen ? (
        <div className="mt-2 rounded-card border border-hairline bg-surface p-2">
          {shown.length === 0 ? (
            <div className="p-2">
              <p className="text-sm text-ink">No article matches &quot;{deferred.trim()}&quot;.</p>
              <p className="mt-1 text-xs text-muted">Try one of these topics:</p>
              <ul className="mt-1">
                {closestTopics(deferred, 3, topics).map((topic) => (
                  <li key={topic.id}>
                    <Link
                      href={`${topicHashPrefix}#topic-${topic.id}`}
                      onClick={onNavigate}
                      className="flex min-h-11 items-center rounded-control px-1 text-sm text-accent hover:underline min-[56.25rem]:min-h-0"
                    >
                      {topic.title}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          ) : (
            <ul className="space-y-1" aria-label="Search results">
              {shown.map((result, index) => (
                <li key={result.href}>
                  <Link
                    href={result.href}
                    onClick={onNavigate}
                    onMouseEnter={() => setActive(index)}
                    className={
                      index === active
                        ? "block rounded-control bg-raised px-2 py-2"
                        : "block rounded-control px-2 py-2 hover:bg-raised"
                    }
                  >
                    <span className="block text-sm text-ink">
                      <Highlighted text={result.title} terms={terms} />
                    </span>
                    <span className="mt-0.5 block text-xs text-muted">
                      {result.topicTitle} / {result.sectionTitle}
                    </span>
                    <span className="mt-0.5 block text-xs text-muted">
                      <Highlighted text={snippet(result.body, terms)} terms={terms} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </div>
  );
}
