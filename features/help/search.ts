import {
  ARTICLES,
  TOPICS,
  articleHref,
  articlePath,
  type HelpTopic,
} from "@/lib/guides-content";

export type HelpSearchEntry = {
  href: string;
  path: string;
  title: string;
  topicTitle: string;
  sectionTitle: string;
  body: string;
  /** The words in the title, topic and body, used for whole-word matching. */
  words: string[];
};

const WORD = /[^a-z0-9$]+/;

function wordsOf(text: string): string[] {
  return text.split(WORD).filter(Boolean);
}

/**
 * The index is built once from every article, so search never reads a page.
 * The article headings, the callout heading and the body are all searchable.
 */
export function buildSearchEntries(): HelpSearchEntry[] {
  return ARTICLES.map((article) => {
    const topic = TOPICS.find((entry) => entry.id === article.topic);
    const body = [
      article.section,
      article.stepsTitle ?? "",
      article.answer,
      ...article.steps.map((step) => (step.see ? `${step.text} ${step.see}` : step.text)),
      ...article.ifThisDoesNotWork,
      article.whatHappensNext,
      article.notBuilt ?? "",
    ]
      .join(" ")
      .replace(/\*\*/g, "")
      .replace(/\[\[|\]\]/g, " ");
    const title = article.title;
    const topicTitle = topic?.title ?? article.topic;
    return {
      href: articleHref(article),
      path: articlePath(article),
      title,
      topicTitle,
      sectionTitle: article.section,
      body,
      words: wordsOf(`${title} ${topicTitle} ${article.section} ${body}`.toLowerCase()),
    };
  });
}

export const HELP_SEARCH_ENTRIES: HelpSearchEntry[] = buildSearchEntries();

/** The visible count line, with the noun singular only for one match. */
export function articleCountLabel(count: number): string {
  return `${count} ${count === 1 ? "article" : "articles"}`;
}

/** Words of two letters or more, without the punctuation a reader types. */
export function queryTerms(query: string): string[] {
  const terms = query
    .toLowerCase()
    .split(/[^a-z0-9$]+/)
    .filter((term) => term.length > 1);
  return Array.from(new Set(terms));
}

export type HelpSearchResult = HelpSearchEntry & { score: number };

type MatchMode = "whole" | "prefix" | "part";

function wordMatches(word: string, term: string, mode: MatchMode): boolean {
  if (mode === "whole") return word === term;
  if (mode === "prefix") return word.startsWith(term);
  return word.includes(term);
}

/**
 * Whole words first, so "add" does not match "address". A prefix comes next,
 * for a reader still typing, and a part of a word last. A term that matches in
 * the title counts more than one that matches in the body.
 */
export function searchHelp(entries: HelpSearchEntry[], query: string): HelpSearchResult[] {
  const terms = queryTerms(query);
  if (terms.length === 0) return [];

  for (const mode of ["whole", "prefix", "part"] as const) {
    const found: HelpSearchResult[] = [];
    for (const entry of entries) {
      if (!terms.every((term) => entry.words.some((word) => wordMatches(word, term, mode)))) {
        continue;
      }

      const titleWords = wordsOf(entry.title.toLowerCase());
      const body = entry.body.toLowerCase();
      let score = 0;
      for (const term of terms) {
        if (titleWords.some((word) => wordMatches(word, term, mode))) score += 5;
        if (body.includes(term)) score += 1;
      }
      found.push({ ...entry, score });
    }

    if (found.length > 0) {
      return found.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
    }
  }

  return [];
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Splits a line into plain and matched parts, in the order a reader sees them. */
export function splitHighlight(
  text: string,
  terms: string[],
): Array<{ text: string; match: boolean }> {
  if (terms.length === 0) return [{ text, match: false }];
  const pattern = new RegExp(`(${terms.map(escapeRegExp).join("|")})`, "gi");
  const parts: Array<{ text: string; match: boolean }> = [];
  let lastIndex = 0;
  for (const found of text.matchAll(pattern)) {
    const index = found.index ?? 0;
    const matched = found[0] ?? "";
    if (index > lastIndex) parts.push({ text: text.slice(lastIndex, index), match: false });
    parts.push({ text: matched, match: true });
    lastIndex = index + matched.length;
  }
  if (lastIndex < text.length) parts.push({ text: text.slice(lastIndex), match: false });
  return parts;
}

/** A short piece of the body around the first match, so a result shows why it matched. */
export function snippet(body: string, terms: string[], length = 120): string {
  if (terms.length === 0) return body.slice(0, length);
  const lower = body.toLowerCase();
  const at = terms.reduce((found, term) => {
    if (found === -1) return found;
    const index = lower.indexOf(term);
    return index === -1 ? found : index;
  }, -1);
  if (at === -1) return body.slice(0, length);
  const start = Math.max(0, at - 40);
  const text = body.slice(start, start + length).trim();
  return start > 0 ? `...${text}` : text;
}

/** Topics offered when nothing matches, so a dead end still has a next step. */
export function closestTopics(query: string, limit = 3, from: readonly HelpTopic[] = TOPICS): HelpTopic[] {
  const terms = queryTerms(query);
  const matches = from.filter((topic) => {
    const haystack = `${topic.title} ${topic.summary}`.toLowerCase();
    return terms.some((term) => haystack.includes(term));
  });
  return (matches.length > 0 ? matches : from).slice(0, limit);
}
