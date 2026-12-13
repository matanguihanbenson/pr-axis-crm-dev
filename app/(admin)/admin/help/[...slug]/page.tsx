import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { Notice } from "@/components/shared/ErrorBox";
import { PageHeader } from "@/components/shared/PageHeader";
import { HelpFrame } from "@/features/help/components/HelpFrame";
import { HelpPanel } from "@/features/help/components/HelpPanel";
import { HelpRailView } from "@/features/help/components/HelpRail";
import { HelpStepPlayer } from "@/features/help/components/HelpStepPlayer";
import { HelpText } from "@/features/help/components/HelpText";
import {
  ADMIN_SEARCH_ENTRIES,
  ADMIN_TOPICS,
  adminArticleHref,
  adminArticleNeighbours,
  adminFirstArticleHref,
  adminRecommendedTopics,
  adminRelatedArticles,
  buildAdminHelpTree,
  getAdminArticle,
  getAdminTopic,
} from "@/lib/admin-guides-content";

const ADMIN_TREE = buildAdminHelpTree();

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string[] }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const [topicId, articleSlug] = slug;
  const article =
    slug.length === 2 && topicId && articleSlug ? getAdminArticle(topicId, articleSlug) : undefined;
  return { title: article ? `${article.title} | Staff help` : "Staff help" };
}

export default async function AdminHelpArticlePage({
  params,
}: {
  params: Promise<{ slug: string[] }>;
}) {
  const { slug } = await params;
  const [topicId, articleSlug] = slug;

  if (slug.length === 1 && topicId) {
    const href = adminFirstArticleHref(topicId);
    if (href) redirect(href);
  }
  if (slug.length !== 2 || !topicId || !articleSlug) notFound();

  const article = getAdminArticle(topicId, articleSlug);
  const topic = article ? getAdminTopic(article.topic) : undefined;
  if (!article || !topic) notFound();

  const { previous, next } = adminArticleNeighbours(article);

  return (
    <HelpFrame
      header={
        <PageHeader
          backHref="/admin/help"
          breadcrumbs={[
            { label: "Staff help", href: "/admin/help" },
            { label: topic.title, href: `/admin/help#topic-${topic.id}` },
          ]}
        />
      }
      panel={
        <HelpPanel
          tree={ADMIN_TREE}
          entries={ADMIN_SEARCH_ENTRIES}
          topics={ADMIN_TOPICS}
          topicHashPrefix="/admin/help"
        />
      }
      rail={
        <HelpRailView
          related={adminRelatedArticles(article).map((item) => ({
            title: item.title,
            href: adminArticleHref(item),
          }))}
          topics={adminRecommendedTopics(article)}
          hrefForTopic={adminFirstArticleHref}
        />
      }
    >
      <article className="max-w-[68ch]">
        <p className="text-xs font-medium tracking-wide text-muted uppercase">{topic.title}</p>
        <h1 className="mt-1 text-xl leading-7 font-semibold text-ink">{article.title}</h1>
        <p className="mt-3 text-base leading-relaxed text-ink">
          <HelpText text={article.answer} />
        </p>

        {article.notBuilt ? (
          <div className="mt-4">
            <Notice title="Not in the app yet">
              <HelpText text={article.notBuilt} />
            </Notice>
          </div>
        ) : null}

        {article.steps.length > 0 ? (
          <section className="mt-6" aria-labelledby="help-steps">
            <h2 id="help-steps" className="text-sm font-semibold text-ink">
              {article.stepsTitle ?? "Steps"}
            </h2>
            <ol className="mt-3 space-y-4">
              {article.steps.map((step, index) => (
                <li key={index} className="flex gap-3">
                  <span
                    aria-hidden
                    className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-full border border-hairline text-xs tabular-nums text-muted"
                  >
                    {index + 1}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm leading-relaxed text-ink">
                      <HelpText text={step.text} />
                    </p>
                    {step.see ? (
                      <p className="mt-1 text-xs text-muted">
                        You see: <HelpText text={step.see} />
                      </p>
                    ) : null}
                  </div>
                </li>
              ))}
            </ol>
          </section>
        ) : null}

        {article.shots && article.shots.length > 0 ? <HelpStepPlayer article={article} /> : null}

        {article.ifThisDoesNotWork.length > 0 ? (
          <section className="mt-6" aria-labelledby="help-if-not">
            <h2 id="help-if-not" className="text-sm font-semibold text-ink">
              If this does not work
            </h2>
            <ul className="mt-2 space-y-2">
              {article.ifThisDoesNotWork.map((line, index) => (
                <li key={index} className="flex gap-2 text-sm leading-relaxed text-ink">
                  <span aria-hidden className="text-muted">
                    -
                  </span>
                  <span>
                    <HelpText text={line} />
                  </span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <section className="mt-6" aria-labelledby="help-next">
          <h2 id="help-next" className="text-sm font-semibold text-ink">
            What happens next
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink">
            <HelpText text={article.whatHappensNext} />
          </p>
        </section>

        {previous || next ? (
          <nav
            aria-label="Article order"
            className="mt-8 flex flex-wrap items-center justify-between gap-3 border-t border-hairline pt-4"
          >
            {previous ? (
              <Link
                href={adminArticleHref(previous)}
                rel="prev"
                className="flex min-h-11 min-w-0 items-center gap-1 text-sm text-ink hover:text-accent"
              >
                <ChevronLeft className="size-4 shrink-0 text-muted" aria-hidden />
                <span className="min-w-0">Previous: {previous.title}</span>
              </Link>
            ) : null}
            {next ? (
              <Link
                href={adminArticleHref(next)}
                rel="next"
                className="ml-auto flex min-h-11 min-w-0 items-center gap-1 text-right text-sm text-ink hover:text-accent"
              >
                <span className="min-w-0">Next: {next.title}</span>
                <ChevronRight className="size-4 shrink-0 text-muted" aria-hidden />
              </Link>
            ) : null}
          </nav>
        ) : null}

        <p hidden data-help-source={article.source}>
          {article.source}
        </p>
      </article>
    </HelpFrame>
  );
}
