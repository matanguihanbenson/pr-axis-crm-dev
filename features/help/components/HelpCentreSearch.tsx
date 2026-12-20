"use client";

import { useDeferredValue, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { SearchField } from "@/components/shared/SearchField";
import { getArticleByPath } from "@/lib/guides-content";
import {
  HELP_SEARCH_ENTRIES,
  articleCountLabel,
  queryTerms,
  searchHelp,
  snippet,
  type HelpSearchEntry,
} from "../search";
import { HelpArticleBody } from "./HelpArticleBody";

/**
 * The search at the top of the help centre. It filters the local article index
 * as the reader types, so it never calls the server. Each result opens in place
 * with a native disclosure, and an empty box leaves the normal list in place.
 */
export function HelpCentreSearch({ children }: { children: ReactNode }) {
  const [query, setQuery] = useState("");
  return (
    <HelpCentreSearchView query={query} onQueryChange={setQuery}>
      {children}
    </HelpCentreSearchView>
  );
}

/**
 * The visible search state, kept separate so the render can be tested without
 * a browser. It reads the client article index only and never opens a route.
 */
export function HelpCentreSearchView({
  query,
  onQueryChange,
  entries = HELP_SEARCH_ENTRIES,
  children,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  entries?: HelpSearchEntry[];
  children: ReactNode;
}) {
  const deferred = useDeferredValue(query);
  const trimmed = deferred.trim();
  const terms = queryTerms(deferred);
  const results = trimmed.length > 0 ? searchHelp(entries, deferred) : [];
  const rows = results.flatMap((item) => {
    const article = getArticleByPath(item.path);
    return article ? [{ item, article }] : [];
  });

  return (
    <section aria-label="Search help articles" className="w-full min-w-0 space-y-4">
      <SearchField
        label="Search help articles"
        showLabel
        value={query}
        onChange={onQueryChange}
        placeholder="Search by title or word"
        className="w-full"
        controlClassName="min-h-11"
      />

      {trimmed.length === 0 ? (
        children
      ) : rows.length === 0 ? (
        <p role="status" aria-live="polite" className="text-sm text-muted">
          No article matches that word.
        </p>
      ) : (
        <div className="space-y-3">
          <p role="status" aria-live="polite" className="text-sm tabular-nums text-muted">
            {articleCountLabel(rows.length)}
          </p>
          <ul
            aria-label="Search results"
            className="divide-y divide-hairline overflow-hidden rounded-card border border-hairline bg-surface"
          >
            {rows.map(({ item, article }) => {
              const idPrefix = `help-result-${article.topic}-${article.slug}`;
              return (
                <li key={item.href} className="min-w-0">
                  <details className="group">
                    <summary className="flex min-h-11 cursor-pointer list-none items-start justify-between gap-3 rounded-control px-3 py-3 hover:bg-raised focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-accent [&::-webkit-details-marker]:hidden">
                      <span className="min-w-0">
                        <span className="block break-words text-sm font-medium text-ink">
                          {item.title}
                        </span>
                        <span className="mt-0.5 block text-xs text-muted">
                          {item.sectionTitle}
                        </span>
                        <span className="mt-0.5 block break-words text-xs text-muted">
                          {snippet(item.body, terms)}
                        </span>
                      </span>
                      <ChevronDown
                        className="mt-0.5 size-4 shrink-0 text-muted transition-transform group-open:rotate-180"
                        aria-hidden
                      />
                    </summary>
                    <div className="border-t border-hairline px-3 pb-4">
                      <HelpArticleBody article={article} idPrefix={idPrefix} />
                    </div>
                  </details>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </section>
  );
}
