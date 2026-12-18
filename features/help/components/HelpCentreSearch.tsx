"use client";

import Link from "next/link";
import { useDeferredValue, useState, type ReactNode } from "react";
import { SearchField } from "@/components/shared/SearchField";
import { TOPICS } from "@/lib/guides-content";
import {
  HELP_SEARCH_ENTRIES,
  queryTerms,
  searchHelp,
  snippet,
} from "../search";

/**
 * The search at the top of the help centre. It filters the local article index
 * as the reader types, so it never calls the server. With an empty box the
 * topic list passed from the page stays in place.
 */
export function HelpCentreSearch({ children }: { children: ReactNode }) {
  const [query, setQuery] = useState("");
  const deferred = useDeferredValue(query);
  const trimmed = deferred.trim();
  const terms = queryTerms(deferred);
  const results = trimmed.length > 0 ? searchHelp(HELP_SEARCH_ENTRIES, deferred) : [];

  const byTopic = new Map<string, typeof results>();
  for (const result of results) {
    const topicId = result.path.split("/")[0] ?? "";
    const items = byTopic.get(topicId) ?? [];
    items.push(result);
    byTopic.set(topicId, items);
  }

  const topicGroups = TOPICS.flatMap((topic) => {
    const items = byTopic.get(topic.id);
    return items && items.length > 0 ? [{ topic, items }] : [];
  });

  return (
    <section aria-label="Search help articles" className="max-w-[68ch] space-y-4">
      <SearchField
        label="Search the help page"
        showLabel
        value={query}
        onChange={setQuery}
        placeholder="Search articles by title or word"
        className="max-w-xl"
      />

      <p aria-live="polite" className="sr-only">
        {trimmed.length > 0 ? `${results.length} help articles found` : ""}
      </p>

      {trimmed.length === 0 ? (
        children
      ) : results.length === 0 ? (
        <p className="text-sm text-muted">No articles match that search.</p>
      ) : (
        <div className="grid gap-4">
          {topicGroups.map(({ topic, items }) => (
            <section key={topic.id} aria-labelledby={`search-topic-${topic.id}`} className="min-w-0">
              <h2
                id={`search-topic-${topic.id}`}
                className="text-sm font-semibold text-ink"
              >
                {topic.title}
              </h2>
              <ul className="mt-2 divide-y divide-hairline overflow-hidden rounded-card border border-hairline bg-surface">
                {items.map((item) => (
                  <li key={item.href} className="min-w-0">
                    <Link
                      href={item.href}
                      className="block min-h-11 rounded-control px-3 py-3 hover:bg-raised"
                    >
                      <span className="block break-words text-sm font-medium text-ink">
                        {item.title}
                      </span>
                      <span className="mt-0.5 block text-xs text-muted">
                        {item.sectionTitle}
                      </span>
                      <span className="mt-0.5 block break-words text-xs text-muted">
                        {snippet(item.body, terms)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
