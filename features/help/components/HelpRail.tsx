import Link from "next/link";
import { ChevronRight } from "lucide-react";
import {
  articleHref,
  firstArticleHref,
  relatedArticles,
  recommendedTopics,
  type HelpArticle,
} from "@/lib/guides-content";

/**
 * The right rail: the related articles under the reader's hand, and the topics
 * to read next. Both lists come from the tree, so neither can go stale.
 */
export function HelpRail({ article }: { article: HelpArticle }) {
  const related = relatedArticles(article);
  const topics = recommendedTopics(article);

  return (
    <div data-help-rail className="space-y-6">
      {related.length > 0 ? (
        <section aria-labelledby="help-rail-related">
          <h2 id="help-rail-related" className="text-xs font-semibold tracking-wide text-muted uppercase">
            Related
          </h2>
          <ul className="mt-2 divide-y divide-hairline border-y border-hairline">
            {related.map((item) => (
              <li key={articleHref(item)}>
                <Link
                  href={articleHref(item)}
                  className="flex min-h-11 items-center justify-between gap-3 py-2 text-sm text-ink hover:text-accent"
                >
                  <span>{item.title}</span>
                  <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section aria-labelledby="help-rail-topics">
        <h2 id="help-rail-topics" className="text-xs font-semibold tracking-wide text-muted uppercase">
          Recommended topics
        </h2>
        <ul className="mt-2 space-y-1">
          {topics.map((topic) => {
            const href = firstArticleHref(topic.id);
            if (!href) return null;
            return (
              <li key={topic.id}>
                <Link
                  href={href}
                  className="block min-h-11 rounded-control px-2 py-2 text-sm text-ink hover:bg-surface"
                >
                  <span className="block font-medium">{topic.title}</span>
                  <span className="mt-0.5 block text-xs text-muted">{topic.summary}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
