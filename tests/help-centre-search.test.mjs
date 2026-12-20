import { test } from "bun:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ADMIN_ARTICLES } from "@/lib/admin-guides-content";
import { ARTICLES } from "@/lib/guides-content";
import {
  HelpCentreSearch,
  HelpCentreSearchView,
} from "@/features/help/components/HelpCentreSearch";
import {
  HELP_SEARCH_ENTRIES,
  articleCountLabel,
  buildSearchEntries,
  searchHelp,
} from "@/features/help/search";

/**
 * The help centre search: one full-width field filters the article index in
 * the browser, shows a visible count, opens each result in place without a
 * route, and leaves the normal topic list in place when the box is empty.
 */

const NORMAL_LIST = createElement(
  "ul",
  null,
  createElement("li", null, "Normal help topic list"),
);

function renderSearch(query) {
  return renderToStaticMarkup(
    createElement(
      HelpCentreSearchView,
      { query, onQueryChange: () => {}, children: NORMAL_LIST },
    ),
  );
}

test("the search box is full width, labelled and has a 44 px target", () => {
  const html = renderToStaticMarkup(
    createElement(HelpCentreSearch, null, NORMAL_LIST),
  );
  assert.ok(html.includes('aria-label="Search help articles"'));
  assert.ok(html.includes("Search help articles"));
  assert.match(html, /w-full/);
  assert.match(html, /min-h-11/);
  assert.ok(html.includes("Normal help topic list"));
});

test("search matches an article title and a heading, and the result shows title and section", () => {
  const titleResults = searchHelp(HELP_SEARCH_ENTRIES, "The Invoices page");
  assert.equal(titleResults[0]?.path, "calendar-reviews/invoices-page");
  assert.equal(titleResults[0]?.title, "The Invoices page");
  assert.equal(titleResults[0]?.sectionTitle, "Invoices");

  const headingResults = searchHelp(HELP_SEARCH_ENTRIES, "What each one does");
  assert.ok(
    headingResults.some((result) => result.path === "leads/tabs-filters-and-search"),
    "the article steps heading is searchable",
  );

  const html = renderSearch("The Invoices page");
  assert.match(html, /<details/);
  const summary = html.match(
    /<summary[^>]*>[\s\S]*?The Invoices page[\s\S]*?<\/summary>/,
  )?.[0];
  assert.ok(summary, "the matching article has an inline summary");
  assert.ok(summary.includes("Invoices"), "the summary names the section");
  assert.equal(summary.includes("<a "), false, "opening a result does not use a route");
  assert.equal(summary.includes("href="), false);
});

test("search matches body text and ignores letter case", () => {
  const lower = searchHelp(HELP_SEARCH_ENTRIES, "duplicate");
  const upper = searchHelp(HELP_SEARCH_ENTRIES, "DUPLICATE");
  assert.ok(lower.length > 0);
  assert.deepEqual(
    upper.map((result) => result.href),
    lower.map((result) => result.href),
  );
  assert.ok(lower.some((result) => result.path === "account/email-templates"));

  const html = renderSearch("DUPLICATE");
  assert.ok(html.includes("Write an email template"));
  assert.ok(html.includes("Your business"));
});

test("the count line names the number of matching articles", () => {
  assert.equal(articleCountLabel(1), "1 article");
  assert.equal(articleCountLabel(4), "4 articles");

  const single = renderSearch("duplicate");
  assert.ok(single.includes(">1 article<"));
  assert.equal(single.includes(">1 articles<"), false);

  const multiple = renderSearch("snooze");
  const count = searchHelp(HELP_SEARCH_ENTRIES, "snooze").length;
  assert.ok(count > 1);
  assert.ok(multiple.includes(`>${count} articles<`));
});

test("the empty box shows the normal topic list, and no match shows the plain line", () => {
  const blank = renderSearch("");
  assert.ok(blank.includes("Normal help topic list"));
  assert.equal(blank.includes("No article matches that word."), false);
  assert.equal(blank.includes('aria-label="Search results"'), false);

  const noMatch = renderSearch("Offboarded");
  assert.ok(noMatch.includes("No article matches that word."));
  assert.equal(noMatch.includes("Normal help topic list"), false);
  assert.equal(noMatch.includes("<details"), false);
});

test("the index contains only client help, never admin or another business's content", () => {
  assert.equal(HELP_SEARCH_ENTRIES.length, ARTICLES.length);
  assert.equal(buildSearchEntries().length, ARTICLES.length);

  const clientPaths = new Set(ARTICLES.map((article) => `${article.topic}/${article.slug}`));
  const adminPaths = new Set(ADMIN_ARTICLES.map((article) => `${article.topic}/${article.slug}`));
  for (const entry of HELP_SEARCH_ENTRIES) {
    assert.ok(entry.href.startsWith("/support/guides/"));
    assert.ok(clientPaths.has(entry.path));
    assert.equal(adminPaths.has(entry.path), false);
  }

  const adminOnly = ADMIN_ARTICLES.find((article) => article.slug === "the-client-list");
  assert.ok(
    adminOnly?.steps.some((step) => `${step.text} ${step.see ?? ""}`.includes("Offboarded")),
  );
  assert.equal(searchHelp(HELP_SEARCH_ENTRIES, "Offboarded").length, 0);
  assert.equal(renderSearch("Offboarded").includes("<details"), false);
});
